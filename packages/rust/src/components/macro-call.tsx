import {
  computed,
  For,
  Indent,
  memo,
  shallowRef,
  Show,
  untrack,
  useContext,
  type Children,
} from "@alloy-js/core";

import { useRustFormatOptions } from "../context/format-options.js";
import {
  BlockLikeArgContext,
  SingleArgCallOverflowContext,
  useReportBlockLikeWhen,
  WrappableSingleItem,
} from "./block-like-marker.jsx";
import {
  flattenMeaningfulChildren,
  isHardBreakNode,
} from "./expression-utils.js";

/**
 * Props for {@link MacroCall}.
 */
export interface MacroCallProps {
  /**
   * Macro name or path (e.g., `"println"`, `"vec"`, `"serde_json::json"`).
   */
  name: Children;

  /**
   * Comma-separated macro arguments formatted with `<group>` wrapping.
   */
  args?: readonly Children[];

  /**
   * Raw macro token-tree body rendered inside the delimiters when `args` is
   * omitted.
   */
  children?: Children;

  /**
   * Delimiter style for the macro invocation:
   * - `"paren"` (default): `name!(...)`
   * - `"bracket"`: `name![...]`
   * - `"brace"`: `name! {...}` (with a space before `{`, matching `rustfmt`)
   */
  delimiter?: "paren" | "bracket" | "brace";

  /**
   * When `true`, emits a trailing comma when multi-line wrapping breaks the
   * argument list (useful for variadic macros like `vec!` or `println!`).
   * Defaults to `false` because fixed-arity `macro_rules!` invocations reject
   * trailing commas.
   */
  trailingComma?: boolean;
}

const MACRO_DELIMITERS: Record<
  NonNullable<MacroCallProps["delimiter"]>,
  readonly [string, string]
> = {
  paren: ["(", ")"],
  bracket: ["[", "]"],
  brace: ["{", "}"],
};

function hasStaticBreak(arg: Children): boolean {
  const meaningful = flattenMeaningfulChildren([arg]);
  if (meaningful.length === 0) {
    return true;
  }

  return meaningful.some(
    (item) =>
      isHardBreakNode(item) ||
      (typeof item === "string" && item.includes("\n")),
  );
}

/**
 * Renders a Rust macro invocation (`name!(args)`, `name![args]`, or
 * `name! {args}`) with rustfmt-style `<group>` wrapping.
 *
 * @example
 * ```tsx
 * <MacroCall name="vec" delimiter="bracket" args={["1", "2", "3"]} trailingComma />
 * ```
 */
export function MacroCall(props: MacroCallProps): Children {
  const formatOptions = useRustFormatOptions();
  const outerCallGroupId = useContext(SingleArgCallOverflowContext);
  const parentReportBlockLike = useContext(BlockLikeArgContext);
  const delimiter = computed(() => props.delimiter ?? "paren");
  const delimiters = computed(() => MACRO_DELIMITERS[delimiter.value]);
  const hasArgsProp = computed(() => props.args !== undefined);
  const args = computed(() => props.args ?? []);
  const trailingEnder = computed(() =>
    props.trailingComma ? <ifBreak>,</ifBreak> : undefined,
  );
  const isNestedParenMacro = computed(
    () =>
      outerCallGroupId !== undefined &&
      delimiter.value === "paren" &&
      args.value.length > 0,
  );
  const maxWidth = computed(() => {
    if (args.value.length <= 1) {
      return undefined;
    }
    if (delimiter.value === "paren") {
      return formatOptions.fnCallWidth;
    }
    if (delimiter.value === "bracket") {
      return formatOptions.arrayWidth;
    }
    return undefined;
  });
  const blockLikeCount = shallowRef(0);
  const reportBlockLike = () => {
    blockLikeCount.value++;
    const parentCleanup = parentReportBlockLike?.();
    return () => {
      blockLikeCount.value--;
      parentCleanup?.();
    };
  };
  const shouldWrapSoleArg = computed(
    () =>
      args.value.length === 1 &&
      !hasStaticBreak(args.value[0]) &&
      blockLikeCount.value === 0,
  );
  const ownSingleArgGroupId = Symbol("macro-single-arg");

  useReportBlockLikeWhen(() => delimiter.value === "brace");

  return (
    <>
      <SingleArgCallOverflowContext.Provider value={undefined}>
        <BlockLikeArgContext.Provider value={undefined}>
          {props.name}
        </BlockLikeArgContext.Provider>
      </SingleArgCallOverflowContext.Provider>
      !{delimiter.value === "brace" && " "}
      {delimiters.value[0]}
      <Show when={args.value.length === 1 && isNestedParenMacro.value}>
        <WrappableSingleItem
          groupId={outerCallGroupId!}
          enabled={shouldWrapSoleArg.value}
          reportBlockLike={reportBlockLike}
          trailingComma={Boolean(props.trailingComma)}
        >
          {args.value[0]}
        </WrappableSingleItem>
      </Show>
      <Show when={args.value.length === 1 && !isNestedParenMacro.value}>
        <group id={ownSingleArgGroupId}>
          <WrappableSingleItem
            groupId={ownSingleArgGroupId}
            enabled={shouldWrapSoleArg.value}
            reportBlockLike={reportBlockLike}
            trailingComma={Boolean(props.trailingComma)}
          >
            {args.value[0]}
          </WrappableSingleItem>
        </group>
      </Show>
      <Show when={args.value.length > 1 && isNestedParenMacro.value}>
        <SingleArgCallOverflowContext.Provider value={undefined}>
          <Indent softline trailingBreak>
            <For each={args.value} comma line ender={trailingEnder.value}>
              {(arg) => arg}
            </For>
          </Indent>
        </SingleArgCallOverflowContext.Provider>
      </Show>
      <Show when={args.value.length > 1 && !isNestedParenMacro.value}>
        {memo(() => {
          const cap = maxWidth.value;
          return untrack(() => (
            <group maxWidth={cap}>
              <SingleArgCallOverflowContext.Provider value={undefined}>
                <Indent softline trailingBreak>
                  <For each={args.value} comma line ender={trailingEnder.value}>
                    {(arg) => arg}
                  </For>
                </Indent>
              </SingleArgCallOverflowContext.Provider>
            </group>
          ));
        })}
      </Show>
      <Show when={!hasArgsProp.value && props.children !== undefined}>
        <SingleArgCallOverflowContext.Provider value={undefined}>
          <group>{props.children}</group>
        </SingleArgCallOverflowContext.Provider>
      </Show>
      {delimiters.value[1]}
    </>
  );
}
