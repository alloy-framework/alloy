import {
  Block,
  childrenArray,
  For,
  isComponentCreator,
  memo,
  Show,
  type Children,
} from "@alloy-js/core";

import { BlockScope } from "./block-scope.jsx";
import {
  filterNonWhitespaceChildren,
  isHardBreakNode,
  shouldUseBlockBody,
} from "./expression-utils.js";

/**
 * Props for {@link MatchExpression}.
 */
export interface MatchExpressionProps {
  /**
   * Scrutinee expression matched against each {@link MatchArm}.
   */
  expression: Children;

  /**
   * Match arms (typically {@link MatchArm} components, either directly as
   * siblings or wrapped in `<List>`).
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
   * Explicitly force block syntax (`pattern => { ... },`) when `true` or inline
   * expression syntax (`pattern => expr,`) when `false`. When omitted, block
   * syntax is chosen automatically for empty or multi-statement bodies.
   */
  block?: boolean;

  /**
   * Arm body rendered inline (`pat => expr,`) or inside a {@link BlockScope}
   * (`pat => { ... },`).
   */
  children?: Children;
}

/**
 * Renders a Rust `match expression { ... }` expression.
 *
 * @example
 * ```tsx
 * <MatchExpression expression="result">
 *   <MatchArm pattern="Ok(val)">val</MatchArm>
 *   <MatchArm pattern="Err(err)">
 *     <LetBinding name="msg" refkey={msgRef}>err.to_string()</LetBinding>
 *     <hbr />
 *     {code`panic!("{}", ${msgRef})`}
 *   </MatchArm>
 * </MatchExpression>
 * ```
 */
export function MatchExpression(props: MatchExpressionProps): Children {
  const armsContent = memo(() => {
    const items = filterNonWhitespaceChildren(
      childrenArray(() => props.children, { preserveFragments: true }),
    );
    const armCount = items.filter((item) =>
      isComponentCreator(item, MatchArm),
    ).length;
    const hasExplicitBreak = items.some(isHardBreakNode);

    if (armCount > 1 && !hasExplicitBreak) {
      return (
        <For each={items} hardline skipFalsy>
          {(arm) => arm}
        </For>
      );
    }

    return props.children;
  });

  return (
    <>
      match {props.expression} <Block>{armsContent}</Block>
    </>
  );
}

/**
 * Renders a single arm inside a {@link MatchExpression}.
 *
 * Single expressions render inline (`pat => expr,`); empty or multi-statement
 * bodies (or arms with `block={true}`) render in a {@link BlockScope}
 * (`pat => { ... },`).
 *
 * @example
 * ```tsx
 * <MatchArm pattern="Some(n)" guard="n > 0">
 *   n * 2
 * </MatchArm>
 * ```
 */
export function MatchArm(props: MatchArmProps): Children {
  const useBlock = memo(() => {
    if (props.block !== undefined) {
      return props.block;
    }

    const items = childrenArray(() => props.children, {
      preserveFragments: true,
    });
    return shouldUseBlockBody(items);
  });

  return (
    <>
      {props.pattern}
      <Show when={props.guard !== undefined}>
        {" if "}
        {props.guard}
      </Show>
      {" => "}
      <Show when={useBlock()}>
        <BlockScope>{props.children}</BlockScope>,
      </Show>
      <Show when={!useBlock()}>{props.children},</Show>
    </>
  );
}
