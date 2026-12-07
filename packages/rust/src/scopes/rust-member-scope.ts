import type { OutputScopeOptions, OutputSpace } from "@alloy-js/core";

import type { NamedTypeSymbol } from "../symbols/named-type-symbol.js";
import { RustScopeBase } from "./rust-scope.js";

/**
 * Options for constructing a {@link RustMemberScope}.
 */
export interface RustMemberScopeOptions extends OutputScopeOptions {
  /**
   * Optional custom name for the member scope.
   */
  name?: string;
}

/**
 * Member scope tied to an owning {@link NamedTypeSymbol}.
 *
 * Overrides `declarationSpaces` to empty so all member declarations are routed
 * into the owner symbol's member spaces (`fields`, `members`,
 * `associated-types`) rather than scope-level spaces.
 */
export class RustMemberScope extends RustScopeBase {
  public static readonly declarationSpaces: readonly string[] = [];

  constructor(
    ownerSymbol: NamedTypeSymbol,
    parent: RustScopeBase | undefined,
    options: RustMemberScopeOptions = {},
  ) {
    const { name, ...scopeOptions } = options;
    super(name ?? `${ownerSymbol.name} member scope`, parent, {
      ...scopeOptions,
      ownerSymbol,
    });
  }

  override get ownerSymbol(): NamedTypeSymbol {
    return super.ownerSymbol as NamedTypeSymbol;
  }

  /**
   * The owner symbol's fields member space.
   */
  get fields(): OutputSpace {
    return this.ownerSymbol.fields;
  }

  /**
   * The owner symbol's member space (methods, variants, associated constants).
   */
  get members(): OutputSpace {
    return this.ownerSymbol.members;
  }

  /**
   * The owner symbol's associated types member space.
   */
  get associatedTypes(): OutputSpace {
    return this.ownerSymbol.associatedTypes;
  }
}
