import type { OutputSpace } from "@alloy-js/core";

import { RustLexicalScope } from "./rust-lexical-scope.js";

/**
 * Lexical scope for a Rust function or method body.
 *
 * Provides declaration spaces for local variables, parameters, and generic
 * type parameters. Intentionally does NOT pass `ownerSymbol` so that it
 * remains a lexical scope (`isMemberScope === false`) and parameter references
 * resolve normally.
 */
export class RustFunctionScope extends RustLexicalScope {
  public static readonly declarationSpaces: readonly string[] = [
    "local-variables",
    "parameters",
    "type-parameters",
  ];

  /**
   * Declaration space for function parameters.
   */
  get parameters(): OutputSpace {
    return this.spaceFor("parameters")!;
  }

  /**
   * Declaration space for generic type parameters scoped to the function.
   */
  get typeParameters(): OutputSpace {
    return this.spaceFor("type-parameters")!;
  }
}
