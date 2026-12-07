import {
  createScope,
  useBinder,
  type OutputScopeOptions,
} from "@alloy-js/core";

import type { NamedTypeSymbol } from "../symbols/named-type-symbol.js";
import { useRustScopeIfPresent } from "./contexts.js";
import {
  RustCrateScope,
  type RustCrateScopeOptions,
} from "./rust-crate-scope.js";
import { RustFunctionScope } from "./rust-function-scope.js";
import { RustGenericScope } from "./rust-generic-scope.js";
import { RustImplScope } from "./rust-impl-scope.js";
import { RustLexicalScope } from "./rust-lexical-scope.js";
import {
  RustMemberScope,
  type RustMemberScopeOptions,
} from "./rust-member-scope.js";
import {
  RustModuleScope,
  type RustModuleScopeOptions,
} from "./rust-module-scope.js";
import type { RustScopeBase } from "./rust-scope.js";
import {
  RustTraitImplScope,
  type RustTraitImplScopeOptions,
} from "./rust-trait-impl-scope.js";
import { RustTraitScope } from "./rust-trait-scope.js";

/**
 * Create a {@link RustCrateScope} registered with Alloy's scope system.
 */
export function createCrateScope(
  name: string,
  version?: string,
  options: RustCrateScopeOptions = {},
): RustCrateScope {
  const binder = options.binder ?? useBinder();
  return createScope(RustCrateScope, name, version, {
    ...options,
    binder,
  });
}

/**
 * Create a {@link RustModuleScope} under the given (or enclosing) parent crate
 * or module scope.
 */
export function createModuleScope(
  name: string,
  parent?: RustModuleScope,
  options: RustModuleScopeOptions = {},
): RustModuleScope {
  const enclosing = parent ?? useRustScopeIfPresent();
  const resolvedParent =
    enclosing instanceof RustModuleScope ? enclosing : undefined;
  const binder = options.binder ?? resolvedParent?.binder ?? useBinder();
  return createScope(RustModuleScope, name, resolvedParent, {
    ...options,
    binder,
  });
}

/**
 * Create a {@link RustLexicalScope} under the given (or enclosing) Rust scope.
 */
export function createLexicalScope(
  name = "lexical scope",
  parent?: RustScopeBase,
  options: OutputScopeOptions = {},
): RustLexicalScope {
  const resolvedParent = parent ?? useRustScopeIfPresent();
  const binder = options.binder ?? resolvedParent?.binder ?? useBinder();
  return createScope(RustLexicalScope, name, resolvedParent, {
    ...options,
    binder,
  });
}

/**
 * Create a {@link RustFunctionScope} under the given (or enclosing) Rust scope.
 *
 * Intentionally does not pass `ownerSymbol` so the scope remains a lexical
 * scope (`isMemberScope === false`) and parameters resolve normally.
 */
export function createFunctionScope(
  name = "function scope",
  parent?: RustScopeBase,
  options: OutputScopeOptions = {},
): RustFunctionScope {
  const resolvedParent = parent ?? useRustScopeIfPresent();
  const binder = options.binder ?? resolvedParent?.binder ?? useBinder();
  return createScope(RustFunctionScope, name, resolvedParent, {
    ...options,
    binder,
  });
}

/**
 * Create a {@link RustGenericScope} for generic type and const parameters of a
 * struct, enum, trait, type alias, or `impl` block.
 */
export function createGenericScope(
  name = "generic scope",
  parent?: RustScopeBase,
  options: OutputScopeOptions = {},
): RustGenericScope {
  const resolvedParent = parent ?? useRustScopeIfPresent();
  const binder = options.binder ?? resolvedParent?.binder ?? useBinder();
  return createScope(RustGenericScope, name, resolvedParent, {
    ...options,
    binder,
  });
}

/**
 * Create a {@link RustMemberScope} bound to `ownerSymbol`.
 */
export function createMemberScope(
  ownerSymbol: NamedTypeSymbol,
  parent?: RustScopeBase,
  options: RustMemberScopeOptions = {},
): RustMemberScope {
  const resolvedParent = parent ?? useRustScopeIfPresent();
  const binder =
    options.binder ??
    ownerSymbol.binder ??
    resolvedParent?.binder ??
    useBinder();
  return createScope(RustMemberScope, ownerSymbol, resolvedParent, {
    ...options,
    binder,
  });
}

/**
 * Create an inherent {@link RustImplScope} bound to `ownerSymbol`.
 */
export function createImplScope(
  ownerSymbol: NamedTypeSymbol,
  parent?: RustScopeBase,
  options: OutputScopeOptions = {},
): RustImplScope {
  const resolvedParent = parent ?? useRustScopeIfPresent();
  const binder =
    options.binder ??
    ownerSymbol.binder ??
    resolvedParent?.binder ??
    useBinder();
  return createScope(RustImplScope, ownerSymbol, resolvedParent, {
    ...options,
    binder,
  });
}

/**
 * Create a {@link RustTraitScope} bound to a trait {@link NamedTypeSymbol}.
 */
export function createTraitScope(
  ownerSymbol: NamedTypeSymbol,
  parent?: RustScopeBase,
  options: OutputScopeOptions = {},
): RustTraitScope {
  const resolvedParent = parent ?? useRustScopeIfPresent();
  const binder =
    options.binder ??
    ownerSymbol.binder ??
    resolvedParent?.binder ??
    useBinder();
  return createScope(RustTraitScope, ownerSymbol, resolvedParent, {
    ...options,
    binder,
  });
}

/**
 * Create an isolated {@link RustTraitImplScope} for a trait implementation
 * block (`impl Trait for Type`).
 */
export function createTraitImplScope(
  targetSymbol?: NamedTypeSymbol,
  parent?: RustScopeBase,
  options: RustTraitImplScopeOptions = {},
): RustTraitImplScope {
  const resolvedParent = parent ?? useRustScopeIfPresent();
  const binder =
    options.binder ??
    targetSymbol?.binder ??
    resolvedParent?.binder ??
    useBinder();
  return createScope(RustTraitImplScope, targetSymbol, resolvedParent, {
    ...options,
    binder,
  });
}
