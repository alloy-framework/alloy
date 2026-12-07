import { RustLexicalScope } from "./rust-lexical-scope.js";

/**
 * Lexical scope for a Rust function or method body.
 *
 * Inherits Rust's `["types", "values"]` namespaces from
 * {@link RustLexicalScope}: generic type parameters and local types live in
 * `types`, while parameters, `let` bindings, and local functions/constants
 * share `values` so colliding names deconflict automatically.
 *
 * Intentionally does NOT pass `ownerSymbol` so that it remains a lexical scope
 * (`isMemberScope === false`) and parameter references resolve normally.
 */
export class RustFunctionScope extends RustLexicalScope {}
