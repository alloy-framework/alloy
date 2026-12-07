import type { OutputSpace } from "@alloy-js/core";

import { RustScopeBase } from "./rust-scope.js";

/**
 * Lexical block scope for Rust expressions and statements.
 *
 * Mirrors Rust's two namespaces: `types` (local `struct`, `enum`, `trait`,
 * `type` aliases, and type parameters) and `values` (`let` bindings,
 * parameters, local `fn`, `const`, and `static` items).
 */
export class RustLexicalScope extends RustScopeBase {
  public static readonly declarationSpaces: readonly string[] = [
    "types",
    "values",
  ];

  /**
   * Type namespace for local type declarations within this block.
   */
  get types(): OutputSpace {
    return this.spaceFor("types")!;
  }

  /**
   * Value namespace for local variable bindings, parameters, and local items.
   */
  get values(): OutputSpace {
    return this.spaceFor("values")!;
  }
}
