import {
  Block,
  childrenArray,
  computed,
  isComponentCreator,
  Match,
  shallowRef,
  Show,
  Switch,
  type Children,
} from "@alloy-js/core";

import {
  ArrayExpression,
  type ArrayExpressionProps,
} from "./array-expression.jsx";
import {
  BLOCK_LIKE_COMPONENT,
  BlockLikeArgContext,
  useReportBlockLike,
} from "./block-like-marker.js";
import { BlockScope } from "./block-scope.jsx";
import {
  ClosureExpression,
  type ClosureExpressionProps,
} from "./closure-expression.jsx";
import {
  analyzeBodyChildren,
  flattenMeaningfulChildren,
  isHardBreakNode,
} from "./expression-utils.js";
import { ForExpression } from "./for-expression.jsx";
import {
  FunctionCallExpression,
  type FunctionCallExpressionProps,
} from "./function-call-expression.jsx";
import { ElseClause, ElseIfClause, IfExpression } from "./if-expression.jsx";
import { LoopExpression } from "./loop-expression.jsx";
import { MacroCall, type MacroCallProps } from "./macro-call.jsx";
import { StructExpression } from "./struct-expression.jsx";
import { WhileExpression } from "./while-expression.jsx";

/**
 * Props for {@link MatchExpression}.
 */
export interface MatchExpressionProps {
  /**
   * Scrutinee expression matched against each {@link MatchArm}.
   */
  expression: Children;

  /**
   * Match arms (typically {@link MatchArm} components separated with `<List>`
   * or `<For hardline>`).
   */
  children?: Children;
}

/**
 * Props for {@link MatchArm}.
 */
export interface MatchArmProps {
  /**
   * Pattern matched by this arm (e.g., `"Some(x)"`, `"Status::Ok"`, `"_"`).
   */
  pattern: Children;

  /**
   * Optional match guard condition (`pattern if guard => ...`).
   */
  guard?: Children;

  /**
   * Explicitly force block syntax (`pattern => { ... }`) when `true` or inline
   * expression syntax (`pattern => expr,`) when `false`. When omitted, block
   * syntax is chosen automatically for empty or multi-statement bodies
   * (including multiline `code` templates).
   */
  block?: boolean;

  /**
   * Arm body rendered inline (`pat => expr,`) or inside a {@link BlockScope}
   * (`pat => { ... }` without a trailing comma, matching `rustfmt`).
   */
  children?: Children;
}

/**
 * Renders a Rust `match expression { ... }` expression.
 *
 * Separate multiple {@link MatchArm} children with `<List>` or
 * `<For hardline>`.
 *
 * @example
 * ```tsx
 * <MatchExpression expression="result">
 *   <List>
 *     <MatchArm pattern="Ok(val)">val</MatchArm>
 *     <MatchArm pattern="Err(err)">
 *       <List>
 *         <LetStatement name="msg" refkey={msgRef}>err.to_string()</LetStatement>
 *         {code`panic!("{}", ${msgRef})`}
 *       </List>
 *     </MatchArm>
 *   </List>
 * </MatchExpression>
 * ```
 */
export function MatchExpression(props: MatchExpressionProps): Children {
  useReportBlockLike();

  return (
    <BlockLikeArgContext.Provider value={undefined}>
      match {props.expression} <Block>{props.children}</Block>
    </BlockLikeArgContext.Provider>
  );
}

(MatchExpression as unknown as Record<symbol, boolean>)[BLOCK_LIKE_COMPONENT] =
  true;

function isBlockLikeBody(items: Children[]): boolean {
  const meaningful = flattenMeaningfulChildren(items);
  if (meaningful.length === 0) {
    return false;
  }

  for (const item of meaningful) {
    if (
      isComponentCreator(item, MatchExpression) ||
      isComponentCreator(item, IfExpression) ||
      isComponentCreator(item, ElseIfClause) ||
      isComponentCreator(item, ElseClause) ||
      isComponentCreator(item, ForExpression) ||
      isComponentCreator(item, WhileExpression) ||
      isComponentCreator(item, LoopExpression) ||
      isComponentCreator(item, StructExpression) ||
      isHardBreakNode(item)
    ) {
      return true;
    }

    if (isComponentCreator(item, ClosureExpression)) {
      const closureProps = item.props as ClosureExpressionProps | undefined;
      if (
        closureProps?.returnType !== undefined ||
        closureProps?.block === true
      ) {
        return true;
      }
      if (closureProps?.block !== false) {
        const closureAnalysis = analyzeBodyChildren(
          childrenArray(() => closureProps?.children),
        );
        if (closureAnalysis.needsBlock || closureAnalysis.isExplicitBlock) {
          return true;
        }
      }
      continue;
    }

    if (isComponentCreator(item, MacroCall)) {
      const macroProps = item.props as MacroCallProps | undefined;
      if (macroProps?.delimiter === "brace") {
        return true;
      }
      if (macroProps?.args?.some((arg) => isBlockLikeBody([arg]))) {
        return true;
      }
      continue;
    }

    if (isComponentCreator(item, FunctionCallExpression)) {
      const callProps = item.props as FunctionCallExpressionProps | undefined;
      if (callProps?.args?.some((arg) => isBlockLikeBody([arg]))) {
        return true;
      }
      continue;
    }

    if (isComponentCreator(item, ArrayExpression)) {
      const arrayProps = item.props as ArrayExpressionProps | undefined;
      if (arrayProps?.items?.some((elem) => isBlockLikeBody([elem]))) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Renders a single arm inside a {@link MatchExpression}.
 *
 * Single expressions render inline with a trailing comma (`pat => expr,`),
 * automatically switching to a comma-free block (`pat => {\n    expr\n}`) when
 * the arm exceeds `printWidth` (unless `block={false}` is specified or the
 * body is already a block-like expression). Empty or multi-statement bodies
 * (or arms with `block={true}`) render in a {@link BlockScope} without a
 * trailing comma, matching `rustfmt`.
 *
 * @example
 * ```tsx
 * <MatchArm pattern="Some(n)" guard="n > 0">
 *   n * 2
 * </MatchArm>
 * ```
 */
export function MatchArm(props: MatchArmProps): Children {
  const bodyChildren = computed(() => childrenArray(() => props.children));
  const analysis = computed(() => analyzeBodyChildren(bodyChildren.value));
  const useBlock = computed(() => {
    if (props.block !== undefined) {
      return props.block;
    }
    return analysis.value.needsBlock;
  });
  const canOverflowToBlock = computed(
    () =>
      props.block === undefined &&
      !analysis.value.needsBlock &&
      !analysis.value.isExplicitBlock &&
      !isBlockLikeBody(bodyChildren.value),
  );
  const blockLikeCount = shallowRef(0);
  const allowOverflow = computed(() => blockLikeCount.value === 0);
  const reportBlockLike = () => {
    blockLikeCount.value++;
    return () => {
      blockLikeCount.value--;
    };
  };
  const armGroupId = Symbol("match-arm");
  const wrapGroupId = Symbol("match-arm-wrap");

  return (
    <Switch>
      <Match when={canOverflowToBlock.value}>
        <group id={armGroupId}>
          {props.pattern}
          <Show when={props.guard !== undefined}>
            {" if "}
            {props.guard}
          </Show>
          {" => "}
          <Show when={allowOverflow.value}>
            <ifBreak
              groupId={armGroupId}
              flatContents={<group id={wrapGroupId}>{""}</group>}
            >
              <group id={wrapGroupId} maxWidth={-1}>
                {""}
              </group>
            </ifBreak>
          </Show>
          <Show when={!allowOverflow.value}>
            <group id={wrapGroupId}>{""}</group>
          </Show>
          <ifBreak groupId={wrapGroupId}>{"{"}</ifBreak>
          <indentIfBreak groupId={wrapGroupId}>
            <ifBreak groupId={wrapGroupId}>
              <sbr />
            </ifBreak>
            <BlockLikeArgContext.Provider value={reportBlockLike}>
              {props.children}
            </BlockLikeArgContext.Provider>
          </indentIfBreak>
          <ifBreak groupId={wrapGroupId}>
            <sbr />
          </ifBreak>
          <ifBreak groupId={wrapGroupId} flatContents=",">
            {"}"}
          </ifBreak>
        </group>
      </Match>
      <Match else>
        {props.pattern}
        <Show when={props.guard !== undefined}>
          {" if "}
          {props.guard}
        </Show>
        {" => "}
        <Switch>
          <Match when={useBlock.value}>
            <BlockScope>{props.children}</BlockScope>
          </Match>
          <Match when={analysis.value.isExplicitBlock}>{props.children}</Match>
          <Match else>{props.children},</Match>
        </Switch>
      </Match>
    </Switch>
  );
}
