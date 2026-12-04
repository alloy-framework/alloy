import {
  Block,
  childrenArray,
  For,
  isComponentCreator,
  memo,
  Show,
  type Children,
  type Refkey,
  type RefkeyableObject,
} from "@alloy-js/core";

import {
  filterNonWhitespaceChildren,
  isHardBreakNode,
} from "./expression-utils.js";

/**
 * Props for {@link StructExpression}.
 */
export interface StructExpressionProps {
  /**
   * Struct type path, refkey, or refkeyable object (e.g., `"User"`, `userRef`,
   * `"Self"`).
   */
  type: Children | Refkey | RefkeyableObject;

  /**
   * Optional functional update (struct spread) base expression (`..base`).
   */
  spread?: Children;

  /**
   * Field initializers (typically {@link FieldInit} components, either directly
   * as siblings or wrapped in `<List>`).
   */
  children?: Children;
}

/**
 * Props for {@link FieldInit}.
 */
export interface FieldInitProps {
  /**
   * Struct field name (or expression).
   */
  name: Children;

  /**
   * Field initializer value. When omitted, emits Rust field-init shorthand
   * (`name,`).
   */
  children?: Children;
}

/**
 * Renders a Rust struct literal expression (`Type { field: value, ..base }`)
 * using {@link Block} formatting.
 *
 * @example
 * ```tsx
 * <StructExpression type={userRef} spread="Default::default()">
 *   <FieldInit name="name">"Alice".into()</FieldInit>
 *   <FieldInit name="age" />
 * </StructExpression>
 * ```
 */
export function StructExpression(props: StructExpressionProps): Children {
  const fieldsContent = memo(() => {
    const items = filterNonWhitespaceChildren(
      childrenArray(() => props.children, { preserveFragments: true }),
    );
    if (items.length === 0) {
      return undefined;
    }

    const fieldInitCount = items.filter((item) =>
      isComponentCreator(item, FieldInit),
    ).length;
    const hasExplicitBreak = items.some(isHardBreakNode);

    if (fieldInitCount > 1 && !hasExplicitBreak) {
      return (
        <For each={items} hardline skipFalsy>
          {(field) => field}
        </For>
      );
    }

    return props.children;
  });

  const blockContent = memo(() => {
    const fields = fieldsContent();
    const hasFields = fields !== undefined;
    const hasSpread = props.spread !== undefined;

    if (!hasFields && !hasSpread) {
      return undefined;
    }

    return (
      <>
        <Show when={hasFields}>{fields}</Show>
        <Show when={hasFields && hasSpread}>
          <hbr />
        </Show>
        <Show when={hasSpread}>..{props.spread}</Show>
      </>
    );
  });

  return (
    <>
      {props.type} <Block>{blockContent}</Block>
    </>
  );
}

/**
 * Renders a field initializer inside a {@link StructExpression}.
 *
 * Emits `name: value,` when `children` is provided, or Rust field-init
 * shorthand `name,` when `children` is omitted.
 *
 * @example
 * ```tsx
 * <FieldInit name="id">42</FieldInit>
 * <FieldInit name="active" />
 * ```
 */
export function FieldInit(props: FieldInitProps): Children {
  return (
    <>
      {props.name}
      <Show when={props.children !== undefined}>
        {": "}
        {props.children}
      </Show>
      ,
    </>
  );
}
