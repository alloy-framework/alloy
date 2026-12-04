import { For, Indent, Show, type Children } from "@alloy-js/core";

/**
 * Props for {@link MacroCall}.
 */
export interface MacroCallProps {
  /**
   * Macro name or path (e.g., `"println"`, `"vec"`, `"serde_json::json"`).
   */
  name: Children;

  /**
   * Comma-separated macro arguments formatted with `<group>` wrapping.
   */
  args?: readonly Children[];

  /**
   * Raw macro token-tree body rendered inside the delimiters when `args` is
   * omitted.
   */
  children?: Children;

  /**
   * Delimiter style for the macro invocation:
   * - `"paren"` (default): `name!(...)`
   * - `"bracket"`: `name![...]`
   * - `"brace"`: `name!{...}`
   */
  bracket?: "paren" | "bracket" | "brace";
}

const MACRO_BRACKETS: Record<
  NonNullable<MacroCallProps["bracket"]>,
  readonly [string, string]
> = {
  paren: ["(", ")"],
  bracket: ["[", "]"],
  brace: ["{", "}"],
};

/**
 * Renders a Rust macro invocation (`name!(args)`, `name![args]`, or
 * `name!{args}`) with rustfmt-style `<group>` wrapping.
 *
 * @example
 * ```tsx
 * <MacroCall name="vec" bracket="bracket" args={["1", "2", "3"]} />
 * ```
 */
export function MacroCall(props: MacroCallProps): Children {
  const [openBracket, closeBracket] = MACRO_BRACKETS[props.bracket ?? "paren"];
  const hasArgs = Boolean(props.args && props.args.length > 0);

  return (
    <group>
      {props.name}!{openBracket}
      <Show when={hasArgs}>
        <Indent softline trailingBreak>
          <For each={props.args!} comma line ender={<ifBreak>,</ifBreak>}>
            {(arg) => arg}
          </For>
        </Indent>
      </Show>
      <Show when={!hasArgs && props.children !== undefined}>
        {props.children}
      </Show>
      {closeBracket}
    </group>
  );
}
