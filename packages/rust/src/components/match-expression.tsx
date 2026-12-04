import {
  Block,
  childrenArray,
  computed,
  Match,
  Show,
  Switch,
  type Children,
} from "@alloy-js/core";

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
  return (
    <>
      match {props.expression} <Block>{props.children}</Block>
    </>
  );
}

/**
 * Renders a single arm inside a {@link MatchExpression}.
 *
 * Single expressions render inline with a trailing comma (`pat => expr,`);
 * empty or multi-statement bodies (or arms with `block={true}`) render in a
 * {@link BlockScope} without a trailing comma (`pat => { ... }`), matching
 * `rustfmt`.
 *
 * @example
 * ```tsx
 * <MatchArm pattern="Some(n)" guard="n > 0">
 *   n * 2
 * </MatchArm>
 * ```
 */
export function MatchArm(props: MatchArmProps): Children {
  const analysis = computed(() =>
    analyzeBodyChildren(childrenArray(() => props.children)),
  );
  const useBlock = computed(() => {
    if (props.block !== undefined) {
      return props.block;
    }
    return analysis.value.needsBlock;
  });

  return (
    <>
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
    </>
  );
}
