import { For, Indent, Show, type Children } from "@alloy-js/core";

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
 * wrapping turbofish type arguments and call arguments onto indented lines
 * with trailing commas when `printWidth` is narrow.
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
  const hasTypeArgs = Boolean(props.typeArgs && props.typeArgs.length > 0);
  const hasArgs = Boolean(props.args && props.args.length > 0);

  return (
    <group>
      {props.target}
      <Show when={hasTypeArgs}>
        <group>
          ::{"<"}
          <Indent softline trailingBreak>
            <For each={props.typeArgs!} comma line ender={<ifBreak>,</ifBreak>}>
              {(typeArg) => typeArg}
            </For>
          </Indent>
          {">"}
        </group>
      </Show>
      <group>
        (
        <Show when={hasArgs}>
          <Indent softline trailingBreak>
            <For each={props.args!} comma line ender={<ifBreak>,</ifBreak>}>
              {(arg) => arg}
            </For>
          </Indent>
        </Show>
        )
      </group>
    </group>
  );
}
