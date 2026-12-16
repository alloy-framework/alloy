import {
  computed,
  For,
  Indent,
  shallowRef,
  Show,
  useContext,
  type Children,
} from "@alloy-js/core";

import { useRustFormatOptions } from "../context/format-options.js";
import {
  BlockLikeArgContext,
  WrappableSingleItem,
} from "./block-like-marker.jsx";
import {
  flattenMeaningfulChildren,
  isHardBreakNode,
} from "./expression-utils.js";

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

function hasStaticBreak(item: Children): boolean {
  const meaningful = flattenMeaningfulChildren([item]);
  if (meaningful.length === 0) {
    return true;
  }

  return meaningful.some(
    (entry) =>
      isHardBreakNode(entry) ||
      (typeof entry === "string" && entry.includes("\n")),
  );
}

/**
 * Renders a Rust array literal (`[a, b, c]`) with `rustfmt`-style wrapping,
 * breaking multi-element arrays onto indented lines with a trailing comma when
 * the interior exceeds `arrayWidth` (default `60`) or the enclosing line
 * exceeds `printWidth`, while keeping single block-like elements hugged
 * (`[MyStruct { ... }]`).
 *
 * @example
 * ```tsx
 * <ArrayExpression items={['"alpha"', '"beta"', '"gamma"']} />
 * ```
 */
export function ArrayExpression(props: ArrayExpressionProps): Children {
  const formatOptions = useRustFormatOptions();
  const parentReportBlockLike = useContext(BlockLikeArgContext);
  const hasItemsProp = computed(() => props.items !== undefined);
  const items = computed(() => props.items ?? []);
  const blockLikeCount = shallowRef(0);
  const reportBlockLike = () => {
    blockLikeCount.value++;
    const parentCleanup = parentReportBlockLike?.();
    return () => {
      blockLikeCount.value--;
      parentCleanup?.();
    };
  };
  const shouldWrapSoleItem = computed(
    () =>
      items.value.length === 1 &&
      !hasStaticBreak(items.value[0]) &&
      blockLikeCount.value === 0,
  );
  const singleItemGroupId = Symbol("array-single-item");

  return (
    <>
      [
      <Show when={items.value.length === 1}>
        <group id={singleItemGroupId}>
          <WrappableSingleItem
            groupId={singleItemGroupId}
            enabled={shouldWrapSoleItem.value}
            reportBlockLike={reportBlockLike}
            trailingComma
          >
            {items.value[0]}
          </WrappableSingleItem>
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
