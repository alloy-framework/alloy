import { For, Indent, memo, type Children } from "@alloy-js/core";

/**
 * Props for {@link Value}.
 */
export interface ValueProps {
  /**
   * JavaScript value to render as a Rust literal expression:
   * - `null` or `undefined` renders `None`
   * - `boolean`, `number`, or `bigint` renders the literal value
   * - `string` renders a JSON-escaped double-quoted string literal
   * - `Array` renders `vec![...]` with recursively rendered elements
   * - `function` is returned as reactive Alloy children
   */
  value?: unknown;
}

/**
 * Renders a JavaScript value as a Rust literal expression (`None`, numbers,
 * booleans, strings, `vec![...]`, or reactive function children).
 *
 * @example
 * ```tsx
 * <LetBinding name="items">
 *   <Value value={[1, 2, 3]} />
 * </LetBinding>
 * ```
 */
export function Value(props: ValueProps): Children {
  return memo((): Children => {
    const value = props.value;

    if (value === undefined || value === null) {
      return "None";
    }
    if (
      typeof value === "number" ||
      typeof value === "boolean" ||
      typeof value === "bigint"
    ) {
      return String(value);
    }
    if (typeof value === "string") {
      return JSON.stringify(value);
    }
    if (Array.isArray(value)) {
      if (value.length === 0) {
        return "vec![]";
      }

      return (
        <group>
          vec![
          <Indent softline trailingBreak>
            <For each={value} comma line ender={<ifBreak>,</ifBreak>}>
              {(item) => <Value value={item} />}
            </For>
          </Indent>
          ]
        </group>
      );
    }
    if (typeof value === "function") {
      return value as () => Children;
    }

    return String(value);
  });
}
