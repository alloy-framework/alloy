import {
  For,
  Indent,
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
 * Props for {@link Attribute}.
 */
export interface AttributeProps {
  /**
   * Attribute path or refkey (e.g., `"test"`, `"cfg"`, or a macro refkey).
   */
  name: AttributeTarget;

  /**
   * Optional parenthesized attribute arguments (`#[name(args)]`). When an
   * array is supplied, arguments are formatted as a wrappable comma-separated
   * list.
   */
  args?: Children | readonly Children[];

  /**
   * Optional key-value attribute value (`#[name = value]`), ignored if `args`
   * is provided.
   */
  value?: Children;
}

/**
 * Props for {@link InnerAttribute}.
 */
export interface InnerAttributeProps extends AttributeProps {}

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
  attributes?: readonly Children[];

  /**
   * When `true`, emits a trailing hard line break after the list whenever at
   * least one attribute is rendered.
   */
  endline?: boolean;
}

interface AttributeBaseProps extends AttributeProps {
  marker: "#[" | "#![";
}

function renderTarget(target: AttributeTarget): Children {
  return typeof target === "string" ? target : <Reference refkey={target} />;
}

function AttributeBase(props: AttributeBaseProps): Children {
  const hasArrayArgs = Array.isArray(props.args);
  const hasArgs = hasArrayArgs
    ? (props.args as readonly Children[]).length > 0
    : props.args !== undefined;

  return (
    <group>
      {props.marker}
      {renderTarget(props.name)}
      <Show when={hasArgs}>
        (
        <Show when={hasArrayArgs}>
          <Indent softline trailingBreak>
            <For each={props.args as readonly Children[]} comma line>
              {(arg) => arg}
            </For>
          </Indent>
        </Show>
        <Show when={!hasArrayArgs}>{props.args as Children}</Show>)
      </Show>
      <Show when={!hasArgs && props.value !== undefined}>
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
 * names and refkeys, wrapping long trait lists across lines when needed.
 *
 * @example
 * ```tsx
 * <DeriveAttribute traits={["Debug", "Clone", "PartialEq"]} />
 * ```
 */
export function DeriveAttribute(props: DeriveAttributeProps): Children {
  if (props.traits.length === 0) {
    return <></>;
  }

  return (
    <group>
      #[derive(
      <Indent softline trailingBreak>
        <For each={props.traits} comma line>
          {(trait) => renderTarget(trait)}
        </For>
      </Indent>
      )]
    </group>
  );
}

/**
 * Renders a list of Rust attributes separated by hard line breaks.
 *
 * @example
 * ```tsx
 * <AttributeList
 *   attributes={[<Attribute name="cfg" args="test" />, <Attribute name="inline" />]}
 *   endline
 * />
 * ```
 */
export function AttributeList(props: AttributeListProps): Children {
  if (!props.attributes || props.attributes.length === 0) {
    return <></>;
  }

  return (
    <>
      <For each={props.attributes} hardline>
        {(attr) => attr}
      </For>
      <Show when={Boolean(props.endline)}>
        <hbr />
      </Show>
    </>
  );
}
