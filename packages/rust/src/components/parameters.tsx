import {
  computed,
  Declaration as CoreDeclaration,
  createSymbolSlot,
  For,
  Indent,
  Name,
  onCleanup,
  Show,
  type Children,
} from "@alloy-js/core";

import type { ParameterDescriptor } from "../parameter-descriptor.js";
import { createParameterSymbol } from "../symbols/factories.js";

/**
 * Typed parameter descriptor required by {@link Parameters} and
 * {@link FunctionDeclaration}. Rust function and method parameters always
 * require an explicit type annotation (unlike closure parameters, which may
 * omit `type` via {@link ParameterDescriptor}).
 */
export interface FunctionParameterDescriptor extends ParameterDescriptor {
  /**
   * The required parameter type expression (e.g., `"&str"`, `"usize"`, or a
   * refkey).
   */
  readonly type: Children;
}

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
   * Typed function or method parameter descriptors to declare and render.
   */
  parameters?: readonly FunctionParameterDescriptor[];

  /**
   * Whether to wrap the list in parentheses `(...)`. Defaults to `true`.
   */
  wrap?: boolean;
}

/**
 * Declares and renders a single Rust function or method parameter inside a
 * {@link RustFunctionScope}, wiring a symbol slot for its `type` so
 * `memberRefkey()` resolves field and method accesses on the parameter.
 *
 * @example
 * ```tsx
 * <Parameter name="user" type={<ReferenceType type={userRef} />} refkey={userParamRef} />
 * ```
 */
export function Parameter(props: ParameterProps): Children {
  const TypeSlot = createSymbolSlot();
  const parameterSymbol = createParameterSymbol(props.name, {
    refkeys: props.refkey,
    type: TypeSlot.firstSymbol,
  });
  onCleanup(() => parameterSymbol.delete());

  return (
    <CoreDeclaration symbol={parameterSymbol}>
      {props.mutable && "mut "}
      <Show when={props.pattern !== undefined}>{props.pattern}</Show>
      <Show when={props.pattern === undefined}>
        <Name />
      </Show>
      <Show when={props.type !== undefined}>
        {": "}
        <TypeSlot>{props.type}</TypeSlot>
      </Show>
    </CoreDeclaration>
  );
}

interface ParameterListItemsProps {
  receiver?: Children;
  parameters: readonly FunctionParameterDescriptor[];
}

function ParameterListItems(props: ParameterListItemsProps): Children {
  const hasReceiver = computed(() => props.receiver !== undefined);
  const hasParams = computed(() => props.parameters.length > 0);

  return (
    <>
      <Show when={hasReceiver.value}>
        {props.receiver}
        <Show when={hasParams.value}>
          ,
          <br />
        </Show>
        <Show when={!hasParams.value}>
          <ifBreak>,</ifBreak>
        </Show>
      </Show>
      <Show when={hasParams.value}>
        <For each={props.parameters} comma line ender={<ifBreak>,</ifBreak>}>
          {(parameter) => (
            <Parameter
              name={parameter.name}
              type={parameter.type}
              refkey={parameter.refkey}
              doc={parameter.doc}
              mutable={parameter.mutable}
              pattern={parameter.pattern}
            />
          )}
        </For>
      </Show>
    </>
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
 *     { name: "name", type: "&str" },
 *     { name: "count", type: "usize", mutable: true },
 *   ]}
 * />
 * ```
 */
export function Parameters(props: ParametersProps): Children {
  const shouldWrap = computed(() => props.wrap ?? true);
  const parameters = computed(() => props.parameters ?? []);
  const hasContent = computed(
    () => props.receiver !== undefined || parameters.value.length > 0,
  );

  return (
    <>
      <Show when={shouldWrap.value}>
        <group>
          (
          <Show when={hasContent.value}>
            <Indent softline trailingBreak>
              <ParameterListItems
                receiver={props.receiver}
                parameters={parameters.value}
              />
            </Indent>
          </Show>
          )
        </group>
      </Show>
      <Show when={!shouldWrap.value}>
        <ParameterListItems
          receiver={props.receiver}
          parameters={parameters.value}
        />
      </Show>
    </>
  );
}
