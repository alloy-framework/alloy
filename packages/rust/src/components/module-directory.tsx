import {
  createScope,
  createSymbol,
  Scope,
  SourceDirectory,
  SourceDirectoryContext,
  useBinder,
  useContext,
  useScope,
  type Children,
  type Refkey,
} from "@alloy-js/core";
import { join } from "pathe";

import { RustCrateScope } from "../scopes/rust-crate-scope.js";
import { RustModuleScope } from "../scopes/rust-module-scope.js";
import { moduleNameSegments } from "../symbols/reference.jsx";
import { RustOutputSymbol } from "../symbols/rust-output-symbol.js";
import { applyVisibility, type RustVisibilityProps } from "./visibility.jsx";

/**
 * Props for {@link ModuleDirectory}.
 */
export interface ModuleDirectoryProps extends RustVisibilityProps {
  /**
   * Directory path / module name relative to the parent directory.
   */
  path: string;

  /**
   * Optional refkey(s) identifying this module (useful as a `pub(in ...)`
   * visibility target).
   */
  refkey?: Refkey | Refkey[];

  /**
   * Optional outer attributes (e.g., `#[cfg(test)]`) attached to the generated
   * `mod <name>;` declaration in the parent module root.
   */
  attributes?: Children[];

  /**
   * Child source files (such as `mod.rs` and submodules) and nested
   * {@link ModuleDirectory} components.
   */
  children?: Children;
}

function getModuleName(path: string): string {
  const segments = path.split("/").filter((segment) => segment.length > 0);
  return segments[segments.length - 1] ?? path;
}

/**
 * Represents a Rust directory module (e.g., `api/` with `api/mod.rs` and
 * submodules). Registers a child `mod` declaration on the enclosing crate or
 * module scope and creates a nested {@link RustModuleScope}.
 *
 * @example
 * ```tsx
 * <CrateDirectory name="my_crate">
 *   <SourceFile path="lib.rs" />
 *   <ModuleDirectory path="api" pub>
 *     <SourceFile path="mod.rs" />
 *     <SourceFile path="client.rs" pub>
 *       <Declaration name="Client" nameKind="struct" pub>
 *         struct <Name />;
 *       </Declaration>
 *     </SourceFile>
 *   </ModuleDirectory>
 * </CrateDirectory>
 * ```
 */
export function ModuleDirectory(props: ModuleDirectoryProps): Children {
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
  const segments = moduleNameSegments(props.path);
  const moduleName = getModuleName(props.path);

  if (scopeParent && segments.length === 1) {
    scopeParent.addChildModule({
      name: moduleName,
      pub: props.pub,
      attributes: props.attributes,
    });

    if (props.refkey !== undefined) {
      const modSym = createSymbol(
        RustOutputSymbol,
        moduleName,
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
    moduleSegments: segments,
  });

  return (
    <SourceDirectory path={props.path}>
      <Scope value={scope}>{props.children}</Scope>
    </SourceDirectory>
  );
}
