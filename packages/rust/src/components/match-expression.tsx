import {
  Block,
  childrenArray,
  computed,
  Match,
  shallowRef,
  Show,
  Switch,
  type Children,
} from "@alloy-js/core";

import {
  BlockLikeArgContext,
  ConditionalIndentIfBreak,
  useReportBlockLike,
} from "./block-like-marker.jsx";
import { BlockScope } from "./block-scope.jsx";
import { analyzeBodyChildren } from "./expression-utils.js";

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
      !analysis.value.isExplicitBlock,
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
            <ifBreak groupId={armGroupId}>{"{"}</ifBreak>
          </Show>
          <ConditionalIndentIfBreak
            groupId={armGroupId}
            enabled={allowOverflow.value}
          >
            <Show when={allowOverflow.value}>
              <ifBreak groupId={armGroupId}>
                <sbr />
              </ifBreak>
            </Show>
            <BlockLikeArgContext.Provider value={reportBlockLike}>
              {props.children}
            </BlockLikeArgContext.Provider>
          </ConditionalIndentIfBreak>
          <Show when={allowOverflow.value}>
            <ifBreak groupId={armGroupId}>
              <sbr />
            </ifBreak>
            <ifBreak groupId={armGroupId} flatContents=",">
              {"}"}
            </ifBreak>
          </Show>
          <Show when={!allowOverflow.value}>,</Show>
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
