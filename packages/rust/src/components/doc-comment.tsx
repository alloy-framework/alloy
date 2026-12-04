import {
  childrenArray,
  computed,
  createContentSlot,
  For,
  Show,
  type Children,
} from "@alloy-js/core";

/**
 * Props for {@link LineComment}.
 */
export interface LineCommentProps {
  /**
   * Comment content rendered with a `// ` prefix on each line. Accepts plain
   * strings, multi-line strings, `<Prose>`, `<Reference>`, or any other Alloy
   * children.
   */
  children?: Children;
}

/**
 * Props for {@link BlockComment}.
 */
export interface BlockCommentProps {
  /**
   * Comment content rendered inside a `/* ... *\/` block.
   */
  children?: Children;
}

/**
 * Props for {@link DocComment}.
 */
export interface DocCommentProps {
  /**
   * Outer documentation comment content rendered with a `/// ` prefix on each
   * line.
   */
  children?: Children;
}

/**
 * Props for {@link InnerDocComment}.
 */
export interface InnerDocCommentProps {
  /**
   * Inner (module/crate-level) documentation comment content rendered with a
   * `//! ` prefix on each line.
   */
  children?: Children;
}

/**
 * Props for {@link OuterBlockDocComment}.
 */
export interface OuterBlockDocCommentProps {
  /**
   * Outer block documentation comment content rendered inside `/** ... *\/`.
   */
  children?: Children;
}

/**
 * Props for {@link InnerBlockDocComment}.
 */
export interface InnerBlockDocCommentProps {
  /**
   * Inner block documentation comment content rendered inside `/*! ... *\/`.
   */
  children?: Children;
}

interface PrefixCommentProps {
  prefix: string;
  children?: Children;
}

interface DelimitedBlockCommentProps {
  open: string;
  close: string;
  children?: Children;
}

function PrefixComment(props: PrefixCommentProps): Children {
  const ContentSlot = createContentSlot();
  const trimmedPrefix = computed(() => props.prefix.trimEnd());

  const splitTrailing = computed(() => {
    const items = childrenArray(() => props.children, {
      preserveFragments: true,
    });
    if (items.length === 0) {
      return { body: [] as Children[], trailingLines: [] as number[] };
    }

    const last = items[items.length - 1];
    if (typeof last !== "string" || !last.endsWith("\n")) {
      return { body: items, trailingLines: [] as number[] };
    }

    let count = 0;
    let remaining = last;
    while (remaining.endsWith("\n")) {
      count++;
      remaining = remaining.slice(0, -1);
    }

    const body = items.slice(0, -1);
    if (remaining.length > 0) {
      body.push(remaining);
    }

    const trailingLines = Array.from({ length: count }, (_, i) => i);
    return { body, trailingLines };
  });

  return (
    <>
      <ContentSlot.WhenHasContent>{props.prefix}</ContentSlot.WhenHasContent>
      <Show
        when={
          splitTrailing.value.trailingLines.length > 0 && ContentSlot.isEmpty
        }
      >
        {trimmedPrefix.value}
      </Show>
      <align string={props.prefix}>
        <ContentSlot>{() => splitTrailing.value.body}</ContentSlot>
      </align>
      <Show when={splitTrailing.value.trailingLines.length > 0}>
        <For each={splitTrailing.value.trailingLines} joiner="">
          {() => (
            <>
              <hbr />
              {trimmedPrefix.value}
            </>
          )}
        </For>
      </Show>
    </>
  );
}

function DelimitedBlockComment(props: DelimitedBlockCommentProps): Children {
  const ContentSlot = createContentSlot();

  return (
    <>
      <ContentSlot.WhenHasContent>{props.open}</ContentSlot.WhenHasContent>
      <align string=" * ">
        <ContentSlot.WhenHasContent>
          <hbr />
        </ContentSlot.WhenHasContent>
        <ContentSlot>{() => props.children}</ContentSlot>
      </align>
      <ContentSlot.WhenHasContent>
        <hbr /> {props.close}
      </ContentSlot.WhenHasContent>
    </>
  );
}

/**
 * Convert an optional `doc` prop into a `<DocComment>` node suitable for
 * passing to Layer 1's `<Declaration doc={...}>` / `<MemberDeclaration doc={...}>`,
 * returning `undefined` for empty/falsy values so no stray blank line is emitted.
 *
 * @internal
 */
export function toDocCommentNode(doc: Children | undefined): Children {
  if (doc === undefined || doc === null || doc === false || doc === "") {
    return undefined;
  }
  return <DocComment>{doc}</DocComment>;
}

/**
 * Renders an optional outer doc comment followed by a hard line break only
 * when the doc content is non-empty.
 *
 * @internal
 */
export function DocCommentHeader(props: DocCommentProps): Children {
  const Slot = createContentSlot();

  return (
    <>
      <Slot>
        <DocComment>{props.children}</DocComment>
      </Slot>
      <Slot.WhenHasContent>
        <hbr />
      </Slot.WhenHasContent>
    </>
  );
}

/**
 * Renders a Rust line comment (`// ...`), prefixing every line including
 * wrapped `<Prose>` lines, multi-line strings, and reactive JSX children.
 *
 * @example
 * ```tsx
 * <LineComment>Initialize default configuration</LineComment>
 * ```
 */
export function LineComment(props: LineCommentProps): Children {
  return <PrefixComment prefix="// ">{props.children}</PrefixComment>;
}

/**
 * Renders a Rust block comment (`/* ... *\/`), preserving arbitrary JSX
 * children, references, and multi-line content.
 *
 * @example
 * ```tsx
 * <BlockComment>Multi-line block comment</BlockComment>
 * ```
 */
export function BlockComment(props: BlockCommentProps): Children {
  return (
    <DelimitedBlockComment open="/*" close="*/">
      {props.children}
    </DelimitedBlockComment>
  );
}

/**
 * Renders an outer Rust doc comment (`/// ...`), preserving arbitrary JSX
 * children, `<Reference>` links, `<Prose>` wrapping, and multi-line strings.
 *
 * @example
 * ```tsx
 * <DocComment>Represents an authenticated user.</DocComment>
 * ```
 */
export function DocComment(props: DocCommentProps): Children {
  return <PrefixComment prefix="/// ">{props.children}</PrefixComment>;
}

/**
 * Renders an inner Rust doc comment (`//! ...`) for crates and modules.
 *
 * @example
 * ```tsx
 * <InnerDocComment>Core data models for the service.</InnerDocComment>
 * ```
 */
export function InnerDocComment(props: InnerDocCommentProps): Children {
  return <PrefixComment prefix="//! ">{props.children}</PrefixComment>;
}

/**
 * Renders an outer Rust block doc comment (`/** ... *\/`).
 *
 * @example
 * ```tsx
 * <OuterBlockDocComment>Computes the checksum.</OuterBlockDocComment>
 * ```
 */
export function OuterBlockDocComment(
  props: OuterBlockDocCommentProps,
): Children {
  return (
    <DelimitedBlockComment open="/**" close="*/">
      {props.children}
    </DelimitedBlockComment>
  );
}

/**
 * Renders an inner Rust block doc comment (`/*! ... *\/`) for crates and
 * modules.
 *
 * @example
 * ```tsx
 * <InnerBlockDocComment>Crate-level documentation.</InnerBlockDocComment>
 * ```
 */
export function InnerBlockDocComment(
  props: InnerBlockDocCommentProps,
): Children {
  return (
    <DelimitedBlockComment open="/*!" close="*/">
      {props.children}
    </DelimitedBlockComment>
  );
}
