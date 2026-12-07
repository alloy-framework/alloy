import type { OutputScopeOptions } from "@alloy-js/core";

import type { NamedTypeSymbol } from "../symbols/named-type-symbol.js";
import { RustMemberScope } from "./rust-member-scope.js";
import type { RustScopeBase } from "./rust-scope.js";

/**
 * Member scope for a Rust `trait` declaration targeting a {@link NamedTypeSymbol}.
 */
export class RustTraitScope extends RustMemberScope {
  public static readonly declarationSpaces: readonly string[] = [];

  constructor(
    ownerSymbol: NamedTypeSymbol,
    parent: RustScopeBase | undefined,
    options: OutputScopeOptions = {},
  ) {
    super(ownerSymbol, parent, {
      name: `${ownerSymbol.name} trait scope`,
      ...options,
    });
  }
}
