import {
  createContentSlot,
  Indent,
  Show,
  type Children,
  type ContentSlot,
} from "@alloy-js/core";

/**
 * Props for {@link DeclarationBlock}.
 *
 * @internal
 */
export interface DeclarationBlockProps {
  /**
   * Optional pre-created {@link ContentSlot} so the caller can observe body
   * emptiness while laying out the declaration header.
   */
  slot?: ContentSlot;

  /**
   * Optional group ID for a wrappable header (such as trait supertraits or an
   * empty `impl`'s single-predicate `where` clause). When the header breaks,
   * `{` starts on its own line and an empty body renders `{\n}`; when the
   * header stays flat, `{` is preceded by a space and an empty body renders
   * `{}` with no internal breaks.
   */
  headerGroupId?: symbol;

  /**
   * When `true`, places `{` on a new line unconditionally (for example after a
   * multi-line `where` clause).
   */
  newline?: boolean;

  /**
   * When `true` alongside `newline`, renders an empty body as `{\n}` instead
   * of `{}` (matching `rustfmt` for empty traits and `impl` blocks with
   * `where` clauses).
   */
  newlineEmptyBraces?: boolean;

  /**
   * Declaration body rendered inside `{ ... }`.
   */
  children?: Children;
}

/**
 * Renders the `{ ... }` body of a Rust declaration (`struct`, `trait`, or
 * `impl`) with zero internal breaks when empty so long headers never split
 * `{}` into `{\n\n}`.
 *
 * @internal
 */
export function DeclarationBlock(props: DeclarationBlockProps): Children {
  const BodySlot = props.slot ?? createContentSlot();

  return (
    <>
      <Show when={Boolean(props.newline)}>
        <hbr />
      </Show>
      <Show when={!props.newline && props.headerGroupId !== undefined}>
        <ifBreak groupId={props.headerGroupId} flatContents=" ">
          <hbr />
        </ifBreak>
      </Show>
      <Show when={!props.newline && props.headerGroupId === undefined}> </Show>
      {"{"}
      <Indent
        hardline={BodySlot.hasContent}
        nobreak={BodySlot.isEmpty}
        trailingBreak={BodySlot.hasContent}
      >
        <BodySlot>{props.children}</BodySlot>
      </Indent>
      <BodySlot.WhenEmpty>
        <Show when={Boolean(props.newline && props.newlineEmptyBraces)}>
          <hbr />
        </Show>
        <Show when={!props.newline && props.headerGroupId !== undefined}>
          <ifBreak groupId={props.headerGroupId}>
            <hbr />
          </ifBreak>
        </Show>
      </BodySlot.WhenEmpty>
      {"}"}
    </>
  );
}
