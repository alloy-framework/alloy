import { For, Indent, memo, type Children } from "@alloy-js/core";

import { useRustFormatOptions } from "../context/format-options.js";

/**
 * Props for {@link ValueExpression}.
 */
export interface ValueExpressionProps {
  /**
   * JavaScript value to render as a Rust literal expression:
   * - `null` or `undefined` renders `None`
   * - `boolean` or `bigint` renders the literal value
   * - `number` renders the numeric literal, handling `NaN` (`f64::NAN`),
   *   `Infinity` (`f64::INFINITY`), `-Infinity` (`f64::NEG_INFINITY`), and
   *   `asFloat` whole-number formatting (`0.0`, `1.0`)
   * - `string` renders a double-quoted Rust string literal with valid Rust
   *   escapes (`\\`, `\"`, `\n`, `\r`, `\t`, `\0`, `\u{XXXX}`)
   * - `Array` renders `vec![...]` with recursively rendered elements
   * - `function` is returned as reactive Alloy children
   *
   * Unsupported values (such as plain objects) throw an error instead of
   * emitting invalid Rust like `[object Object]`.
   */
  value?: unknown;

  /**
   * When `true`, formats finite whole-number values as Rust float literals
   * (e.g., `0` -> `0.0`, `1` -> `1.0`). Also propagated to nested `Array`
   * elements.
   */
  asFloat?: boolean;
}

/**
 * Escape a JavaScript string into valid Rust string literal content (without
 * surrounding double quotes).
 *
 * Uses only Rust-valid escape sequences (`\\`, `\"`, `\n`, `\r`, `\t`, `\0`,
 * and `\u{XXXX}` for control characters), avoiding JavaScript/JSON-only
 * escapes like `\b`, `\f`, or `\uXXXX` that are syntax errors in Rust.
 */
export function escapeRustString(value: string): string {
  let out = "";

  for (const ch of value) {
    switch (ch) {
      case "\\":
        out += "\\\\";
        break;
      case '"':
        out += '\\"';
        break;
      case "\n":
        out += "\\n";
        break;
      case "\r":
        out += "\\r";
        break;
      case "\t":
        out += "\\t";
        break;
      case "\0":
        out += "\\0";
        break;
      default: {
        const cp = ch.codePointAt(0)!;
        if (cp < 0x20 || cp === 0x7f || (cp >= 0x80 && cp <= 0x9f)) {
          out += `\\u{${cp.toString(16)}}`;
        } else {
          out += ch;
        }
        break;
      }
    }
  }

  return out;
}

function formatRustNumber(value: number, asFloat: boolean): string {
  if (Number.isNaN(value)) {
    return "f64::NAN";
  }
  if (value === Infinity) {
    return "f64::INFINITY";
  }
  if (value === -Infinity) {
    return "f64::NEG_INFINITY";
  }
  if (Object.is(value, -0)) {
    return asFloat ? "-0.0" : "0";
  }

  const str = String(value);
  if (
    asFloat &&
    !str.includes(".") &&
    !str.includes("e") &&
    !str.includes("E")
  ) {
    return `${str}.0`;
  }

  return str;
}

/**
 * Renders a JavaScript value as a Rust literal expression (`None`, numbers,
 * floats, booleans, Rust-escaped strings, `vec![...]`, or reactive function
 * children).
 *
 * @example
 * ```tsx
 * <LetStatement name="items">
 *   <ValueExpression value={[1, 2, 3]} />
 * </LetStatement>
 * ```
 */
export function ValueExpression(props: ValueExpressionProps): Children {
  const formatOptions = useRustFormatOptions();

  return memo((): Children => {
    const value = props.value;

    if (value === undefined || value === null) {
      return "None";
    }
    if (typeof value === "number") {
      return formatRustNumber(value, Boolean(props.asFloat));
    }
    if (typeof value === "boolean" || typeof value === "bigint") {
      return String(value);
    }
    if (typeof value === "string") {
      return `"${escapeRustString(value)}"`;
    }
    if (Array.isArray(value)) {
      if (value.length === 0) {
        return "vec![]";
      }

      return (
        <>
          vec![
          <group
            maxWidth={value.length > 1 ? formatOptions.arrayWidth : undefined}
          >
            <Indent softline trailingBreak>
              <For each={value} comma line ender={<ifBreak>,</ifBreak>}>
                {(item) => (
                  <ValueExpression value={item} asFloat={props.asFloat} />
                )}
              </For>
            </Indent>
          </group>
          ]
        </>
      );
    }
    if (typeof value === "function") {
      return value as () => Children;
    }

    throw new Error(
      `Unsupported Rust ValueExpression value of type "${typeof value}". Use StructExpression for Rust structs or pass a primitive, array, or reactive function.`,
    );
  });
}
