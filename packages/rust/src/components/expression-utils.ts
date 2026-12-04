import {
  isComponentCreator,
  List,
  StatementList,
  type Children,
} from "@alloy-js/core";

import { BlockExpression } from "./block-expression.jsx";
import { LetBinding } from "./let-binding.jsx";

const HARD_BREAK_NAMES = new Set(["hbr", "hardline", "lbr", "literalline"]);

/**
 * Normalize a Rust loop or block label so it always begins with `'`.
 *
 * @internal
 */
export function normalizeLabel(label: string): string {
  return label.startsWith("'") ? label : `'${label}`;
}

/**
 * Check whether an Alloy child node represents a hard or literal line break.
 *
 * @internal
 */
export function isHardBreakNode(child: unknown): boolean {
  if (typeof child !== "object" || child === null) {
    return false;
  }

  if ("localName" in child) {
    const localName = (child as { localName?: unknown }).localName;
    return typeof localName === "string" && HARD_BREAK_NAMES.has(localName);
  }

  return false;
}

/**
 * Filter out whitespace-only string children produced by JSX formatting.
 *
 * @internal
 */
export function filterNonWhitespaceChildren(items: Children[]): Children[] {
  return items.filter(
    (item) => !(typeof item === "string" && item.trim().length === 0),
  );
}

/**
 * Determine whether a match arm or closure body should be wrapped in a `{ ... }`
 * block when `block` is not explicitly specified.
 *
 * Returns `false` when the body is already a single {@link BlockExpression} (to
 * avoid double braces) or a single-line expression, and `true` when empty or
 * containing multiple statements / hard breaks / `let` bindings.
 *
 * @internal
 */
export function shouldUseBlockBody(items: Children[]): boolean {
  const meaningful = filterNonWhitespaceChildren(items);

  if (meaningful.length === 0) {
    return true;
  }

  if (
    meaningful.length === 1 &&
    isComponentCreator(meaningful[0], BlockExpression)
  ) {
    return false;
  }

  for (const item of meaningful) {
    if (
      isComponentCreator(item, List) ||
      isComponentCreator(item, StatementList) ||
      isComponentCreator(item, LetBinding) ||
      isHardBreakNode(item)
    ) {
      return true;
    }

    if (typeof item === "string" && item.includes("\n")) {
      return true;
    }
  }

  return false;
}
