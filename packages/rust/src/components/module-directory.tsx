import {
  createScope,
  effect,
  onCleanup,
  Scope,
  SourceDirectory,
  SourceDirectoryContext,
  useContext,
  useScope,
  type Children,
  type Refkey,
} from "@alloy-js/core";
import { join } from "pathe";

import { RustModuleScope } from "../scopes/rust-module-scope.js";
import { moduleNameSegments } from "../symbols/reference.jsx";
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

/**
 * Represents a Rust directory module (either traditional `api/mod.rs` +
 * submodules or Rust 2018+ `api.rs` + `api/` submodules). Registers a child
 * `mod` declaration and module symbol on the enclosing crate or module scope,
 * shares its logical {@link RustModuleScope} with any paired `api.rs` or
 * `api/mod.rs`, and cleans up on unmount.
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
    parentScope instanceof RustModuleScope ? parentScope : undefined;
  const segments = moduleNameSegments(props.path);

  let scope: RustModuleScope;

  if (scopeParent && segments.length === 1) {
    const modName = segments[0];
    const acquired = scopeParent.acquireChildModule(modName, {
      scopeName: fullPath,
      kind: "directory",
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
      moduleSegments: segments,
    });
  }

  return (
    <SourceDirectory path={props.path}>
      <Scope value={scope}>{props.children}</Scope>
    </SourceDirectory>
  );
}
