import { computed, For, Indent, Show, type Children } from "@alloy-js/core";

import type { TypeBoundInput } from "./type-parameters.jsx";

/**
 * Structured `where` predicate pairing a target type or lifetime with one or
 * more trait/lifetime bounds (`target: Bound1 + Bound2`).
 *
 * When `bounds` is an array of multiple bounds, ` + ` joins automatically wrap
 * onto indented continuation lines if `printWidth` is exceeded.
 */
export interface WherePredicateDescriptor {
  /**
   * Target type or lifetime constrained by this predicate (e.g., `"T"`,
   * `tRef`, or `"'a"`).
   */
  readonly target: Children;

  /**
   * Trait or lifetime bound(s) applied to `target`. Pass a single bound or an
   * array of distinct bounds joined with ` + `.
   */
  readonly bounds: TypeBoundInput;
}

/**
 * A single `where` predicate accepted by {@link WhereClause} and `whereClause`
 * props: either arbitrary `Children` (rendered verbatim) or a structured
 * {@link WherePredicateDescriptor}.
 */
export type WherePredicateInput = Children | WherePredicateDescriptor;

/**
 * Input accepted by `whereClause` props on Rust declarations: either a single
 * plain string predicate (e.g., `"T: Clone"`), or an explicit array of
 * {@link WherePredicateInput} entries (e.g.,
 * `[{ target: tRef, bounds: ["Send", "Sync"] }]` or
 * `[code\`${tRef}: Send\`, code\`${tRef}: Sync\`]`).
 */
export type WhereClauseInput = string | readonly WherePredicateInput[];

/**
 * Props for {@link WhereClause}.
 */
export interface WhereClauseProps {
  /**
   * Structured list of `where` predicates (e.g., `["T: Clone", { target: "U", bounds: ["Debug", "Send"] }]`),
   * formatted one per indented line in `rustfmt` style.
   */
  predicates?: readonly WherePredicateInput[];

  /**
   * Whether to emit a trailing comma after the final predicate. Defaults to
   * `true` (matching `rustfmt` before `{`); pass `false` before `;`.
   */
  trailingComma?: boolean;

  /**
   * Freeform `where` predicate content (e.g., `"T: Clone + Debug"`), rendered
   * verbatim.
   */
  children?: Children;
}

/**
 * Convert a {@link WhereClauseInput} into an array of predicate entries.
 *
 * @internal
 */
export function toWherePredicates(
  input: WhereClauseInput | undefined,
): readonly WherePredicateInput[] {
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

function isWherePredicateDescriptor(
  value: WherePredicateInput,
): value is WherePredicateDescriptor {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    "target" in value &&
    "bounds" in value
  );
}

function normalizeWhereBounds(bounds: TypeBoundInput): readonly Children[] {
  if (Array.isArray(bounds)) {
    return (bounds as readonly Children[]).filter(
      (bound) =>
        bound !== undefined &&
        bound !== null &&
        bound !== false &&
        bound !== "",
    );
  }
  if (typeof bounds === "string" && bounds.length === 0) {
    return [];
  }
  return [bounds as Children];
}

/**
 * Props for {@link WrappableWherePredicate}.
 *
 * @internal
 */
export interface WrappableWherePredicateProps {
  predicate: WherePredicateInput;
}

/**
 * Renders a single `where` predicate: structured
 * {@link WherePredicateDescriptor} entries wrap ` + ` bound lists onto
 * indented continuation lines when the predicate overflows `printWidth`, while
 * raw `Children` predicates are rendered verbatim.
 *
 * @internal
 */
export function WrappableWherePredicate(
  props: WrappableWherePredicateProps,
): Children {
  const descriptor = computed(() =>
    isWherePredicateDescriptor(props.predicate) ? props.predicate : undefined,
  );
  const bounds = computed(() =>
    descriptor.value !== undefined
      ? normalizeWhereBounds(descriptor.value.bounds)
      : [],
  );

  return (
    <>
      <Show when={descriptor.value !== undefined && bounds.value.length > 1}>
        <group>
          {descriptor.value!.target}:{" "}
          <indent>
            <For
              each={bounds.value}
              joiner={
                <>
                  <br />
                  {"+ "}
                </>
              }
            >
              {(bound) => bound}
            </For>
          </indent>
        </group>
      </Show>
      <Show when={descriptor.value !== undefined && bounds.value.length === 1}>
        {descriptor.value!.target}: {bounds.value[0]}
      </Show>
      <Show when={descriptor.value !== undefined && bounds.value.length === 0}>
        {descriptor.value!.target}:
      </Show>
      <Show when={descriptor.value === undefined}>
        {props.predicate as Children}
      </Show>
    </>
  );
}

/**
 * Renders a Rust `where` clause in canonical `rustfmt` layout, placing
 * `where` on its own line followed by indented predicates.
 *
 * @example
 * ```tsx
 * <WhereClause predicates={["T: Clone", { target: "U", bounds: ["Debug", "Send"] }]} />
 * ```
 */
export function WhereClause(props: WhereClauseProps): Children {
  const predicates = computed<readonly WherePredicateInput[] | undefined>(
    () => {
      if (props.predicates && props.predicates.length > 0) {
        return props.predicates;
      }
      return undefined;
    },
  );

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
            {(predicate) => <WrappableWherePredicate predicate={predicate} />}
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
