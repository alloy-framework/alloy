import type { OutputScopeOptions, OutputSpace } from "@alloy-js/core";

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

  override get ownerSymbol(): NamedTypeSymbol {
    return super.ownerSymbol as NamedTypeSymbol;
  }

  /**
   * Member space for generic type parameters declared on the owning trait.
   */
  get typeParameters(): OutputSpace {
    return this.ownerSymbol.typeParameters;
  }
}
