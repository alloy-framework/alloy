import {
  SourceFile as CoreSourceFile,
  createScope,
  createSymbol,
  Scope,
  Show,
  SourceDirectoryContext,
  useBinder,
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
import { RustOutputSymbol } from "../symbols/rust-output-symbol.js";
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

function isModuleRootPath(path: string): boolean {
  const fileName = path.split("/").pop() ?? path;
  return (
    fileName === "lib.rs" || fileName === "main.rs" || fileName === "mod.rs"
  );
}

function getDeclarationScope(
  path: string,
  parent: RustCrateScope | RustModuleScope | undefined,
  scope: RustModuleScope,
): RustCrateScope | RustModuleScope | undefined {
  if (!isModuleRootPath(path)) {
    return undefined;
  }

  if (path.endsWith("mod.rs") && parent instanceof RustModuleScope) {
    return parent;
  }

  if (
    (path.endsWith("lib.rs") || path.endsWith("main.rs")) &&
    parent instanceof RustCrateScope
  ) {
    return parent;
  }

  return scope;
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

function formatHeaderComment(comment: Children): Children {
  if (typeof comment !== "string") {
    return comment;
  }
  return comment
    .split("\n")
    .map((line) => (line.length > 0 ? `// ${line}` : "//"))
    .join("\n");
}

function SourceFileHeader(props: SourceFileHeaderProps): Children {
  return (
    <>
      <Show when={props.headerComment !== undefined}>
        {formatHeaderComment(props.headerComment)}
        <Show when={props.header !== undefined}>
          <hbr />
        </Show>
      </Show>
      <Show when={props.header !== undefined}>{props.header}</Show>
      <hbr />
    </>
  );
}

/**
 * Emits a Rust source file (`.rs`) with its own {@link RustModuleScope},
 * automatic `mod` declarations (for `lib.rs`, `main.rs`, and `mod.rs`),
 * automatic grouped `use` statements, and idiomatic 4-space Rust indentation
 * (configurable via {@link RustFormatOptions}).
 *
 * Standalone `.rs` files (other than `lib.rs`, `main.rs`, and `mod.rs`) are
 * automatically registered as child modules on the enclosing crate or module
 * scope.
 *
 * @example
 * ```tsx
 * <CrateDirectory name="my_crate">
 *   <SourceFile path="lib.rs" />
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
    parentScope instanceof RustCrateScope ||
    parentScope instanceof RustModuleScope
      ? parentScope
      : undefined;

  if (scopeParent && isDirectStandaloneModulePath(props.path)) {
    const modName = getStandaloneModuleName(props.path);
    scopeParent.addChildModule({
      name: modName,
      pub: props.pub,
      attributes: props.attributes,
    });

    if (props.refkey !== undefined) {
      const modSym = createSymbol(
        RustOutputSymbol,
        modName,
        scopeParent.types,
        {
          binder: scopeParent.binder ?? useBinder(),
          refkeys: props.refkey,
          symbolKind: "module",
          ignoreNamePolicy: true,
        },
      );
      applyVisibility(modSym, props.pub);
    }
  }

  const scope = createScope(RustModuleScope, fullPath, scopeParent, {
    binder: scopeParent?.binder,
    moduleSegments: moduleNameSegments(props.path),
  });
  const declarationScope = getDeclarationScope(props.path, scopeParent, scope);

  const opts = useRustFormatOptions({
    printWidth: props.printWidth,
    tabWidth: props.tabWidth,
    useTabs: props.useTabs,
    insertFinalNewLine: props.insertFinalNewLine,
  });

  const header =
    props.headerComment !== undefined || props.header !== undefined ? (
      <SourceFileHeader
        header={props.header}
        headerComment={props.headerComment}
      />
    ) : undefined;

  return (
    <CoreSourceFile
      path={props.path}
      filetype="rust"
      reference={Reference}
      {...opts}
      header={header}
    >
      <Scope value={scope}>
        <Show
          when={Boolean(
            declarationScope && declarationScope.childModules.size > 0,
          )}
        >
          <ModDeclarations scope={declarationScope!} />
          <Show when={scope.imports.size > 0 || props.children !== undefined}>
            <hbr />
            <hbr />
          </Show>
        </Show>
        <Show when={scope.imports.size > 0}>
          <UseStatements />
          <Show when={props.children !== undefined}>
            <hbr />
            <hbr />
          </Show>
        </Show>
        {props.children}
      </Scope>
    </CoreSourceFile>
  );
}
