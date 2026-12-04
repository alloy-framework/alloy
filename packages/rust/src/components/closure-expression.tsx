import {
  Block,
  childrenArray,
  computed,
  For,
  Indent,
  Match,
  onCleanup,
  Scope,
  Show,
  Switch,
  type Children,
} from "@alloy-js/core";

import type { ParameterDescriptor } from "../parameter-descriptor.js";
import { createFunctionScope } from "../scopes/factories.js";
import { analyzeBodyChildren } from "./expression-utils.js";
import { Parameter, type ParameterInput } from "./parameters.jsx";

/**
 * Non-symbol destructuring parameter descriptor for {@link ClosureExpression}
 * (e.g., `{ pattern: "(k, v)" }` -> `|(k, v)| ...`).
 */
export interface ClosurePatternParameter {
  /**
   * Destructuring pattern for the closure parameter.
   */
  readonly pattern: Children;

  /**
   * Optional explicit parameter type annotation (`(k, v): (String, i32)`).
   */
  readonly type?: Children;

  /**
   * When `true`, prefixes the pattern with `mut `.
   */
  readonly mutable?: boolean;
}

/**
 * Parameter entry accepted by {@link ClosureExpression}: a bare parameter name
 * string, a full {@link ParameterDescriptor} (including optional `pattern`,
 * `type`, and `refkey`), or a {@link ClosurePatternParameter}.
 */
export type ClosureParameterInput = ParameterInput | ClosurePatternParameter;

/**
 * Props for {@link ClosureExpression}.
 */
export interface ClosureExpressionProps {
  /**
   * Closure parameters, declared as symbols inside the closure's
   * {@link RustFunctionScope} when named so they can be referenced via
   * `refkey`, or rendered as destructuring patterns (`|(k, v)|`).
   */
  parameters?: readonly ClosureParameterInput[];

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

type NormalizedClosureParam =
  | { kind: "descriptor"; descriptor: ParameterDescriptor }
  | { kind: "pattern"; descriptor: ClosurePatternParameter };

function normalizeClosureParameters(
  parameters: readonly ClosureParameterInput[] | undefined,
): NormalizedClosureParam[] {
  if (!parameters) {
    return [];
  }

  return parameters.map((param) => {
    if (typeof param === "string") {
      return { kind: "descriptor", descriptor: { name: param } };
    }
    if ("name" in param) {
      return { kind: "descriptor", descriptor: param };
    }
    return { kind: "pattern", descriptor: param };
  });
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
  onCleanup(() => {
    fnScope.parent = undefined;
  });

  const normalizedParams = computed(() =>
    normalizeClosureParameters(props.parameters),
  );
  const analysis = computed(() =>
    analyzeBodyChildren(childrenArray(() => props.children)),
  );
  const useBlock = computed(() => {
    if (analysis.value.isExplicitBlock) {
      return false;
    }

    if (props.returnType !== undefined) {
      return true;
    }

    if (props.block !== undefined) {
      return props.block;
    }

    return analysis.value.needsBlock;
  });

  return (
    <Scope value={fnScope}>
      {props.async && "async "}
      {props.move && "move "}
      <group>
        |
        <Show when={normalizedParams.value.length > 0}>
          <Indent softline trailingBreak>
            <For
              each={normalizedParams.value}
              comma
              line
              ender={<ifBreak>,</ifBreak>}
            >
              {(entry) =>
                entry.kind === "descriptor" ? (
                  <Parameter
                    name={entry.descriptor.name}
                    type={entry.descriptor.type}
                    refkey={entry.descriptor.refkey}
                    doc={entry.descriptor.doc}
                    mutable={entry.descriptor.mutable}
                    pattern={entry.descriptor.pattern}
                  />
                ) : (
                  <>
                    {entry.descriptor.mutable && "mut "}
                    {entry.descriptor.pattern}
                    <Show when={entry.descriptor.type !== undefined}>
                      {": "}
                      {entry.descriptor.type}
                    </Show>
                  </>
                )
              }
            </For>
          </Indent>
        </Show>
        |
      </group>
      <Show when={props.returnType !== undefined}>
        {" -> "}
        {props.returnType}
      </Show>
      <Switch>
        <Match when={useBlock.value}>
          {" "}
          <Block>{props.children}</Block>
        </Match>
        <Match when={!analysis.value.isEmpty}> {props.children}</Match>
      </Switch>
    </Scope>
  );
}
