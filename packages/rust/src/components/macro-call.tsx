import { computed, For, Indent, Show, type Children } from "@alloy-js/core";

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
   * - `"brace"`: `name! {...}` (with a space before `{`, matching `rustfmt`)
   */
  delimiter?: "paren" | "bracket" | "brace";

  /**
   * When `true`, emits a trailing comma when multi-line wrapping breaks the
   * argument list (useful for variadic macros like `vec!` or `println!`).
   * Defaults to `false` because fixed-arity `macro_rules!` invocations reject
   * trailing commas.
   */
  trailingComma?: boolean;
}

const MACRO_DELIMITERS: Record<
  NonNullable<MacroCallProps["delimiter"]>,
  readonly [string, string]
> = {
  paren: ["(", ")"],
  bracket: ["[", "]"],
  brace: ["{", "}"],
};

/**
 * Renders a Rust macro invocation (`name!(args)`, `name![args]`, or
 * `name! {args}`) with rustfmt-style `<group>` wrapping.
 *
 * @example
 * ```tsx
 * <MacroCall name="vec" delimiter="bracket" args={["1", "2", "3"]} trailingComma />
 * ```
 */
export function MacroCall(props: MacroCallProps): Children {
  const delimiter = computed(() => props.delimiter ?? "paren");
  const delimiters = computed(() => MACRO_DELIMITERS[delimiter.value]);
  const hasArgsProp = computed(() => props.args !== undefined);
  const args = computed(() => props.args ?? []);
  const hasArgs = computed(() => args.value.length > 0);
  const trailingEnder = computed(() =>
    props.trailingComma ? <ifBreak>,</ifBreak> : undefined,
  );

  return (
    <group>
      {props.name}!{delimiter.value === "brace" && " "}
      {delimiters.value[0]}
      <Show when={hasArgs.value}>
        <Indent softline trailingBreak>
          <For each={args.value} comma line ender={trailingEnder.value}>
            {(arg) => arg}
          </For>
        </Indent>
      </Show>
      <Show when={!hasArgsProp.value && props.children !== undefined}>
        {props.children}
      </Show>
      {delimiters.value[1]}
    </group>
  );
}
