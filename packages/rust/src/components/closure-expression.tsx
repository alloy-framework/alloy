import {
  Block,
  childrenArray,
  For,
  Indent,
  isComponentCreator,
  memo,
  Scope,
  Show,
  type Children,
} from "@alloy-js/core";

import type { ParameterDescriptor } from "../parameter-descriptor.js";
import { createFunctionScope } from "../scopes/factories.js";
import { BlockExpression } from "./block-expression.jsx";
import {
  filterNonWhitespaceChildren,
  shouldUseBlockBody,
} from "./expression-utils.js";
import { Parameter, type ParameterInput } from "./parameters.jsx";

/**
 * Props for {@link ClosureExpression}.
 */
export interface ClosureExpressionProps {
  /**
   * Closure parameters, declared as symbols inside the closure's
   * {@link RustFunctionScope} so they can be referenced via `refkey`.
   */
  parameters?: readonly ParameterInput[];

  /**
   * When `true`, renders a `move` closure (`move |...| ...`).
   */
  move?: boolean;

  /**
   * When `true`, renders an `async` closure (`async |...| ...` or
   * `async move |...| ...`).
   */
  async?: boolean;

  /**
   * Optional explicit return type (`-> ReturnType`). Per Rust grammar,
   * specifying a return type always renders the closure body as a block.
   */
  returnType?: Children;

  /**
   * Explicitly force block body syntax (`|...| { ... }`) when `true` or inline
   * expression syntax (`|...| expr`) when `false`. Ignored when `returnType`
   * is provided, as Rust requires a block body with an explicit return type.
   */
  block?: boolean;

  /**
   * Closure body expression or statements.
   */
  children?: Children;
}

function normalizeClosureParameters(
  parameters: readonly ParameterInput[] | undefined,
): ParameterDescriptor[] {
  if (!parameters) {
    return [];
  }

  return parameters.map((param) =>
    typeof param === "string" ? { name: param } : param,
  );
}

/**
 * Renders a Rust closure expression (`[async] [move] |params| [-> Ret] body`)
 * with its own {@link RustFunctionScope} so closure parameters and local `let`
 * bindings are symbol-backed and lexically scoped.
 *
 * @example
 * ```tsx
 * <ClosureExpression
 *   move
 *   parameters={[{ name: "x", type: "i32", refkey: xRef }]}
 *   returnType="i32"
 * >
 *   {code`${xRef} * 2`}
 * </ClosureExpression>
 * ```
 */
export function ClosureExpression(props: ClosureExpressionProps): Children {
  const fnScope = createFunctionScope("closure");
  const normalizedParams = normalizeClosureParameters(props.parameters);

  const useBlock = memo(() => {
    const items = childrenArray(() => props.children, {
      preserveFragments: true,
    });
    const meaningful = filterNonWhitespaceChildren(items);

    if (
      meaningful.length === 1 &&
      isComponentCreator(meaningful[0], BlockExpression)
    ) {
      return false;
    }

    if (props.returnType !== undefined) {
      return true;
    }

    if (props.block !== undefined) {
      return props.block;
    }

    return shouldUseBlockBody(items);
  });

  return (
    <Scope value={fnScope}>
      {props.async && "async "}
      {props.move && "move "}
      <group>
        |
        <Show when={normalizedParams.length > 0}>
          <Indent softline trailingBreak>
            <For
              each={normalizedParams}
              comma
              line
              ender={<ifBreak>,</ifBreak>}
            >
              {(parameter) => <Parameter {...parameter} />}
            </For>
          </Indent>
        </Show>
        |
      </group>
      <Show when={props.returnType !== undefined}>
        {" -> "}
        {props.returnType}
      </Show>{" "}
      <Show when={useBlock()}>
        <Block>{props.children}</Block>
      </Show>
      <Show when={!useBlock()}>{props.children}</Show>
    </Scope>
  );
}
