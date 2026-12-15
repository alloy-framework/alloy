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

function flattenPredicateParts(value: Children): Children[] {
  if (Array.isArray(value)) {
    const out: Children[] = [];
    for (const item of value) {
      out.push(...flattenPredicateParts(item));
    }
    return out;
  }
  return [value];
}

interface SplitWherePredicate {
  prefix: Children[];
  bounds: Children[][];
}

function splitWherePredicateBounds(
  predicate: Children,
): SplitWherePredicate | undefined {
  const parts = flattenPredicateParts(predicate);
  const prefix: Children[] = [];
  const bounds: Children[][] = [];
  let currentBound: Children[] = [];
  let foundColon = false;
  let depth = 0;

  for (const part of parts) {
    if (typeof part !== "string") {
      if (foundColon) {
        currentBound.push(part);
      } else {
        prefix.push(part);
      }
      continue;
    }

    let cursor = 0;

    if (!foundColon) {
      for (let i = 0; i < part.length; i++) {
        const ch = part[i];
        if (ch === "<" || ch === "(" || ch === "[") {
          depth++;
        } else if (ch === ">" || ch === ")" || ch === "]") {
          if (
            !(
              ch === ">" &&
              i > 0 &&
              (part[i - 1] === "-" || part[i - 1] === "=")
            )
          ) {
            depth = Math.max(0, depth - 1);
          }
        } else if (ch === ":" && depth === 0) {
          if (part[i + 1] === ":") {
            i++;
            continue;
          }
          let end = i + 1;
          while (end < part.length && part[end] === " ") {
            end++;
          }
          prefix.push(part.slice(0, end));
          cursor = end;
          foundColon = true;
          break;
        }
      }

      if (!foundColon) {
        prefix.push(part);
        continue;
      }
    }

    let segmentStart = cursor;
    for (let i = cursor; i < part.length; i++) {
      const ch = part[i];
      if (ch === "<" || ch === "(" || ch === "[") {
        depth++;
      } else if (ch === ">" || ch === ")" || ch === "]") {
        if (
          !(ch === ">" && i > 0 && (part[i - 1] === "-" || part[i - 1] === "="))
        ) {
          depth = Math.max(0, depth - 1);
        }
      } else if (
        depth === 0 &&
        ch === " " &&
        part[i + 1] === "+" &&
        part[i + 2] === " "
      ) {
        const before = part.slice(segmentStart, i);
        if (before.length > 0) {
          currentBound.push(before);
        }
        bounds.push(currentBound);
        currentBound = [];
        i += 2;
        segmentStart = i + 1;
      }
    }

    const tail = part.slice(segmentStart);
    if (tail.length > 0) {
      currentBound.push(tail);
    }
  }

  if (!foundColon) {
    return undefined;
  }

  if (currentBound.length > 0) {
    bounds.push(currentBound);
  }

  if (bounds.length < 2) {
    return undefined;
  }

  return { prefix, bounds };
}

/**
 * Props for {@link WrappableWherePredicate}.
 *
 * @internal
 */
export interface WrappableWherePredicateProps {
  predicate: Children;
}

/**
 * Renders a single `where` predicate, wrapping top-level ` + ` bound lists
 * onto double-indented lines when the predicate overflows `printWidth`.
 *
 * @internal
 */
export function WrappableWherePredicate(
  props: WrappableWherePredicateProps,
): Children {
  const split = computed(() => splitWherePredicateBounds(props.predicate));

  return (
    <>
      <Show when={split.value !== undefined}>
        <group>
          {split.value!.prefix}
          <indent>
            <For
              each={split.value!.bounds}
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
      <Show when={split.value === undefined}>{props.predicate}</Show>
    </>
  );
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
            {(predicate) => <WrappableWherePredicate predicate={predicate} />}
          </For>
        </Show>
        <Show when={hasSingle.value}>
          <WrappableWherePredicate predicate={props.children} />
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
