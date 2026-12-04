import {
  createSymbolSlot,
  Declaration as CoreDeclaration,
  For,
  Indent,
  onCleanup,
  Show,
  type Children,
} from "@alloy-js/core";

import type { ParameterDescriptor } from "../parameter-descriptor.js";
import { createParameterSymbol } from "../symbols/factories.js";
import { Name, RustActiveDeclarationContext } from "./name.jsx";

/**
 * Shorthand union accepted by {@link Parameters} and {@link FunctionDeclaration}:
 * either a {@link ParameterDescriptor} or a bare parameter name string.
 */
export type ParameterInput = ParameterDescriptor | string;

/**
 * Props for {@link Parameter}.
 */
export interface ParameterProps extends ParameterDescriptor {}

/**
 * Props for {@link Parameters}.
 */
export interface ParametersProps {
  /**
   * Optional method receiver (e.g., `"&self"`, `"&mut self"`, `"self"`) placed
   * first inside the parameter list group.
   */
  receiver?: Children;

  /**
   * Function or method parameters to declare and render.
   */
  parameters?: readonly ParameterInput[];

  /**
   * Whether to wrap the list in parentheses `(...)`. Defaults to `true`.
   */
  wrap?: boolean;
}

function normalizeParameters(
  parameters: readonly ParameterInput[],
): ParameterDescriptor[] {
  return parameters.map((param) =>
    typeof param === "string" ? { name: param } : param,
  );
}

/**
 * Declares and renders a single Rust function or method parameter inside a
 * {@link RustFunctionScope}.
 *
 * @example
 * ```tsx
 * <Parameter name="input" type="String" refType="&" refkey={inputRef} />
 * ```
 */
export function Parameter(props: ParameterProps): Children {
  const TypeSlot = createSymbolSlot();
  const parameterSymbol = createParameterSymbol(props.name, {
    refkeys: props.refkey,
    ...(props.type !== undefined ? { type: TypeSlot.firstSymbol } : {}),
  });
  onCleanup(() => parameterSymbol.delete());

  const refPrefix =
    props.refType === "&mut" ? "&mut " : props.refType === "&" ? "&" : "";

  return (
    <CoreDeclaration symbol={parameterSymbol}>
      <RustActiveDeclarationContext.Provider value={parameterSymbol}>
        {props.mutable && "mut "}
        <Name />
        <Show when={props.type !== undefined}>
          {": "}
          {refPrefix}
          <TypeSlot>{props.type}</TypeSlot>
        </Show>
      </RustActiveDeclarationContext.Provider>
    </CoreDeclaration>
  );
}

/**
 * Renders a Rust parameter list (with optional method `receiver`), creating
 * parameter symbols in the enclosing {@link RustFunctionScope} and wrapping
 * onto indented lines with a trailing comma when `printWidth` is narrow.
 *
 * @example
 * ```tsx
 * <Parameters
 *   receiver="&self"
 *   parameters={[
 *     { name: "name", type: "str", refType: "&" },
 *     { name: "count", type: "usize", mutable: true },
 *   ]}
 * />
 * ```
 */
export function Parameters(props: ParametersProps): Children {
  const shouldWrap = props.wrap ?? true;
  const normalized = props.parameters
    ? normalizeParameters(props.parameters)
    : [];
  const hasReceiver = props.receiver !== undefined;
  const hasParams = normalized.length > 0;
  const hasContent = hasReceiver || hasParams;

  const listContent: Children = (
    <>
      <Show when={hasReceiver}>
        {props.receiver}
        <Show when={hasParams}>
          ,
          <br />
        </Show>
        <Show when={!hasParams}>
          <ifBreak>,</ifBreak>
        </Show>
      </Show>
      <Show when={hasParams}>
        <For each={normalized} comma line ender={<ifBreak>,</ifBreak>}>
          {(parameter) => <Parameter {...parameter} />}
        </For>
      </Show>
    </>
  );

  if (!shouldWrap) {
    return listContent;
  }

  return (
    <group>
      (
      <Show when={hasContent}>
        <Indent softline trailingBreak>
          {listContent}
        </Indent>
      </Show>
      )
    </group>
  );
}
