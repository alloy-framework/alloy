import type { OutputScopeOptions } from "@alloy-js/core";

import type { NamedTypeSymbol } from "../symbols/named-type-symbol.js";
import { RustMemberScope } from "./rust-member-scope.js";
import type { RustScopeBase } from "./rust-scope.js";

/**
 * Member scope for an inherent Rust `impl` block targeting a
 * {@link NamedTypeSymbol}. For trait implementations (`impl Trait for Type`),
 * use {@link RustTraitImplScope} so trait methods do not collide with inherent
 * members.
 */
export class RustImplScope extends RustMemberScope {
  public static readonly declarationSpaces: readonly string[] = [];

  constructor(
    ownerSymbol: NamedTypeSymbol,
    parent: RustScopeBase | undefined,
    options: OutputScopeOptions = {},
  ) {
    super(ownerSymbol, parent, {
      name: `${ownerSymbol.name} impl scope`,
      ...options,
    });
  }
}
