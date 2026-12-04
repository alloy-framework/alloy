import {
  createNamePolicy,
  useNamePolicy,
  type NamePolicy,
} from "@alloy-js/core";
import { constantCase, pascalCase, snakeCase } from "change-case";

/**
 * Element kinds recognized by the Rust naming policy.
 */
export type RustElements =
  | "function"
  | "method"
  | "struct"
  | "enum"
  | "enum-variant"
  | "trait"
  | "type-alias"
  | "type-parameter"
  | "field"
  | "variable"
  | "parameter"
  | "constant"
  | "module";

/**
 * Rust keywords that cannot be escaped with raw identifier syntax (`r#...`).
 *
 * Per the Rust Reference, `crate`, `self`, `super`, and `Self` are forbidden
 * as raw identifiers and must instead be disambiguated with a suffix.
 */
const NON_RAW_KEYWORDS = new Set(["crate", "self", "super", "Self"]);

/**
 * Strict and reserved Rust keywords that can be escaped with `r#`.
 */
const RAW_ESCAPABLE_KEYWORDS = new Set([
  // Strict keywords (excluding NON_RAW_KEYWORDS)
  "as",
  "async",
  "await",
  "break",
  "const",
  "continue",
  "dyn",
  "else",
  "enum",
  "extern",
  "false",
  "fn",
  "for",
  "if",
  "impl",
  "in",
  "let",
  "loop",
  "match",
  "mod",
  "move",
  "mut",
  "pub",
  "ref",
  "return",
  "static",
  "struct",
  "trait",
  "true",
  "type",
  "unsafe",
  "use",
  "where",
  "while",
  // Reserved keywords
  "abstract",
  "become",
  "box",
  "do",
  "final",
  "gen",
  "macro",
  "override",
  "priv",
  "try",
  "typeof",
  "unsized",
  "virtual",
  "yield",
]);

function ensureNonReservedName(name: string): string {
  if (NON_RAW_KEYWORDS.has(name)) {
    return `${name}_`;
  }

  if (RAW_ESCAPABLE_KEYWORDS.has(name)) {
    return `r#${name}`;
  }

  return name;
}

/**
 * Create a Rust naming policy that converts names to idiomatic Rust casing
 * (`PascalCase` for types, `SCREAMING_SNAKE_CASE` for constants, `snake_case`
 * for functions, fields, variables, parameters, and modules) and escapes
 * reserved Rust keywords.
 *
 * Raw-escapable keywords are prefixed with `r#` (e.g., `r#type`). Non-raw
 * keywords (`self`, `Self`, `super`, `crate`) are suffixed with `_` because
 * Rust forbids them as raw identifiers.
 */
export function createRustNamePolicy(): NamePolicy<RustElements> {
  return createNamePolicy((name, element) => {
    let transformedName: string;

    switch (element) {
      case "struct":
      case "enum":
      case "enum-variant":
      case "trait":
      case "type-alias":
      case "type-parameter":
        transformedName = pascalCase(name);
        break;
      case "constant":
        transformedName = constantCase(name);
        break;
      default:
        transformedName = snakeCase(name);
        break;
    }

    return ensureNonReservedName(transformedName);
  });
}

/**
 * Retrieve the active Rust naming policy from context.
 */
export function useRustNamePolicy(): NamePolicy<RustElements> {
  return useNamePolicy();
}
