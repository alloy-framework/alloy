import {
  effect,
  isRefkey,
  memo,
  resolve,
  type Children,
  type Refkey,
} from "@alloy-js/core";

import type { RustScopeBase } from "../scopes/rust-scope.js";
import { resolveRefkeyModulePath } from "../symbols/reference.jsx";
import type {
  RustOutputSymbol,
  RustVisibility,
} from "../symbols/rust-output-symbol.js";

/**
 * Common visibility prop accepted by Rust declaration, module, and `use`
 * components.
 */
export interface RustVisibilityProps {
  /**
   * Visibility of the Rust item:
   * - `true` or `"pub"` -> `pub`
   * - `"crate"` or `"pub(crate)"` -> `pub(crate)`
   * - `"super"` or `"pub(super)"` -> `pub(super)`
   * - `` `pub(in ${path})` `` -> explicit restricted path
   * - `Refkey` -> reactively resolves to `pub(in crate::...)` targeting the referenced module
   * - `false` or `undefined` -> private
   */
  pub?: boolean | "crate" | "super" | RustVisibility | Refkey;
}

/**
 * Props for {@link VisibilityPrefix}.
 */
export interface VisibilityPrefixProps extends RustVisibilityProps {
  /**
   * Optional symbol whose reactive `visibility` property is rendered. When
   * provided, reads directly from `symbol.visibility` rather than `pub`.
   */
  symbol?: RustOutputSymbol;
}

/**
 * Convert a static {@link RustVisibilityProps.pub | pub} value into a
 * canonical {@link RustVisibility} string (or `undefined` for private items
 * and unresolved `Refkey` values).
 */
export function toRustVisibility(
  pub: RustVisibilityProps["pub"],
): RustVisibility {
  switch (pub) {
    case true:
    case "pub":
      return "pub";
    case "crate":
    case "pub(crate)":
      return "pub(crate)";
    case "super":
    case "pub(super)":
      return "pub(super)";
    default:
      if (
        typeof pub === "string" &&
        pub.startsWith("pub(in ") &&
        pub.endsWith(")")
      ) {
        return pub as RustVisibility;
      }
      return undefined;
  }
}

/**
 * Apply a {@link RustVisibilityProps.pub | pub} value onto `symbol.visibility`.
 *
 * For static values, sets `symbol.visibility` immediately. For `Refkey` values,
 * sets up a reactive effect that updates `symbol.visibility` to
 * `pub(in crate::...)` once the target module refkey resolves.
 */
export function applyVisibility(
  symbol: RustOutputSymbol,
  pub: RustVisibilityProps["pub"],
): void {
  if (isRefkey(pub)) {
    const resolveResult = resolve<RustScopeBase, RustOutputSymbol>(pub);
    effect(() => {
      if (!resolveResult.value) {
        symbol.visibility = undefined;
        return;
      }
      const path = resolveRefkeyModulePath(resolveResult.value);
      symbol.visibility = `pub(in ${path})`;
    });
    return;
  }

  symbol.visibility = toRustVisibility(pub);
}

/**
 * Render the Rust visibility prefix (with a trailing space when non-empty)
 * from either a symbol's reactive `visibility` or a `pub` prop.
 *
 * @example
 * ```tsx
 * <SourceFile path="lib.rs">
 *   <VisibilityPrefix pub="crate" />struct Helper;
 * </SourceFile>
 * ```
 */
export function VisibilityPrefix(props: VisibilityPrefixProps): Children {
  if (props.symbol) {
    return memo(() => {
      const visibility = props.symbol!.visibility;
      return visibility ? `${visibility} ` : "";
    });
  }

  if (isRefkey(props.pub)) {
    const resolveResult = resolve<RustScopeBase, RustOutputSymbol>(props.pub);
    return memo(() => {
      if (!resolveResult.value) {
        return "";
      }
      const path = resolveRefkeyModulePath(resolveResult.value);
      return `pub(in ${path}) `;
    });
  }

  return memo(() => {
    const visibility = toRustVisibility(props.pub);
    return visibility ? `${visibility} ` : "";
  });
}
