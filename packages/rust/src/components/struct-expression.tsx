import {
  Block,
  computed,
  createContentSlot,
  createSymbolSlot,
  emitSymbol,
  isNamekey,
  Show,
  unresolvedRefkey,
  useBinder,
  type Children,
  type Namekey,
  type Refkey,
} from "@alloy-js/core";

import { useRustNamePolicy } from "../name-policy.js";

/**
 * Props for {@link StructExpression}.
 */
export interface StructExpressionProps {
  /**
   * Struct type path or refkey (e.g., `"User"`, `userRef`, `"Self"`).
   * Captured via a symbol slot and emitted so type-inferred
   * {@link LetStatement} bindings inherit the struct type symbol.
   */
  type: Children | Refkey;

  /**
   * Optional functional update (struct spread) base expression (`..base`).
   */
  spread?: Children;

  /**
   * Field initializers (typically {@link FieldInit} components separated with
   * `<List comma hardline enderPunctuation>` or
   * `<For comma hardline enderPunctuation>`).
   */
  children?: Children;
}

/**
 * Shared base props for {@link FieldInit}.
 */
export interface FieldInitBaseProps {
  /**
   * Field initializer value. When omitted, emits Rust field-init shorthand
   * (`name`).
   */
  children?: Children;
}

/**
 * Props for {@link FieldInit} when specifying the field name directly.
 */
export interface FieldInitWithNameProps extends FieldInitBaseProps {
  /**
   * Struct field name (or namekey / expression). Plain strings are formatted
   * using the active Rust `"field"` naming policy.
   */
  name: string | Namekey | Children;

  /**
   * Disallowed when `name` is provided.
   */
  refkey?: never;
}

/**
 * Props for {@link FieldInit} when resolving a declared struct field symbol
 * by refkey.
 */
export interface FieldInitWithRefkeyProps extends FieldInitBaseProps {
  /**
   * Refkey of a declared struct {@link Field} symbol, rendered as its bare
   * field identifier.
   */
  refkey: Refkey;

  /**
   * Disallowed when `refkey` is provided.
   */
  name?: never;
}

/**
 * Props for {@link FieldInit}.
 */
export type FieldInitProps = FieldInitWithNameProps | FieldInitWithRefkeyProps;

/**
 * Renders a Rust struct literal expression (`Type { field: value, ..base }`)
 * using {@link Block} formatting.
 *
 * Captures and emits the struct type symbol from `type` so enclosing
 * {@link LetStatement} bindings infer the struct type for `memberRefkey()`.
 * Separate multiple {@link FieldInit} children with
 * `<List comma hardline enderPunctuation>` or
 * `<For comma hardline enderPunctuation>`.
 *
 * @example
 * ```tsx
 * <StructExpression type={userRef} spread="Default::default()">
 *   <List comma hardline enderPunctuation>
 *     <FieldInit name="name">"Alice".into()</FieldInit>
 *     <FieldInit refkey={ageFieldRef} />
 *   </List>
 * </StructExpression>
 * ```
 */
export function StructExpression(props: StructExpressionProps): Children {
  const TypeSlot = createSymbolSlot();
  const InnerSymbolSlot = createSymbolSlot();
  const FieldsSlot = createContentSlot();
  emitSymbol(TypeSlot.firstSymbol);

  const hasSpread = computed(() => props.spread !== undefined);

  return (
    <>
      <TypeSlot>{props.type}</TypeSlot>{" "}
      <Block>
        <InnerSymbolSlot>
          <FieldsSlot>{props.children}</FieldsSlot>
          <Show when={FieldsSlot.hasContent && hasSpread.value}>
            <hbr />
          </Show>
          <Show when={hasSpread.value}>..{props.spread}</Show>
        </InnerSymbolSlot>
      </Block>
    </>
  );
}

/**
 * Renders a field initializer inside a {@link StructExpression}.
 *
 * Emits `name: value` when `children` is provided, or Rust field-init
 * shorthand `name` when `children` is omitted. Does not emit a trailing comma;
 * separate fields with `<List comma hardline enderPunctuation>` or
 * `<For comma hardline enderPunctuation>`.
 *
 * When `refkey` is provided, resolves the bare field symbol name reactively.
 * When `name` is a plain string, formats it using the active Rust `"field"`
 * naming policy.
 *
 * @example
 * ```tsx
 * <List comma hardline enderPunctuation>
 *   <FieldInit name="id">42</FieldInit>
 *   <FieldInit refkey={activeFieldRef} />
 * </List>
 * ```
 */
export function FieldInit(props: FieldInitProps): Children {
  const hasName = props.name !== undefined;
  const hasRefkey = props.refkey !== undefined;

  if (hasName && hasRefkey) {
    throw new Error("FieldInit cannot specify both `name` and `refkey`.");
  }

  if (!hasName && !hasRefkey) {
    throw new Error("FieldInit requires either a `name` or `refkey` prop.");
  }

  const binder = useBinder();
  const fieldNamePolicy = useRustNamePolicy().for("field");

  const resolvedName = computed((): Children => {
    if (props.refkey !== undefined) {
      const sym = binder?.getSymbolForRefkey(props.refkey).value;
      return sym ? sym.name : unresolvedRefkey(props.refkey);
    }

    const name = props.name;
    if (typeof name === "string") {
      return fieldNamePolicy(name);
    }
    if (isNamekey(name)) {
      return name.options.ignoreNamePolicy
        ? name.name
        : fieldNamePolicy(name.name);
    }

    return name;
  });

  return (
    <>
      {resolvedName.value}
      <Show when={props.children !== undefined}>
        {": "}
        {props.children}
      </Show>
    </>
  );
}
