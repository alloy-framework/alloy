import { computed, For, Indent, Show, type Children } from "@alloy-js/core";

/**
 * Input accepted by `whereClause` props on Rust declarations: either a single
 * plain string predicate (e.g., `"T: Clone"`), or an explicit array of
 * predicate expressions (e.g., `[code\`${tRef}: Send\`, code\`${tRef}: Sync\`]`).
 */
export type WhereClauseInput = string | readonly Children[];

/**
 * Props for {@link WhereClause}.
 */
export interface WhereClauseProps {
  /**
   * Structured list of `where` predicates (e.g., `["T: Clone", "U: Debug"]`),
   * formatted one per indented line in `rustfmt` style.
   */
  predicates?: readonly Children[];

  /**
   * Whether to emit a trailing comma after the final predicate. Defaults to
   * `true` (matching `rustfmt` before `{`); pass `false` before `;`.
   */
  trailingComma?: boolean;

  /**
   * Freeform `where` predicate content (e.g., `"T: Clone + Debug"`).
   */
  children?: Children;
}

/**
 * Convert a {@link WhereClauseInput} into an array of predicate expressions.
 *
 * @internal
 */
export function toWherePredicates(
  input: WhereClauseInput | undefined,
): readonly Children[] {
  if (input === undefined) {
    return [];
  }
  if (typeof input === "string") {
    return input.length > 0 ? [input] : [];
  }
  return input.filter(
    (item) =>
      item !== undefined && item !== null && item !== false && item !== "",
  );
}

/**
 * Check whether a {@link WhereClauseInput} value has content to render.
 *
 * @internal
 */
export function hasWhereClauseContent(
  input: WhereClauseInput | undefined,
): boolean {
  return toWherePredicates(input).length > 0;
}

function endsWithComma(value: Children): boolean {
  return typeof value === "string" && value.trimEnd().endsWith(",");
}

/**
 * Renders a Rust `where` clause in canonical `rustfmt` layout, placing
 * `where` on its own line followed by indented predicates.
 *
 * @example
 * ```tsx
 * <WhereClause predicates={["T: Clone", "U: Debug"]} />
 * ```
 */
export function WhereClause(props: WhereClauseProps): Children {
  const predicates = computed<readonly Children[] | undefined>(() => {
    if (props.predicates && props.predicates.length > 0) {
      return props.predicates;
    }
    return undefined;
  });

  const hasSingle = computed(
    () =>
      predicates.value === undefined &&
      props.children !== undefined &&
      props.children !== null &&
      props.children !== false &&
      props.children !== "",
  );

  const shouldRender = computed(
    () => predicates.value !== undefined || hasSingle.value,
  );
  const trailingComma = computed(() => props.trailingComma ?? true);

  return (
    <Show when={shouldRender.value}>
      where
      <Indent hardline>
        <Show when={predicates.value !== undefined}>
          <For
            each={predicates.value!}
            comma
            hardline
            enderPunctuation={trailingComma.value}
          >
            {(predicate) => predicate}
          </For>
        </Show>
        <Show when={hasSingle.value}>
          {props.children}
          {trailingComma.value && !endsWithComma(props.children) && ","}
        </Show>
      </Indent>
    </Show>
  );
}

/**
 * Internal helper rendering an optional `whereClause` prop on a declaration,
 * always starting on a new line (`\nwhere\n    ...`) per `rustfmt`.
 *
 * @internal
 */
export interface DeclarationWhereClauseProps {
  whereClause?: WhereClauseInput;
  trailingComma?: boolean;
}

export function DeclarationWhereClause(
  props: DeclarationWhereClauseProps,
): Children {
  const predicates = computed(() => toWherePredicates(props.whereClause));

  return (
    <Show when={predicates.value.length > 0}>
      <hbr />
      <WhereClause
        predicates={predicates.value}
        trailingComma={props.trailingComma}
      />
    </Show>
  );
}
