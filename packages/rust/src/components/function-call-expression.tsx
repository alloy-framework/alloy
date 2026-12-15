import {
  computed,
  createContext,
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
import { BlockExpression } from "./block-expression.jsx";
import {
  BLOCK_LIKE_COMPONENT,
  BlockLikeArgContext,
} from "./block-like-marker.js";
import { BlockScope } from "./block-scope.jsx";
import { ClosureExpression } from "./closure-expression.jsx";
import {
  flattenMeaningfulChildren,
  isHardBreakNode,
} from "./expression-utils.js";
import { ForExpression } from "./for-expression.jsx";
import { ElseClause, ElseIfClause, IfExpression } from "./if-expression.jsx";
import { LoopExpression } from "./loop-expression.jsx";
import { MacroCall } from "./macro-call.jsx";
import { StructExpression } from "./struct-expression.jsx";
import { WhileExpression } from "./while-expression.jsx";

/**
 * Tracks the outer `<group id maxWidth={fnCallWidth}>` symbol when a
 * {@link FunctionCallExpression} is rendered directly as the sole argument of
 * an enclosing single-argument {@link FunctionCallExpression}, allowing nested
 * call chains (`Err(S::Error::custom(\n    "...",\n))`) to break at the inner
 * call while hugging rendered block-like arguments (even behind user wrapper
 * components).
 */
const SingleArgCallOverflowContext = createContext<symbol | undefined>(
  undefined,
);

function isSingleCallExpression(arg: Children): boolean {
  const meaningful = flattenMeaningfulChildren([arg]);
  return (
    meaningful.length === 1 &&
    isComponentCreator(meaningful[0], FunctionCallExpression)
  );
}

function isNonWrappableSingleArg(arg: Children): boolean {
  const meaningful = flattenMeaningfulChildren([arg]);
  if (meaningful.length === 0) {
    return true;
  }

  for (const item of meaningful) {
    if (
      isComponentCreator(item, BlockExpression) ||
      isComponentCreator(item, BlockScope) ||
      isComponentCreator(item, ClosureExpression) ||
      isComponentCreator(item, StructExpression) ||
      isComponentCreator(item, IfExpression) ||
      isComponentCreator(item, ElseIfClause) ||
      isComponentCreator(item, ElseClause) ||
      isComponentCreator(item, ForExpression) ||
      isComponentCreator(item, WhileExpression) ||
      isComponentCreator(item, LoopExpression) ||
      isComponentCreator(item, MacroCall) ||
      isComponentCreator(item, ArrayExpression) ||
      isHardBreakNode(item) ||
      (typeof item === "string" && item.includes("\n"))
    ) {
      return true;
    }

    if (
      isComponentCreator(item) &&
      (item.component as unknown as Record<symbol, unknown>)[
        BLOCK_LIKE_COMPONENT
      ] === true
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
 * while keeping single-argument calls (such as closures or struct literals)
 * unindented and collapsing nested single-argument call chains
 * (`outer(inner(\n    arg,\n))`) to match `rustfmt`.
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
  const soleArgIsCall = computed(
    () => args.value.length === 1 && isSingleCallExpression(args.value[0]),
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
  const soleArgWrapGroupId = Symbol("single-arg-wrap");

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
      <Show when={args.value.length === 1 && soleArgIsCall.value}>
        <Show when={!inSingleArgCall}>
          <group id={ownOuterGroupId} maxWidth={formatOptions.fnCallWidth}>
            <SingleArgCallOverflowContext.Provider value={ownOuterGroupId}>
              {args.value[0]}
            </SingleArgCallOverflowContext.Provider>
          </group>
        </Show>
        <Show when={inSingleArgCall}>{args.value[0]}</Show>
      </Show>
      <Show
        when={
          args.value.length === 1 && !soleArgIsCall.value && inSingleArgCall
        }
      >
        <Show when={shouldWrapSoleArg.value}>
          <ifBreak
            groupId={outerCallGroupId!}
            flatContents={<group id={soleArgWrapGroupId}>{""}</group>}
          >
            <group id={soleArgWrapGroupId} maxWidth={-1}>
              {""}
            </group>
          </ifBreak>
        </Show>
        <Show when={!shouldWrapSoleArg.value}>
          <group id={soleArgWrapGroupId}>{""}</group>
        </Show>
        <indentIfBreak groupId={soleArgWrapGroupId}>
          <ifBreak groupId={soleArgWrapGroupId}>
            <sbr />
          </ifBreak>
          <SingleArgCallOverflowContext.Provider value={undefined}>
            <BlockLikeArgContext.Provider value={reportBlockLike}>
              {args.value[0]}
            </BlockLikeArgContext.Provider>
          </SingleArgCallOverflowContext.Provider>
          <ifBreak groupId={soleArgWrapGroupId}>,</ifBreak>
        </indentIfBreak>
        <ifBreak groupId={soleArgWrapGroupId}>
          <sbr />
        </ifBreak>
      </Show>
      <Show
        when={
          args.value.length === 1 && !soleArgIsCall.value && !inSingleArgCall
        }
      >
        <SingleArgCallOverflowContext.Provider value={undefined}>
          {args.value[0]}
        </SingleArgCallOverflowContext.Provider>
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
