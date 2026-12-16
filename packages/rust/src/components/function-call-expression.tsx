import {
  computed,
  For,
  Indent,
  isComponentCreator,
  shallowRef,
  Show,
  useContext,
  type Children,
} from "@alloy-js/core";

import { useRustFormatOptions } from "../context/format-options.js";
import { ArrayExpression } from "./array-expression.jsx";
import {
  BlockLikeArgContext,
  SingleArgCallOverflowContext,
  WrappableSingleItem,
} from "./block-like-marker.jsx";
import { ClosureExpression } from "./closure-expression.jsx";
import {
  flattenMeaningfulChildren,
  isHardBreakNode,
} from "./expression-utils.js";
import { MacroCall, type MacroCallProps } from "./macro-call.jsx";

function isSingleNestedCallExpression(arg: Children): boolean {
  const meaningful = flattenMeaningfulChildren([arg]);
  if (meaningful.length !== 1) {
    return false;
  }

  const item = meaningful[0];
  if (isComponentCreator(item, FunctionCallExpression)) {
    return true;
  }

  if (isComponentCreator(item, MacroCall)) {
    const macroProps = item.props as MacroCallProps | undefined;
    return (
      (macroProps?.delimiter ?? "paren") === "paren" &&
      macroProps?.args !== undefined &&
      macroProps.args.length > 0
    );
  }

  return false;
}

function isNonWrappableSingleArg(arg: Children): boolean {
  const meaningful = flattenMeaningfulChildren([arg]);
  if (meaningful.length === 0) {
    return true;
  }

  for (const item of meaningful) {
    if (
      isComponentCreator(item, ArrayExpression) ||
      isComponentCreator(item, MacroCall) ||
      isComponentCreator(item, ClosureExpression) ||
      isHardBreakNode(item) ||
      (typeof item === "string" && item.includes("\n"))
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Props for {@link FunctionCallExpression}.
 */
export interface FunctionCallExpressionProps {
  /**
   * Callee expression or refkey (e.g., `"compute"`, `fnRef`, `"Vec::new"`).
   */
  target: Children;

  /**
   * Positional call arguments rendered inside `(...)`.
   */
  args?: readonly Children[];

  /**
   * Optional turbofish generic arguments (`::<T, U>`).
   */
  typeArgs?: readonly Children[];
}

/**
 * Renders a Rust function call expression (`target::<T, U>(arg1, arg2)`),
 * wrapping turbofish type arguments and multi-argument calls onto indented
 * lines with trailing commas when `fnCallWidth` or `printWidth` is exceeded,
 * wrapping standalone non-block-like single-argument calls at `printWidth`,
 * keeping block-like/array/macro/closure arguments hugged, and collapsing
 * nested single-argument call chains (`outer(inner(\n    arg,\n))`) to match
 * `rustfmt`.
 *
 * @example
 * ```tsx
 * <FunctionCallExpression
 *   target="serde_json::from_str"
 *   typeArgs={[userRef]}
 *   args={["payload"]}
 * />
 * ```
 */
export function FunctionCallExpression(
  props: FunctionCallExpressionProps,
): Children {
  const formatOptions = useRustFormatOptions();
  const outerCallGroupId = useContext(SingleArgCallOverflowContext);
  const inSingleArgCall = outerCallGroupId !== undefined;
  const parentReportBlockLike = useContext(BlockLikeArgContext);
  const typeArgs = computed(() => props.typeArgs ?? []);
  const args = computed(() => props.args ?? []);
  const soleArgIsNestedCall = computed(
    () =>
      args.value.length === 1 && isSingleNestedCallExpression(args.value[0]),
  );
  const isStaticNonWrappable = computed(
    () => args.value.length === 1 && isNonWrappableSingleArg(args.value[0]),
  );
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
    () => !isStaticNonWrappable.value && blockLikeCount.value === 0,
  );
  const ownOuterGroupId = Symbol("single-arg-call");
  const ownStandaloneGroupId = Symbol("standalone-single-arg");

  return (
    <>
      <SingleArgCallOverflowContext.Provider value={undefined}>
        <BlockLikeArgContext.Provider value={undefined}>
          {props.target}
          <Show when={typeArgs.value.length > 0}>
            <group>
              ::{"<"}
              <Indent softline trailingBreak>
                <For
                  each={typeArgs.value}
                  comma
                  line
                  ender={<ifBreak>,</ifBreak>}
                >
                  {(typeArg) => typeArg}
                </For>
              </Indent>
              {">"}
            </group>
          </Show>
        </BlockLikeArgContext.Provider>
      </SingleArgCallOverflowContext.Provider>
      (
      <Show when={args.value.length === 1 && soleArgIsNestedCall.value}>
        <Show when={!inSingleArgCall}>
          <group id={ownOuterGroupId} maxWidth={formatOptions.fnCallWidth}>
            <SingleArgCallOverflowContext.Provider value={ownOuterGroupId}>
              {args.value[0]}
            </SingleArgCallOverflowContext.Provider>
          </group>
        </Show>
        <Show when={inSingleArgCall}>{args.value[0]}</Show>
      </Show>
      <Show when={args.value.length === 1 && !soleArgIsNestedCall.value}>
        <Show when={inSingleArgCall}>
          <WrappableSingleItem
            groupId={outerCallGroupId!}
            enabled={shouldWrapSoleArg.value}
            reportBlockLike={reportBlockLike}
            trailingComma
          >
            {args.value[0]}
          </WrappableSingleItem>
        </Show>
        <Show when={!inSingleArgCall}>
          <group id={ownStandaloneGroupId}>
            <WrappableSingleItem
              groupId={ownStandaloneGroupId}
              enabled={shouldWrapSoleArg.value}
              reportBlockLike={reportBlockLike}
              trailingComma
            >
              {args.value[0]}
            </WrappableSingleItem>
          </group>
        </Show>
      </Show>
      <Show when={args.value.length > 1}>
        <Show when={!inSingleArgCall}>
          <group maxWidth={formatOptions.fnCallWidth}>
            <Indent softline trailingBreak>
              <SingleArgCallOverflowContext.Provider value={undefined}>
                <For each={args.value} comma line ender={<ifBreak>,</ifBreak>}>
                  {(arg) => arg}
                </For>
              </SingleArgCallOverflowContext.Provider>
            </Indent>
          </group>
        </Show>
        <Show when={inSingleArgCall}>
          <Indent softline trailingBreak>
            <SingleArgCallOverflowContext.Provider value={undefined}>
              <For each={args.value} comma line ender={<ifBreak>,</ifBreak>}>
                {(arg) => arg}
              </For>
            </SingleArgCallOverflowContext.Provider>
          </Indent>
        </Show>
      </Show>
      )
    </>
  );
}
