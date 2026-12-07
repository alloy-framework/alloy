import {
  computed,
  For,
  Indent,
  isComponentCreator,
  isRefkey,
  REFKEYABLE,
  Show,
  type Children,
  type Refkey,
  type RefkeyableObject,
} from "@alloy-js/core";

import { Reference } from "./reference.jsx";

/**
 * Name or trait reference accepted by Rust attribute components.
 */
export type AttributeTarget = string | Refkey | RefkeyableObject;

/**
 * Input accepted by {@link AttributeProps.args}: either a single plain string
 * argument (e.g., `"test"`), or an explicit array of argument expressions
 * (e.g., `["dead_code", "unused_variables"]` or `[code\`feature = "${f}"\`]`).
 */
export type AttributeArgsInput = string | readonly Children[];

/**
 * Props for {@link Attribute}.
 */
export interface AttributeProps {
  /**
   * Attribute path or refkey (e.g., `"test"`, `"cfg"`, or a macro refkey).
   */
  name: AttributeTarget;

  /**
   * Optional parenthesized attribute arguments (`#[name(args)]`). Pass a
   * plain string for a single literal argument, or an array of argument
   * expressions (including `code\`...\`` templates) formatted as a wrappable
   * comma-separated list with a trailing comma when multiline.
   */
  args?: AttributeArgsInput;

  /**
   * Optional key-value attribute value (`#[name = value]`), ignored if `args`
   * is provided.
   */
  value?: Children;
}

/**
 * Shorthand input accepted by `attributes` props on Rust declarations:
 * - plain identifier string (e.g., `"test"` -> `#[test]`) or raw `#[...]` string
 * - {@link AttributeProps} descriptor (`{ name: "cfg", args: "test" }`)
 * - arbitrary rendered `Children` (e.g., `<Attribute name="repr" args="C" />`)
 */
export type AttributeInput = string | AttributeProps | Children;

/**
 * Props for {@link InnerAttribute}.
 */
export interface InnerAttributeProps extends AttributeProps {}

/**
 * Shorthand input accepted by `innerAttributes` props (e.g., on
 * {@link InlineModule}): plain identifier string (`"allow"` -> `#![allow]`),
 * raw `#![...]` string, {@link InnerAttributeProps} descriptor, or arbitrary
 * `Children`.
 */
export type InnerAttributeInput = string | InnerAttributeProps | Children;

/**
 * Props for {@link DeriveAttribute}.
 */
export interface DeriveAttributeProps {
  /**
   * List of trait names or refkeys to derive (`#[derive(Debug, Clone)]`).
   */
  traits: readonly AttributeTarget[];
}

/**
 * Props for {@link AttributeList}.
 */
export interface AttributeListProps {
  /**
   * Outer attributes to render, one per line.
   */
  attributes?: readonly AttributeInput[];

  /**
   * When `true`, emits a trailing hard line break after the list whenever at
   * least one attribute is rendered.
   */
  endline?: boolean;
}

interface AttributeBaseProps extends AttributeProps {
  marker: "#[" | "#![";
}

function isAttributePropsObject(value: unknown): value is AttributeProps {
  if (
    typeof value !== "object" ||
    value === null ||
    Array.isArray(value) ||
    isRefkey(value) ||
    REFKEYABLE in value ||
    isComponentCreator(value)
  ) {
    return false;
  }

  return "name" in value;
}

/**
 * Render a single {@link AttributeInput} as an outer attribute.
 *
 * @internal
 */
export function renderAttributeInput(input: AttributeInput): Children {
  if (typeof input === "string") {
    if (input.startsWith("#[") || input.startsWith("#![")) {
      return input;
    }
    return <Attribute name={input} />;
  }

  if (isAttributePropsObject(input)) {
    return (
      <Attribute name={input.name} args={input.args} value={input.value} />
    );
  }

  return input;
}

/**
 * Render a single {@link InnerAttributeInput} as an inner attribute (`#![...]`).
 *
 * @internal
 */
export function renderInnerAttributeInput(
  input: InnerAttributeInput,
): Children {
  if (typeof input === "string") {
    if (input.startsWith("#![")) {
      return input;
    }
    return <InnerAttribute name={input} />;
  }

  if (isAttributePropsObject(input)) {
    return (
      <InnerAttribute name={input.name} args={input.args} value={input.value} />
    );
  }

  return input;
}

/**
 * Normalize optional `derives` and `attributes` props into a flat `Children[]`
 * array suitable for passing to `<Declaration attributes={...}>` or
 * `<MemberDeclaration attributes={...}>`.
 *
 * @internal
 */
export function normalizeAttributes(
  attributes?: readonly AttributeInput[],
  derives?: readonly AttributeTarget[],
): Children[] | undefined {
  const result: Children[] = [];

  if (derives && derives.length > 0) {
    result.push(<DeriveAttribute traits={derives} />);
  }

  if (attributes && attributes.length > 0) {
    for (const attr of attributes) {
      if (
        attr !== undefined &&
        attr !== null &&
        attr !== false &&
        attr !== ""
      ) {
        result.push(renderAttributeInput(attr));
      }
    }
  }

  return result.length > 0 ? result : undefined;
}

/**
 * Normalize optional `innerAttributes` into rendered `Children[]`.
 *
 * @internal
 */
export function normalizeInnerAttributes(
  attributes?: readonly InnerAttributeInput[],
): Children[] | undefined {
  if (!attributes || attributes.length === 0) {
    return undefined;
  }

  const result: Children[] = [];
  for (const attr of attributes) {
    if (attr !== undefined && attr !== null && attr !== false && attr !== "") {
      result.push(renderInnerAttributeInput(attr));
    }
  }

  return result.length > 0 ? result : undefined;
}

function renderTarget(target: AttributeTarget): Children {
  return typeof target === "string" ? target : <Reference refkey={target} />;
}

function AttributeBase(props: AttributeBaseProps): Children {
  const hasArrayArgs = computed(() => Array.isArray(props.args));
  const hasArgs = computed(() => props.args !== undefined);
  const arrayArgs = computed(() =>
    hasArrayArgs.value ? (props.args as readonly Children[]) : [],
  );
  const renderedName = computed(() => renderTarget(props.name));

  return (
    <group>
      {props.marker}
      {renderedName.value}
      <Show when={hasArgs.value}>
        (
        <Show when={hasArrayArgs.value && arrayArgs.value.length > 0}>
          <Indent softline trailingBreak>
            <For each={arrayArgs.value} comma line ender={<ifBreak>,</ifBreak>}>
              {(arg) => arg}
            </For>
          </Indent>
        </Show>
        <Show when={!hasArrayArgs.value}>{props.args as Children}</Show>)
      </Show>
      <Show when={!hasArgs.value && props.value !== undefined}>
        {" = "}
        {props.value}
      </Show>
      ]
    </group>
  );
}

/**
 * Renders a Rust outer attribute (`#[...]`).
 *
 * @example
 * ```tsx
 * <Attribute name="cfg" args="test" />
 * <Attribute name="allow" args={["dead_code", "unused_variables"]} />
 * ```
 */
export function Attribute(props: AttributeProps): Children {
  return (
    <AttributeBase
      marker="#["
      name={props.name}
      args={props.args}
      value={props.value}
    />
  );
}

/**
 * Renders a Rust inner attribute (`#![...]`), typically placed at the top of a
 * crate or module.
 *
 * @example
 * ```tsx
 * <InnerAttribute name="allow" args="missing_docs" />
 * ```
 */
export function InnerAttribute(props: InnerAttributeProps): Children {
  return (
    <AttributeBase
      marker="#!["
      name={props.name}
      args={props.args}
      value={props.value}
    />
  );
}

/**
 * Renders a Rust `#[derive(...)]` attribute with support for both string trait
 * names and refkeys, wrapping long trait lists across lines with trailing
 * commas when needed.
 *
 * @example
 * ```tsx
 * <DeriveAttribute traits={["Debug", "Clone", "PartialEq"]} />
 * ```
 */
export function DeriveAttribute(props: DeriveAttributeProps): Children {
  const hasTraits = computed(() => props.traits.length > 0);

  return (
    <Show when={hasTraits.value}>
      <group>
        #[derive(
        <Indent softline trailingBreak>
          <For each={props.traits} comma line ender={<ifBreak>,</ifBreak>}>
            {(trait) => renderTarget(trait)}
          </For>
        </Indent>
        )]
      </group>
    </Show>
  );
}

/**
 * Renders a list of Rust attributes separated by hard line breaks. Accepts
 * shorthand strings, {@link AttributeProps} descriptors, or rendered JSX.
 *
 * @example
 * ```tsx
 * <AttributeList
 *   attributes={["test", { name: "allow", args: "dead_code" }]}
 *   endline
 * />
 * ```
 */
export function AttributeList(props: AttributeListProps): Children {
  const items = computed(() => normalizeAttributes(props.attributes));

  return (
    <Show when={items.value !== undefined}>
      <For each={items.value!} hardline>
        {(attr) => attr}
      </For>
      <Show when={Boolean(props.endline)}>
        <hbr />
      </Show>
    </Show>
  );
}
