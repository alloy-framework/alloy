import { useScope } from "@alloy-js/core";

import { RustCrateScope } from "./rust-crate-scope.js";
import { RustModuleScope } from "./rust-module-scope.js";
import { RustScopeBase } from "./rust-scope.js";

/**
 * Retrieve the current {@link RustScopeBase} from context, throwing if the
 * enclosing scope is not a Rust scope.
 */
export function useRustScope(): RustScopeBase {
  const scope = useScope();
  if (!(scope instanceof RustScopeBase)) {
    throw new Error("Expected a Rust scope, got a different kind of scope.");
  }

  return scope;
}

/**
 * Retrieve the current {@link RustScopeBase} from context, or `undefined` if
 * not currently inside a Rust scope.
 */
export function useRustScopeIfPresent(): RustScopeBase | undefined {
  const scope = useScope();
  return scope instanceof RustScopeBase ? scope : undefined;
}

/**
 * Retrieve the current {@link RustModuleScope} from context, throwing if the
 * current scope is not a `RustModuleScope`.
 */
export function useRustModuleScope(): RustModuleScope {
  const scope = useRustScope();
  if (!(scope instanceof RustModuleScope)) {
    throw new Error(
      `Expected a Rust module scope, but got ${scope.constructor.name}.`,
    );
  }

  return scope;
}

/**
 * Retrieve the current {@link RustCrateScope} from context, throwing if the
 * current scope is not a `RustCrateScope`.
 */
export function useRustCrateScope(): RustCrateScope {
  const scope = useRustScope();
  if (!(scope instanceof RustCrateScope)) {
    throw new Error(
      `Expected a Rust crate scope, but got ${scope.constructor.name}.`,
    );
  }

  return scope;
}
