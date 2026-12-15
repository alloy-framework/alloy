import { computed, For, Indent, Show, type Children } from "@alloy-js/core";

import { useRustFormatOptions } from "../context/format-options.js";

/**
 * Props for {@link ArrayExpression}.
 */
export interface ArrayExpressionProps {
  /**
   * Array element expressions rendered inside `[...]` as a comma-separated
   * list with a trailing comma when broken across lines.
   */
  items?: readonly Children[];

  /**
   * Raw array interior rendered inside `[...]` when `items` is omitted (for
   * example, repeat syntax like `0; 16` or custom `<For>` content).
   */
  children?: Children;
}

/**
 * Renders a Rust array literal (`[a, b, c]`) with `rustfmt`-style wrapping,
 * breaking multi-element arrays onto indented lines with a trailing comma when
 * the interior exceeds `arrayWidth` (default `60`) or the enclosing line
 * exceeds `printWidth`.
 *
 * @example
 * ```tsx
 * <ArrayExpression items={['"alpha"', '"beta"', '"gamma"']} />
 * ```
 */
export function ArrayExpression(props: ArrayExpressionProps): Children {
  const formatOptions = useRustFormatOptions();
  const hasItemsProp = computed(() => props.items !== undefined);
  const items = computed(() => props.items ?? []);

  return (
    <>
      [
      <Show when={items.value.length === 1}>
        <group>
          <Indent softline trailingBreak>
            {items.value[0]}
            <ifBreak>,</ifBreak>
          </Indent>
        </group>
      </Show>
      <Show when={items.value.length > 1}>
        <group maxWidth={formatOptions.arrayWidth}>
          <Indent softline trailingBreak>
            <For each={items.value} comma line ender={<ifBreak>,</ifBreak>}>
              {(item) => item}
            </For>
          </Indent>
        </group>
      </Show>
      <Show when={!hasItemsProp.value && props.children !== undefined}>
        <group>{props.children}</group>
      </Show>
      ]
    </>
  );
}
