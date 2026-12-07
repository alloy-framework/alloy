import {
  isComponentCreator,
  List,
  StatementList,
  type Children,
} from "@alloy-js/core";

import {
  BlockExpression,
  type BlockExpressionProps,
} from "./block-expression.jsx";
import { BlockScope } from "./block-scope.jsx";
import { LetStatement } from "./let-statement.jsx";

const HARD_BREAK_NAMES = new Set(["hbr", "hardline", "lbr", "literalline"]);
const INTRINSIC_CREATOR_SYMBOL = Symbol.for("Alloy.IntrinsicCreator");

/**
 * Normalize a Rust loop or block label so it always begins with `'`.
 *
 * @internal
 */
export function normalizeLabel(label: string): string {
  return label.startsWith("'") ? label : `'${label}`;
}

function isIntrinsicCreator(child: unknown): boolean {
  return (
    typeof child === "function" &&
    (child as unknown as Record<symbol, unknown>)[INTRINSIC_CREATOR_SYMBOL] ===
      true
  );
}

/**
 * Check whether an Alloy child node (or any of its nested element children)
 * represents a hard/literal line break or multiline `code` intrinsic creator.
 *
 * @internal
 */
export function isHardBreakNode(child: unknown): boolean {
  if (isIntrinsicCreator(child)) {
    return true;
  }

  if (typeof child !== "object" || child === null) {
    return false;
  }

  if ("localName" in child) {
    const localName = (child as { localName?: unknown }).localName;
    if (typeof localName === "string" && HARD_BREAK_NAMES.has(localName)) {
      return true;
    }
  }

  if ("firstChild" in child) {
    let cursor = (child as { firstChild?: unknown }).firstChild;
    while (cursor !== null && cursor !== undefined) {
      if (isHardBreakNode(cursor)) {
        return true;
      }
      if (
        typeof cursor === "object" &&
        "data" in cursor &&
        typeof (cursor as { data?: unknown }).data === "string" &&
        ((cursor as { data: string }).data.includes("\n") ||
          (cursor as { data: string }).data.includes("\r"))
      ) {
        return true;
      }
      cursor =
        typeof cursor === "object" && "nextSibling" in cursor
          ? (cursor as { nextSibling?: unknown }).nextSibling
          : null;
    }
  }

  return false;
}

/**
 * Recursively flatten nested child arrays and filter out empty/whitespace-only
 * JSX formatting strings.
 *
 * @internal
 */
export function flattenMeaningfulChildren(items: Children[]): Children[] {
  const result: Children[] = [];

  for (const item of items) {
    if (item === undefined || item === null || typeof item === "boolean") {
      continue;
    }

    if (Array.isArray(item)) {
      result.push(...flattenMeaningfulChildren(item));
      continue;
    }

    if (typeof item === "string" && item.trim().length === 0) {
      continue;
    }

    result.push(item);
  }

  return result;
}

/**
 * Result of inspecting match arm or closure body children.
 *
 * @internal
 */
export interface BodyChildrenAnalysis {
  /**
   * `true` when there are no meaningful children.
   */
  isEmpty: boolean;

  /**
   * `true` when the body is already a single {@link BlockExpression} (plain or
   * modified) or {@link BlockScope}.
   */
  isExplicitBlock: boolean;

  /**
   * `true` when the body is a single plain `{ ... }` block (a
   * {@link BlockScope} or an unmodified {@link BlockExpression} without
   * `unsafe`, `async`, `move`, `const`, or `label`). Required when a plain
   * brace block is mandated by Rust grammar (such as a closure with an
   * explicit return type).
   */
  isPlainBlock: boolean;

  /**
   * `true` when the body should be wrapped in a `{ ... }` block automatically.
   */
  needsBlock: boolean;
}

function isBlockComponent(child: Children): boolean {
  return (
    isComponentCreator(child, BlockExpression) ||
    isComponentCreator(child, BlockScope)
  );
}

function isPlainBlockComponent(child: Children): boolean {
  if (isComponentCreator(child, BlockScope)) {
    return true;
  }

  if (isComponentCreator(child, BlockExpression)) {
    const blockProps = child.props as BlockExpressionProps | undefined;
    if (!blockProps) {
      return true;
    }

    return (
      !blockProps.unsafe &&
      !blockProps.async &&
      !blockProps.move &&
      !blockProps.const &&
      blockProps.label === undefined
    );
  }

  return false;
}

/**
 * Inspect body children for {@link MatchArm} and {@link ClosureExpression} to
 * determine whether the body is empty, already a block component, or requires
 * block wrapping (e.g., multiline `code` templates, `<List>`, `<StatementList>`,
 * `<LetStatement>`, or hard breaks).
 *
 * @internal
 */
export function analyzeBodyChildren(items: Children[]): BodyChildrenAnalysis {
  const meaningful = flattenMeaningfulChildren(items);

  if (meaningful.length === 0) {
    return {
      isEmpty: true,
      isExplicitBlock: false,
      isPlainBlock: false,
      needsBlock: true,
    };
  }

  if (meaningful.length === 1 && isBlockComponent(meaningful[0])) {
    return {
      isEmpty: false,
      isExplicitBlock: true,
      isPlainBlock: isPlainBlockComponent(meaningful[0]),
      needsBlock: false,
    };
  }

  for (const item of meaningful) {
    if (
      isComponentCreator(item, List) ||
      isComponentCreator(item, StatementList) ||
      isComponentCreator(item, LetStatement) ||
      isHardBreakNode(item)
    ) {
      return {
        isEmpty: false,
        isExplicitBlock: false,
        isPlainBlock: false,
        needsBlock: true,
      };
    }

    if (typeof item === "string" && item.includes("\n")) {
      return {
        isEmpty: false,
        isExplicitBlock: false,
        isPlainBlock: false,
        needsBlock: true,
      };
    }
  }

  return {
    isEmpty: false,
    isExplicitBlock: false,
    isPlainBlock: false,
    needsBlock: false,
  };
}
