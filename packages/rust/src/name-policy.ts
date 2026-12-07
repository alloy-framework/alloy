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

const SNAKE_CASE_OPTIONS = {
  prefixCharacters: "_",
  suffixCharacters: "_",
};

/**
 * Check whether `name` is one of the four Rust keywords (`crate`, `self`,
 * `super`, `Self`) that cannot be escaped with raw identifier syntax (`r#...`)
 * and must be suffixed with `_` instead.
 */
export function isNonRawRustKeyword(name: string): boolean {
  return NON_RAW_KEYWORDS.has(name);
}

/**
 * Escape a Rust identifier if it collides with a strict or reserved keyword.
 *
 * - Raw-escapable keywords are prefixed with `r#` (e.g., `"type"` -> `"r#type"`).
 * - Non-raw keywords (`crate`, `self`, `super`, `Self`) are suffixed with `_`
 *   because Rust forbids them as raw identifiers.
 * - Already raw-escaped identifiers (`r#...`) and non-keyword identifiers are
 *   returned unchanged.
 */
export function escapeRustIdentifier(name: string): string {
  if (name.startsWith("r#")) {
    return name;
  }

  if (NON_RAW_KEYWORDS.has(name)) {
    return `${name}_`;
  }

  if (RAW_ESCAPABLE_KEYWORDS.has(name)) {
    return `r#${name}`;
  }

  return name;
}

function sanitizeRustIdentifier(name: string): string {
  const cleaned = name.replace(/[^A-Za-z0-9_]/g, "");
  if (cleaned.length === 0) {
    return "_";
  }

  if (/^[0-9]/.test(cleaned)) {
    return `_${cleaned}`;
  }

  return cleaned;
}

/**
 * Create a Rust naming policy that converts names to idiomatic Rust casing
 * (`PascalCase` for types, `SCREAMING_SNAKE_CASE` for constants, `snake_case`
 * for functions, fields, variables, parameters, and modules), preserves
 * leading/trailing underscores in snake/constant case, sanitizes digit-leading
 * or invalid characters, and escapes reserved Rust keywords.
 *
 * Raw-escapable keywords are prefixed with `r#` (e.g., `r#type`). Non-raw
 * keywords (`self`, `Self`, `super`, `crate`) are suffixed with `_` because
 * Rust forbids them as raw identifiers.
 */
export function createRustNamePolicy(): NamePolicy<RustElements> {
  return createNamePolicy((name, element) => {
    if (name === "_") {
      return "_";
    }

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
        transformedName = constantCase(name, SNAKE_CASE_OPTIONS);
        break;
      default:
        transformedName = snakeCase(name, SNAKE_CASE_OPTIONS);
        break;
    }

    return escapeRustIdentifier(sanitizeRustIdentifier(transformedName));
  });
}

/**
 * Retrieve the active Rust naming policy from context.
 */
export function useRustNamePolicy(): NamePolicy<RustElements> {
  return useNamePolicy();
}
