import type { OutputScopeOptions, OutputSpace } from "@alloy-js/core";

import type { NamedTypeSymbol } from "../symbols/named-type-symbol.js";
import { RustScopeBase } from "./rust-scope.js";

/**
 * Options for constructing a {@link RustTraitImplScope}.
 */
export interface RustTraitImplScopeOptions extends OutputScopeOptions {
  /**
   * The trait being implemented, if known as a symbol.
   */
  traitSymbol?: NamedTypeSymbol;

  /**
   * Optional custom name for the trait impl scope.
   */
  name?: string;
}

/**
 * Isolated scope for a Rust trait implementation block (`impl Trait for Type`).
 *
 * Unlike inherent `impl Type` blocks (which use {@link RustImplScope} and add
 * members to the target type's member spaces), trait implementation blocks keep
 * their methods, associated constants, and associated types in their own
 * `types` and `values` spaces so multiple trait implementations on the same
 * type (e.g., `Display::fmt` and `Debug::fmt`) never collide.
 */
export class RustTraitImplScope extends RustScopeBase {
  public static readonly declarationSpaces: readonly string[] = [
    "types",
    "values",
  ];

  #targetSymbol: NamedTypeSymbol | undefined;
  #traitSymbol: NamedTypeSymbol | undefined;

  constructor(
    targetSymbol: NamedTypeSymbol | undefined,
    parent: RustScopeBase | undefined,
    options: RustTraitImplScopeOptions = {},
  ) {
    const { traitSymbol, name, ...scopeOptions } = options;
    const defaultName = traitSymbol
      ? `impl ${traitSymbol.name} for ${targetSymbol?.name ?? "type"}`
      : `trait impl scope`;
    super(name ?? defaultName, parent, scopeOptions);
    this.#targetSymbol = targetSymbol;
    this.#traitSymbol = traitSymbol;
  }

  /**
   * The target type symbol implementing the trait, if known.
   */
  get targetSymbol(): NamedTypeSymbol | undefined {
    return this.#targetSymbol;
  }

  /**
   * The trait symbol being implemented, if known.
   */
  get traitSymbol(): NamedTypeSymbol | undefined {
    return this.#traitSymbol;
  }

  /**
   * Declaration space for associated types defined in this trait impl block.
   */
  get types(): OutputSpace {
    return this.spaceFor("types")!;
  }

  /**
   * Declaration space for methods and associated constants defined in this
   * trait impl block.
   */
  get values(): OutputSpace {
    return this.spaceFor("values")!;
  }
}
