import {
  createContext,
  effect,
  onCleanup,
  Show,
  useContext,
  type Children,
  type ElementNode,
} from "@alloy-js/core";

/**
 * Context carrying a registration callback provided by layout parents (such as
 * `FunctionCallExpression`, `MacroCall`, `ArrayExpression`, and `MatchArm`) so
 * rendered block-like expressions (including those wrapped inside user
 * components) report themselves without remounting children.
 *
 * @internal
 */
export const BlockLikeArgContext = createContext<
  (() => () => void) | undefined
>(undefined);

/**
 * Tracks the outer `<group id maxWidth={fnCallWidth}>` symbol when a
 * {@link FunctionCallExpression} or paren-delimited {@link MacroCall} is
 * rendered directly as the sole argument of an enclosing single-argument
 * {@link FunctionCallExpression}, allowing nested call chains
 * (`Err(S::Error::custom(\n    "...",\n))`, `Some(format!(\n    "...",\n    val\n))`)
 * to break at the innermost call while hugging block-like arguments.
 *
 * @internal
 */
export const SingleArgCallOverflowContext = createContext<symbol | undefined>(
  undefined,
);

/**
 * Notify the nearest enclosing {@link BlockLikeArgContext} that the current
 * component renders a block-like Rust expression, automatically unregistering
 * on cleanup.
 *
 * @internal
 */
export function useReportBlockLike(): void {
  const report = useContext(BlockLikeArgContext);
  if (report !== undefined) {
    onCleanup(report());
  }
}

/**
 * Reactively notify the nearest enclosing {@link BlockLikeArgContext} whenever
 * `predicate()` evaluates to `true`, automatically unregistering when it
 * becomes `false` or on cleanup.
 *
 * @internal
 */
export function useReportBlockLikeWhen(predicate: () => boolean): void {
  const report = useContext(BlockLikeArgContext);
  if (report === undefined) {
    return;
  }

  let cleanupReport: (() => void) | undefined;
  effect(() => {
    const shouldReport = predicate();
    if (shouldReport && cleanupReport === undefined) {
      cleanupReport = report();
    } else if (!shouldReport && cleanupReport !== undefined) {
      cleanupReport();
      cleanupReport = undefined;
    }
  });
  onCleanup(() => {
    cleanupReport?.();
    cleanupReport = undefined;
  });
}

/**
 * Props for {@link ConditionalIndentIfBreak}.
 *
 * @internal
 */
export interface ConditionalIndentIfBreakProps {
  /**
   * Controlling `<group id>` symbol checked when indentation is enabled.
   */
  groupId: symbol;

  /**
   * When `true`, behaves as `<indentIfBreak groupId={groupId}>`; when `false`,
   * switches the mounted node's `localName` to transparent `"label"` without
   * remounting `children`.
   */
  enabled: boolean;

  /**
   * Wrapped children (mounted once).
   */
  children?: Children;
}

/**
 * Mounts `<indentIfBreak>` once and toggles its `localName` between
 * `"indentIfBreak"` and transparent `"label"` in an effect so reactive changes
 * to `enabled` (e.g., from {@link BlockLikeArgContext}) never remount
 * `props.children`.
 *
 * @internal
 */
export function ConditionalIndentIfBreak(
  props: ConditionalIndentIfBreakProps,
): Children {
  const el = (
    <indentIfBreak groupId={props.groupId}>{props.children}</indentIfBreak>
  ) as ElementNode;

  effect(() => {
    el.localName = props.enabled ? "indentIfBreak" : "label";
    if (el.data !== null && typeof el.data === "object") {
      (el.data as { groupId?: symbol }).groupId = props.groupId;
    }
  });

  return el;
}

/**
 * Props for {@link WrappableSingleItem}.
 *
 * @internal
 */
export interface WrappableSingleItemProps {
  /**
   * Controlling `<group id>` symbol that decides whether the single item
   * breaks onto its own indented line.
   */
  groupId: symbol;

  /**
   * When `true`, breaks onto an indented line (with optional trailing comma)
   * if `groupId` breaks; when `false`, hugs the item without remounting it.
   */
  enabled: boolean;

  /**
   * Callback registered in {@link BlockLikeArgContext} for the rendered item.
   */
  reportBlockLike: () => () => void;

  /**
   * Whether to emit a trailing comma when broken.
   */
  trailingComma?: boolean;

  /**
   * The single item to render.
   */
  children?: Children;
}

/**
 * Renders a single call/macro/array item inside {@link ConditionalIndentIfBreak}
 * so non-block-like items break cleanly when `groupId` overflows while
 * block-like items stay hugged without remounting.
 *
 * @internal
 */
export function WrappableSingleItem(props: WrappableSingleItemProps): Children {
  return (
    <SingleArgCallOverflowContext.Provider value={undefined}>
      <ConditionalIndentIfBreak groupId={props.groupId} enabled={props.enabled}>
        <Show when={props.enabled}>
          <ifBreak groupId={props.groupId}>
            <sbr />
          </ifBreak>
        </Show>
        <BlockLikeArgContext.Provider value={props.reportBlockLike}>
          {props.children}
        </BlockLikeArgContext.Provider>
        <Show when={props.enabled && Boolean(props.trailingComma)}>
          <ifBreak groupId={props.groupId}>,</ifBreak>
        </Show>
      </ConditionalIndentIfBreak>
      <Show when={props.enabled}>
        <ifBreak groupId={props.groupId}>
          <sbr />
        </ifBreak>
      </Show>
    </SingleArgCallOverflowContext.Provider>
  );
}
