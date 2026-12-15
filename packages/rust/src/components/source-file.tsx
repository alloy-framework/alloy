import {
  childrenArray,
  code,
  computed,
  SourceFile as CoreSourceFile,
  createScope,
  effect,
  For,
  memo,
  onCleanup,
  Scope,
  Show,
  SourceDirectoryContext,
  useContext,
  useScope,
  type Children,
  type Refkey,
} from "@alloy-js/core";
import { join } from "pathe";

import {
  RustFormatOptions as RustFormatOptionsProvider,
  useRustFormatOptions,
  type RustFormatOptions,
} from "../context/format-options.js";
import { RustCrateScope } from "../scopes/rust-crate-scope.js";
import { RustModuleScope } from "../scopes/rust-module-scope.js";
import { moduleNameSegments } from "../symbols/reference.jsx";
import { ModDeclarations } from "./mod-declarations.jsx";
import { Reference } from "./reference.jsx";
import { UseStatements } from "./use-statements.jsx";
import { applyVisibility, type RustVisibilityProps } from "./visibility.jsx";

/**
 * Props for {@link SourceFile}.
 */
export interface SourceFileProps
  extends RustVisibilityProps, RustFormatOptions {
  /**
   * File path relative to its parent directory (e.g., `"lib.rs"`, `"models.rs"`).
   */
  path: string;

  /**
   * Optional refkey(s) identifying this standalone file module (useful as a
   * `pub(in ...)` visibility target).
   */
  refkey?: Refkey | Refkey[];

  /**
   * Optional outer attributes (e.g., `#[cfg(test)]`) attached to the generated
   * `mod <name>;` declaration in the parent module root.
   */
  attributes?: Children[];

  /**
   * Optional inner module documentation comment rendered at the top of the
   * file. Plain strings are formatted line-by-line with `//! ` prefixes.
   */
  doc?: Children;

  /**
   * Optional header content emitted at the top of the file after `headerComment`.
   */
  header?: Children;

  /**
   * Optional header comment emitted at the very top of the file. When a plain
   * string is provided, each line is prefixed with `// `.
   */
  headerComment?: Children;

  /**
   * Rust declarations and statements rendered inside the file's module scope.
   */
  children?: Children;
}

interface SourceFileHeaderProps {
  header?: Children;
  headerComment?: Children;
}

interface PrefixedLinesProps {
  text: string;
  prefix: string;
}

interface SourceFileBodyProps {
  scope: RustModuleScope;
  doc?: Children;
  children?: Children;
}

function PrefixedLines(props: PrefixedLinesProps): Children {
  const lines = computed(() => props.text.split("\n"));
  return (
    <For each={lines.value} hardline>
      {(line) =>
        line.length > 0 ? code`${props.prefix} ${line}` : props.prefix
      }
    </For>
  );
}

function SourceFileHeader(props: SourceFileHeaderProps): Children {
  return (
    <>
      <Show when={props.headerComment !== undefined}>
        {memo(() =>
          typeof props.headerComment === "string" ? (
            <PrefixedLines text={props.headerComment} prefix="//" />
          ) : (
            props.headerComment
          ),
        )}
        <Show when={props.header !== undefined}>
          <hbr />
        </Show>
      </Show>
      <Show when={props.header !== undefined}>{props.header}</Show>
      <hbr />
    </>
  );
}

function SourceFileBody(props: SourceFileBodyProps): Children {
  const resolvedChildren = memo(() =>
    childrenArray(() => props.children, { preserveFragments: true }),
  );
  const hasChildren = computed(() =>
    resolvedChildren().some(
      (child) =>
        child !== undefined &&
        child !== null &&
        child !== false &&
        child !== true &&
        child !== "",
    ),
  );
  const externCrates = computed(() =>
    props.scope instanceof RustCrateScope
      ? [...props.scope.externCrates].sort((a, b) => a.localeCompare(b))
      : [],
  );
  const hasExternCrates = computed(() => externCrates.value.length > 0);
  const hasMods = computed(() => props.scope.childModules.size > 0);
  const hasImports = computed(() => props.scope.imports.size > 0);
  const hasDoc = computed(() => props.doc !== undefined);

  return (
    <>
      <Show when={hasDoc.value}>
        {memo(() =>
          typeof props.doc === "string" ? (
            <PrefixedLines text={props.doc} prefix="//!" />
          ) : (
            props.doc
          ),
        )}
        <Show
          when={
            hasExternCrates.value ||
            hasMods.value ||
            hasImports.value ||
            hasChildren.value
          }
        >
          <hbr />
          <hbr />
        </Show>
      </Show>
      <Show when={hasExternCrates.value}>
        <For each={externCrates.value} hardline>
          {(crateIdent) => code`extern crate ${crateIdent};`}
        </For>
        <Show when={hasMods.value || hasImports.value || hasChildren.value}>
          <hbr />
          <hbr />
        </Show>
      </Show>
      <Show when={hasMods.value}>
        <ModDeclarations scope={props.scope} />
        <Show when={hasImports.value || hasChildren.value}>
          <hbr />
          <hbr />
        </Show>
      </Show>
      <Show when={hasImports.value}>
        <UseStatements />
        <Show when={hasChildren.value}>
          <hbr />
          <hbr />
        </Show>
      </Show>
      {resolvedChildren}
    </>
  );
}

function getSingleSegmentFileName(path: string): string | undefined {
  const segments = path.split("/").filter((segment) => segment.length > 0);
  return segments.length === 1 ? segments[0] : undefined;
}

/**
 * Emits a Rust source file (`.rs`) within its logical {@link RustModuleScope},
 * with automatic `mod` declarations, grouped `use` statements, inner `//!`
 * doc comments, and idiomatic 4-space Rust indentation (configurable via
 * {@link RustFormatOptions}).
 *
 * - Crate roots (`lib.rs` in a library crate, or `main.rs` in a binary-only
 *   crate) share the enclosing {@link RustCrateScope}. When `main.rs` coexists
 *   with a library crate (`crateType === "lib"` or a sibling `lib.rs`), it gets
 *   its own binary target {@link RustCrateScope} so library items are imported
 *   via `use <crate_ident>::...;`.
 * - Directory module roots (`mod.rs` inside `ModuleDirectory`) share their
 *   enclosing {@link RustModuleScope}.
 * - Standalone `.rs` files (including `lib.rs` or `main.rs` nested inside a
 *   `ModuleDirectory`) register a child module and module symbol on the
 *   enclosing module scope (pairing with any sibling `ModuleDirectory` of the
 *   same name for Rust 2018+ layout) and clean up on unmount.
 *
 * @example
 * ```tsx
 * <CrateDirectory name="my_crate">
 *   <SourceFile path="lib.rs" doc="My crate root." />
 *   <SourceFile path="models.rs" pub>
 *     <Declaration name="User" nameKind="struct" pub>
 *       struct <Name />;
 *     </Declaration>
 *   </SourceFile>
 * </CrateDirectory>
 * ```
 */
export function SourceFile(props: SourceFileProps): Children {
  const directoryContext = useContext(SourceDirectoryContext);
  const fullPath = directoryContext
    ? join(directoryContext.path, props.path)
    : props.path;
  const parentScope = useScope();
  const scopeParent =
    parentScope instanceof RustModuleScope ? parentScope : undefined;
  const singleFile = getSingleSegmentFileName(props.path);

  let staticScope: RustModuleScope | undefined;
  let mainParentCrate: RustCrateScope | undefined;
  let binaryScope: RustCrateScope | undefined;

  if (scopeParent instanceof RustCrateScope && singleFile === "lib.rs") {
    onCleanup(scopeParent.registerLibRoot());
    staticScope = scopeParent;
  } else if (
    scopeParent instanceof RustCrateScope &&
    singleFile === "main.rs"
  ) {
    onCleanup(scopeParent.registerBinRoot());
    // In Cargo, `main.rs` is a separate binary target only when a library
    // target (`lib.rs`) also exists in the package. Track `hasLibRoot`
    // reactively so main-only crates with default `CrateDirectory` options
    // share the crate root scope while paired `lib.rs` + `main.rs` crates
    // separate targets regardless of JSX sibling order.
    mainParentCrate = scopeParent;
  } else if (
    scopeParent &&
    !(scopeParent instanceof RustCrateScope) &&
    singleFile === "mod.rs"
  ) {
    // Share the ModuleDirectory's logical module scope directly for mod.rs
    staticScope = scopeParent;
  } else if (
    scopeParent &&
    singleFile !== undefined &&
    singleFile.endsWith(".rs") &&
    singleFile !== "mod.rs"
  ) {
    const modName = singleFile.slice(0, -".rs".length);
    const acquired = scopeParent.acquireChildModule(modName, {
      scopeName: fullPath,
      kind: "file",
      pub: props.pub,
      attributes: props.attributes,
      refkey: props.refkey,
    });
    effect(() => {
      acquired.update({
        pub: props.pub,
        attributes: props.attributes,
        refkey: props.refkey,
      });
    });
    applyVisibility(
      [acquired.symbol, acquired.scope],
      () => scopeParent.childModules.get(modName)?.pub,
      { declaringModule: scopeParent, scope: scopeParent },
    );
    onCleanup(() => acquired.release());
    staticScope = acquired.scope;
  } else {
    staticScope = createScope(RustModuleScope, fullPath, scopeParent, {
      binder: scopeParent?.binder,
      moduleSegments: moduleNameSegments(props.path),
    });
  }

  const getMainScope = (): RustModuleScope => {
    if (mainParentCrate!.hasLibRoot) {
      binaryScope ??= createScope(
        RustCrateScope,
        mainParentCrate!.name,
        mainParentCrate!.version,
        {
          binder: mainParentCrate!.binder,
          binaryForCrate: mainParentCrate!,
        },
      );
      return binaryScope;
    }
    return mainParentCrate!;
  };

  const opts = useRustFormatOptions({
    printWidth: props.printWidth,
    tabWidth: props.tabWidth,
    useTabs: props.useTabs,
    insertFinalNewLine: props.insertFinalNewLine,
    fnCallWidth: props.fnCallWidth,
    arrayWidth: props.arrayWidth,
  });

  const hasHeader =
    props.headerComment !== undefined || props.header !== undefined;

  return (
    <RustFormatOptionsProvider value={opts}>
      <CoreSourceFile
        path={props.path}
        filetype="rust"
        reference={Reference}
        printWidth={opts.printWidth}
        tabWidth={opts.tabWidth}
        useTabs={opts.useTabs}
        insertFinalNewLine={opts.insertFinalNewLine}
        header={
          hasHeader ? (
            mainParentCrate ? (
              memo(() => (
                <Scope value={getMainScope()}>
                  <SourceFileHeader
                    header={props.header}
                    headerComment={props.headerComment}
                  />
                </Scope>
              ))
            ) : (
              <Scope value={staticScope!}>
                <SourceFileHeader
                  header={props.header}
                  headerComment={props.headerComment}
                />
              </Scope>
            )
          ) : undefined
        }
      >
        {mainParentCrate ? (
          memo(() => {
            const activeScope = getMainScope();
            return (
              <Scope value={activeScope}>
                <SourceFileBody scope={activeScope} doc={props.doc}>
                  {props.children}
                </SourceFileBody>
              </Scope>
            );
          })
        ) : (
          <Scope value={staticScope!}>
            <SourceFileBody scope={staticScope!} doc={props.doc}>
              {props.children}
            </SourceFileBody>
          </Scope>
        )}
      </CoreSourceFile>
    </RustFormatOptionsProvider>
  );
}
