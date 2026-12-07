import type { OutputSpace } from "@alloy-js/core";

import { RustScopeBase } from "./rust-scope.js";

/**
 * Lexical scope holding generic parameters (type parameters in `types` and
 * const generic parameters in `values`) for a struct, enum, trait, type alias,
 * or `impl` block.
 *
 * Generic parameters are lexical (never member symbols), so they render as bare
 * identifiers (`T`) inside the item and cannot be referenced from outside.
 */
export class RustGenericScope extends RustScopeBase {
  public static readonly declarationSpaces: readonly string[] = [
    "types",
    "values",
  ];

  /**
   * Declaration space for generic type parameters (e.g., `T`, `E`).
   */
  get types(): OutputSpace {
    return this.spaceFor("types")!;
  }

  /**
   * Declaration space for const generic parameters (e.g., `const N: usize`).
   */
  get values(): OutputSpace {
    return this.spaceFor("values")!;
  }
}
