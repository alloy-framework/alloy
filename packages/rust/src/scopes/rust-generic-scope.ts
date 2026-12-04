import type { OutputSpace } from "@alloy-js/core";

import { RustScopeBase } from "./rust-scope.js";

/**
 * Lexical scope holding generic type and lifetime parameters for constructs
 * (such as `impl<T> ...` blocks) that introduce their own generic parameters
 * without owning a separate type declaration symbol.
 */
export class RustGenericScope extends RustScopeBase {
  public static readonly declarationSpaces: readonly string[] = [
    "type-parameters",
  ];

  /**
   * Declaration space for generic type and lifetime parameters.
   */
  get typeParameters(): OutputSpace {
    return this.spaceFor("type-parameters")!;
  }
}
