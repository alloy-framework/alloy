import {
  Block,
  childrenArray,
  computed,
  createContentSlot,
  createSymbolSlot,
  effect,
  emitSymbol,
  For,
  isComponentCreator,
  isNamekey,
  List,
  Show,
  unresolvedRefkey,
  useBinder,
  type Children,
  type Namekey,
  type Refkey,
  type RefkeyableObject,
} from "@alloy-js/core";

import { useRustNamePolicy } from "../name-policy.js";
import { useRustScopeIfPresent } from "../scopes/contexts.js";
import { validateMemberVisibility } from "../symbols/reference.jsx";
import { RustOutputSymbol } from "../symbols/rust-output-symbol.js";
import {
  BlockLikeArgContext,
  useReportBlockLike,
} from "./block-like-marker.jsx";
import { flattenMeaningfulChildren } from "./expression-utils.js";

/**
 * Props for {@link StructExpression}.
 */
export interface StructExpressionProps {
  /**
   * Struct type path, refkey, or refkeyable object (e.g., `"User"`, `userRef`,
   * `"Self"`). Captured via a symbol slot and emitted so type-inferred
   * {@link LetStatement} bindings inherit the struct type symbol.
   */
  type: Children | Refkey | RefkeyableObject;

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

function hasTrailingComma(items: Children[]): boolean {
  const meaningful = flattenMeaningfulChildren(items);
  const last = meaningful.at(-1);
  if (last === undefined) {
    return true;
  }

  if (isComponentCreator(last, List) || isComponentCreator(last, For)) {
    const listProps = last.props as
      | {
          comma?: boolean;
          joiner?: Children;
          enderPunctuation?: boolean;
          ender?: Children;
        }
      | undefined;
    if (!listProps) {
      return false;
    }

    const joinerHasComma =
      Boolean(listProps.comma) ||
      (typeof listProps.joiner === "string" &&
        listProps.joiner.trimEnd().endsWith(","));

    if (listProps.enderPunctuation && joinerHasComma) {
      return true;
    }
    if (listProps.ender === true && joinerHasComma) {
      return true;
    }
    if (
      typeof listProps.ender === "string" &&
      listProps.ender.trimEnd().endsWith(",")
    ) {
      return true;
    }
    return false;
  }

  if (isComponentCreator(last, FieldInit)) {
    return false;
  }

  if (typeof last === "string") {
    return last.trimEnd().endsWith(",");
  }

  return false;
}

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
  useReportBlockLike();

  const TypeSlot = createSymbolSlot();
  const InnerSymbolSlot = createSymbolSlot();
  const FieldsSlot = createContentSlot();
  emitSymbol(TypeSlot.firstSymbol);

  const hasSpread = computed(() => props.spread !== undefined);
  const needsSpreadComma = computed(() => {
    if (!hasSpread.value) {
      return false;
    }
    return !hasTrailingComma(childrenArray(() => props.children));
  });

  return (
    <BlockLikeArgContext.Provider value={undefined}>
      <TypeSlot>{props.type}</TypeSlot>{" "}
      <Block>
        <InnerSymbolSlot>
          <FieldsSlot>{props.children}</FieldsSlot>
          <Show when={FieldsSlot.hasContent && hasSpread.value}>
            {needsSpreadComma.value && ","}
            <hbr />
          </Show>
          <Show when={hasSpread.value}>..{props.spread}</Show>
        </InnerSymbolSlot>
      </Block>
    </BlockLikeArgContext.Provider>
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
 * When `refkey` (or a registered `Namekey`) is provided, resolves the bare
 * field symbol name reactively (including any deconflicted name) and enforces
 * Rust member visibility. When `name` is a plain string or unregistered
 * `Namekey`, formats it using the active Rust `"field"` naming policy.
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
  const currentScope = useRustScopeIfPresent();
  const fieldNamePolicy = useRustNamePolicy().for("field");

  const targetRefkey = computed(() => {
    if (props.refkey !== undefined) {
      return props.refkey;
    }
    if (isNamekey(props.name)) {
      return props.name;
    }
    return undefined;
  });

  const targetSymbol = computed(() => {
    const rk = targetRefkey.value;
    if (!rk || !binder) {
      return undefined;
    }
    return binder.getSymbolForRefkey(rk).value;
  });

  function checkFieldVisibility(): void {
    const sym = targetSymbol.value;
    if (sym instanceof RustOutputSymbol && sym.isMemberSymbol) {
      validateMemberVisibility(sym, sym.ownerSymbol, currentScope);
    }
  }

  checkFieldVisibility();
  effect(checkFieldVisibility);

  const resolvedName = computed((): Children => {
    if (props.refkey !== undefined) {
      const sym = targetSymbol.value;
      return sym ? sym.name : unresolvedRefkey(props.refkey);
    }

    const name = props.name;
    if (typeof name === "string") {
      return fieldNamePolicy(name);
    }
    if (isNamekey(name)) {
      const sym = targetSymbol.value;
      if (sym) {
        return sym.name;
      }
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
