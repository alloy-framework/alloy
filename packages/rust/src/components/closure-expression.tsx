import {
  Block,
  childrenArray,
  computed,
  effect,
  For,
  Indent,
  Match,
  onCleanup,
  Scope,
  Show,
  Switch,
  useContext,
  type Children,
} from "@alloy-js/core";

import type { ParameterDescriptor } from "../parameter-descriptor.js";
import { createFunctionScope } from "../scopes/factories.js";
import { BlockLikeArgContext } from "./block-like-marker.js";
import { analyzeBodyChildren } from "./expression-utils.js";
import { Parameter } from "./parameters.jsx";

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
   * Disallowed on destructuring patterns; place `mut` on individual bindings
   * inside `pattern` instead (e.g., `"(mut a, mut b)"`).
   */
  readonly mutable?: never;
}

/**
 * Parameter entry accepted by {@link ClosureExpression}: a bare parameter name
 * string, a full {@link ParameterDescriptor} (including optional `pattern`,
 * `type`, and `refkey`), or a {@link ClosurePatternParameter}.
 */
export type ClosureParameterInput =
  | ParameterDescriptor
  | string
  | ClosurePatternParameter;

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

function assertValidClosureParameters(
  parameters: readonly ClosureParameterInput[] | undefined,
): void {
  if (!parameters) {
    return;
  }

  for (const param of parameters) {
    if (
      typeof param !== "string" &&
      !("name" in param) &&
      (param as { mutable?: boolean }).mutable
    ) {
      throw new Error(
        "ClosureExpression pattern parameters cannot specify `mutable`; place `mut` on individual bindings inside `pattern` instead.",
      );
    }
  }
}

function normalizeClosureParameters(
  parameters: readonly ClosureParameterInput[] | undefined,
): NormalizedClosureParam[] {
  assertValidClosureParameters(parameters);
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
  assertValidClosureParameters(props.parameters);
  effect(() => {
    assertValidClosureParameters(props.parameters);
  });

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
    if (props.returnType !== undefined) {
      return !analysis.value.isPlainBlock;
    }

    if (analysis.value.isExplicitBlock) {
      return false;
    }

    if (props.block !== undefined) {
      return props.block;
    }

    return analysis.value.needsBlock;
  });

  const reportBlockLike = useContext(BlockLikeArgContext);
  if (reportBlockLike !== undefined) {
    let cleanupReport: (() => void) | undefined;
    effect(() => {
      const shouldReport = useBlock.value || analysis.value.isExplicitBlock;
      if (shouldReport && cleanupReport === undefined) {
        cleanupReport = reportBlockLike();
      } else if (!shouldReport && cleanupReport !== undefined) {
        cleanupReport();
        cleanupReport = undefined;
      }
    });
    onCleanup(() => {
      cleanupReport?.();
      cleanupReport = undefined;
    });
  }

  return (
    <BlockLikeArgContext.Provider value={undefined}>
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
    </BlockLikeArgContext.Provider>
  );
}
