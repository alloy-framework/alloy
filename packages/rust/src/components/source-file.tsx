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

function isCrateRootFile(path: string): boolean {
  const segments = path.split("/").filter((segment) => segment.length > 0);
  if (segments.length !== 1) {
    return false;
  }
  return segments[0] === "lib.rs" || segments[0] === "main.rs";
}

function isModRootFile(path: string): boolean {
  const segments = path.split("/").filter((segment) => segment.length > 0);
  return segments.length === 1 && segments[0] === "mod.rs";
}

function isModuleRootPath(path: string): boolean {
  const fileName = path.split("/").pop() ?? path;
  return (
    fileName === "lib.rs" || fileName === "main.rs" || fileName === "mod.rs"
  );
}

function getStandaloneModuleName(path: string): string {
  const segments = path.split("/").filter((segment) => segment.length > 0);
  const fileName = segments[segments.length - 1] ?? path;
  return fileName.endsWith(".rs") ? fileName.slice(0, -".rs".length) : fileName;
}

function isDirectStandaloneModulePath(path: string): boolean {
  const segments = path.split("/").filter((segment) => segment.length > 0);
  return (
    segments.length === 1 &&
    segments[0].endsWith(".rs") &&
    !isModuleRootPath(path)
  );
}

/**
 * Emits a Rust source file (`.rs`) within its logical {@link RustModuleScope},
 * with automatic `mod` declarations, grouped `use` statements, inner `//!`
 * doc comments, and idiomatic 4-space Rust indentation (configurable via
 * {@link RustFormatOptions}).
 *
 * - Root files (`lib.rs`/`main.rs` inside `CrateDirectory`, `mod.rs` inside
 *   `ModuleDirectory`) share their enclosing logical module scope directly.
 * - Standalone `.rs` files (e.g., `models.rs`, `api.rs`) register a child
 *   module and module symbol on the enclosing module scope (and automatically
 *   pair with a sibling `<ModuleDirectory path="api">` for Rust 2018+ module
 *   layout), cleaning up on unmount.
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

  let scope: RustModuleScope;

  if (scopeParent instanceof RustCrateScope && isCrateRootFile(props.path)) {
    // Share the crate root's logical module scope directly for lib.rs / main.rs
    scope = scopeParent;
  } else if (
    scopeParent &&
    !(scopeParent instanceof RustCrateScope) &&
    isModRootFile(props.path)
  ) {
    // Share the ModuleDirectory's logical module scope directly for mod.rs
    scope = scopeParent;
  } else if (scopeParent && isDirectStandaloneModulePath(props.path)) {
    const modName = getStandaloneModuleName(props.path);
    const acquired = scopeParent.acquireChildModule(modName, {
      scopeName: fullPath,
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
    scope = acquired.scope;
  } else {
    scope = createScope(RustModuleScope, fullPath, scopeParent, {
      binder: scopeParent?.binder,
      moduleSegments: moduleNameSegments(props.path),
    });
  }

  const opts = useRustFormatOptions({
    printWidth: props.printWidth,
    tabWidth: props.tabWidth,
    useTabs: props.useTabs,
    insertFinalNewLine: props.insertFinalNewLine,
  });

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
  const hasMods = computed(() => scope.childModules.size > 0);
  const hasImports = computed(() => scope.imports.size > 0);
  const hasDoc = computed(() => props.doc !== undefined);

  return (
    <CoreSourceFile
      path={props.path}
      filetype="rust"
      reference={Reference}
      {...opts}
      header={
        props.headerComment !== undefined || props.header !== undefined ? (
          <SourceFileHeader
            header={props.header}
            headerComment={props.headerComment}
          />
        ) : undefined
      }
    >
      <Scope value={scope}>
        <Show when={hasDoc.value}>
          {memo(() =>
            typeof props.doc === "string" ? (
              <PrefixedLines text={props.doc} prefix="//!" />
            ) : (
              props.doc
            ),
          )}
          <Show when={hasMods.value || hasImports.value || hasChildren.value}>
            <hbr />
            <hbr />
          </Show>
        </Show>
        <Show when={hasMods.value}>
          <ModDeclarations scope={scope} />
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
      </Scope>
    </CoreSourceFile>
  );
}
