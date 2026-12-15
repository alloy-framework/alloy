import {
  computed,
  effect,
  For,
  Indent,
  memo,
  onCleanup,
  Show,
  untrack,
  useContext,
  type Children,
} from "@alloy-js/core";

import { useRustFormatOptions } from "../context/format-options.js";
import { BlockLikeArgContext } from "./block-like-marker.js";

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
  const formatOptions = useRustFormatOptions();
  const delimiter = computed(() => props.delimiter ?? "paren");
  const delimiters = computed(() => MACRO_DELIMITERS[delimiter.value]);
  const hasArgsProp = computed(() => props.args !== undefined);
  const args = computed(() => props.args ?? []);
  const hasArgs = computed(() => args.value.length > 0);
  const trailingEnder = computed(() =>
    props.trailingComma ? <ifBreak>,</ifBreak> : undefined,
  );
  const maxWidth = computed(() => {
    if (args.value.length <= 1) {
      return undefined;
    }
    if (delimiter.value === "paren") {
      return formatOptions.fnCallWidth;
    }
    if (delimiter.value === "bracket") {
      return formatOptions.arrayWidth;
    }
    return undefined;
  });

  const reportBlockLike = useContext(BlockLikeArgContext);
  if (reportBlockLike !== undefined) {
    let cleanupReport: (() => void) | undefined;
    effect(() => {
      const shouldReport = delimiter.value === "brace";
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
    <>
      {props.name}!{delimiter.value === "brace" && " "}
      {delimiters.value[0]}
      <Show when={hasArgs.value}>
        {memo(() => {
          const cap = maxWidth.value;
          return untrack(() => (
            <group maxWidth={cap}>
              <Indent softline trailingBreak>
                <For each={args.value} comma line ender={trailingEnder.value}>
                  {(arg) => arg}
                </For>
              </Indent>
            </group>
          ));
        })}
      </Show>
      <Show when={!hasArgsProp.value && props.children !== undefined}>
        <group>{props.children}</group>
      </Show>
      {delimiters.value[1]}
    </>
  );
}
