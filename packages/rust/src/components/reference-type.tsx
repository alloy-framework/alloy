import {
  computed,
  createSymbolSlot,
  emitSymbol,
  Show,
  type Children,
} from "@alloy-js/core";

/**
 * Props for {@link ReferenceType}.
 */
export interface ReferenceTypeProps {
  /**
   * The referenced target type (e.g., `"str"`, `userRef`, or a complex type
   * expression). May also be passed via `children`.
   */
  type?: Children;

  /**
   * Optional lifetime annotation (e.g., `"'a"`, `"a"`, or a lifetime `Refkey`).
   * Plain string names without a leading `'` are automatically prefixed.
   */
  lifetime?: string | Children;

  /**
   * When `true`, renders a mutable reference (`&mut T` or `&'a mut T`).
   */
  mutable?: boolean;

  /**
   * Alternative slot for the referenced target type when `type` is omitted.
   */
  children?: Children;
}

function formatLifetime(lifetime: string | Children): Children {
  if (typeof lifetime === "string") {
    return lifetime.startsWith("'") ? lifetime : `'${lifetime}`;
  }
  return lifetime;
}

/**
 * Renders a Rust reference type (`&T`, `&mut T`, `&'a T`, or `&'a mut T`)
 * while preserving symbol flow from the target type to enclosing `TypeSlot`s
 * (such as {@link Parameter}, {@link Field}, or {@link ConstDeclaration}) so
 * `memberRefkey()` resolves cleanly through borrowed references.
 *
 * @example
 * ```tsx
 * <ReferenceType type={userRef} lifetime="'a" mutable />
 * ```
 */
export function ReferenceType(props: ReferenceTypeProps): Children {
  // Isolate any lifetime refkey symbol so TargetSlot.firstSymbol always
  // forwards the referenced type symbol rather than the lifetime.
  const LifetimeSlot = createSymbolSlot();
  const TargetSlot = createSymbolSlot();
  emitSymbol(TargetSlot.firstSymbol);

  const hasLifetime = computed(
    () =>
      props.lifetime !== undefined &&
      props.lifetime !== null &&
      props.lifetime !== false &&
      props.lifetime !== "",
  );
  const renderedLifetime = computed(() =>
    hasLifetime.value ? formatLifetime(props.lifetime) : undefined,
  );
  const targetType = computed(() =>
    props.type !== undefined ? props.type : props.children,
  );

  return (
    <>
      &amp;
      <Show when={hasLifetime.value}>
        <LifetimeSlot>{renderedLifetime.value}</LifetimeSlot>{" "}
      </Show>
      {props.mutable && "mut "}
      <TargetSlot>{targetType.value}</TargetSlot>
    </>
  );
}
