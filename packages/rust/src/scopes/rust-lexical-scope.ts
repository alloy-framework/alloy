import type { OutputSpace } from "@alloy-js/core";

import { RustScopeBase } from "./rust-scope.js";

/**
 * Lexical block scope for Rust expressions and statements.
 * Declares local variable bindings in the `"local-variables"` space.
 */
export class RustLexicalScope extends RustScopeBase {
  public static readonly declarationSpaces: readonly string[] = [
    "local-variables",
  ];

  /**
   * Declaration space for `let` bindings and local variables.
   */
  get localVariables(): OutputSpace {
    return this.spaceFor("local-variables")!;
  }
}
