import { computed, For, Indent, Show, type Children } from "@alloy-js/core";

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
 * lines with trailing commas when `printWidth` is narrow, while keeping
 * single-argument calls (such as closures or struct literals) unindented to
 * match `rustfmt`.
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
  const typeArgs = computed(() => props.typeArgs ?? []);
  const args = computed(() => props.args ?? []);

  return (
    <>
      {props.target}
      <Show when={typeArgs.value.length > 0}>
        <group>
          ::{"<"}
          <Indent softline trailingBreak>
            <For each={typeArgs.value} comma line ender={<ifBreak>,</ifBreak>}>
              {(typeArg) => typeArg}
            </For>
          </Indent>
          {">"}
        </group>
      </Show>
      <group>
        (<Show when={args.value.length === 1}>{args.value[0]}</Show>
        <Show when={args.value.length > 1}>
          <Indent softline trailingBreak>
            <For each={args.value} comma line ender={<ifBreak>,</ifBreak>}>
              {(arg) => arg}
            </For>
          </Indent>
        </Show>
        )
      </group>
    </>
  );
}
