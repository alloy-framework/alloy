import {
  effect,
  isRefkey,
  memo,
  useBinder,
  type Children,
  type Refkey,
} from "@alloy-js/core";

import { useRustScopeIfPresent } from "../scopes/contexts.js";
import type { RustModuleScope } from "../scopes/rust-module-scope.js";
import type { RustScopeBase } from "../scopes/rust-scope.js";
import {
  getEscapedModulePathSegments,
  isSameOrDescendant,
  parseVisibilityPathSegments,
  resolveRefkeyModulePath,
} from "../symbols/reference.jsx";
import type {
  RustOutputSymbol,
  RustVisibility,
} from "../symbols/rust-output-symbol.js";

/**
 * Restricted visibility path target (`pub(in ...)`).
 */
export interface RustPubIn {
  /**
   * Ancestor module path (e.g., `"crate::api"` or `"super"`) or a `Refkey`
   * targeting an ancestor module.
   */
  readonly in: string | Refkey;
}

/**
 * Supported values for the `pub` visibility prop across Rust components:
 * - `true` -> `pub`
 * - `"crate"` -> `pub(crate)`
 * - `"super"` -> `pub(super)`
 * - `{ in: pathOrRefkey }` -> `pub(in <path>)`
 * - `false` or `undefined` -> private
 */
export type RustPubProp = boolean | "crate" | "super" | RustPubIn;

/**
 * Common visibility prop accepted by Rust declaration, module, and `use`
 * components.
 */
export interface RustVisibilityProps {
  /**
   * Visibility of the Rust item:
   * - `true` -> `pub`
   * - `"crate"` -> `pub(crate)`
   * - `"super"` -> `pub(super)`
   * - `{ in: "crate::api" }` or `{ in: moduleRefkey }` -> `pub(in ...)`
   * - `false` or `undefined` -> private
   */
  pub?: RustPubProp;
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
 * Type guard checking whether a {@link RustPubProp} value is a
 * `{ in: string | Refkey }` restricted-path descriptor.
 */
export function isRustPubIn(pub: RustPubProp | undefined): pub is RustPubIn {
  return typeof pub === "object" && pub !== null && "in" in pub;
}

/**
 * Convert a static {@link RustPubProp} value into a canonical
 * {@link RustVisibility} string (or `undefined` for private items and
 * unresolved `{ in: Refkey }` targets).
 */
export function toRustVisibility(pub: RustPubProp | undefined): RustVisibility {
  if (pub === true) {
    return "pub";
  }
  if (pub === "crate") {
    return "pub(crate)";
  }
  if (pub === "super") {
    return "pub(super)";
  }
  if (isRustPubIn(pub) && typeof pub.in === "string") {
    const path = pub.in.trim();
    if (path.length > 0) {
      return `pub(in ${path})`;
    }
  }
  return undefined;
}

interface HasVisibility {
  visibility: RustVisibility;
}

function validatePubInAncestor(
  targetPath: string,
  declaringModule: RustModuleScope | undefined,
): void {
  if (!declaringModule) {
    return;
  }
  const declSegments = getEscapedModulePathSegments(declaringModule);
  const allowedSegments = parseVisibilityPathSegments(targetPath, declSegments);
  if (!isSameOrDescendant(declSegments, allowedSegments)) {
    const declPath =
      declSegments.length > 0 ? `crate::${declSegments.join("::")}` : "crate";
    throw new Error(
      `Visibility 'pub(in ${targetPath})' must name an ancestor module of '${declPath}'.`,
    );
  }
}

/**
 * Reactively apply a {@link RustPubProp} value (or reactive getter) onto one
 * or more visibility-bearing targets (`RustOutputSymbol` and/or
 * `RustModuleScope`).
 *
 * Resolves `{ in: Refkey }` targets reactively and validates that
 * `pub(in ...)` names an ancestor of the declaring module when resolvable.
 */
export function applyVisibility(
  targets: HasVisibility | readonly HasVisibility[],
  pubOrGetter: RustPubProp | undefined | (() => RustPubProp | undefined),
  options?: {
    declaringModule?: RustModuleScope;
    scope?: RustScopeBase;
  },
): void {
  const targetList = Array.isArray(targets) ? targets : [targets];
  const capturedScope = options?.scope ?? useRustScopeIfPresent();
  const binder = capturedScope?.binder ?? useBinder();
  const declaringModule =
    options?.declaringModule ??
    (capturedScope?.enclosingModule as RustModuleScope | undefined);

  const setAll = (visibility: RustVisibility) => {
    for (const target of targetList) {
      target.visibility = visibility;
    }
  };

  const applyPub = (pub: RustPubProp | undefined) => {
    if (isRustPubIn(pub) && isRefkey(pub.in)) {
      if (!binder) {
        setAll(undefined);
        return;
      }
      const resolveResult = binder.resolveDeclarationByKey<
        RustScopeBase,
        RustOutputSymbol
      >(capturedScope, pub.in);
      if (!resolveResult.value) {
        setAll(undefined);
        return;
      }
      const path = resolveRefkeyModulePath(resolveResult.value);
      validatePubInAncestor(path, declaringModule);
      setAll(`pub(in ${path})`);
      return;
    }

    if (isRustPubIn(pub) && typeof pub.in === "string") {
      validatePubInAncestor(pub.in.trim(), declaringModule);
    }

    setAll(toRustVisibility(pub));
  };

  if (typeof pubOrGetter !== "function") {
    applyPub(pubOrGetter);
    if (isRustPubIn(pubOrGetter) && isRefkey(pubOrGetter.in) && binder) {
      const resolveResult = binder.resolveDeclarationByKey<
        RustScopeBase,
        RustOutputSymbol
      >(capturedScope, pubOrGetter.in);
      effect(() => {
        if (!resolveResult.value) {
          setAll(undefined);
          return;
        }
        const path = resolveRefkeyModulePath(resolveResult.value);
        validatePubInAncestor(path, declaringModule);
        setAll(`pub(in ${path})`);
      });
    }
    return;
  }

  // Apply synchronously first so visibility is immediately available during
  // initial rendering, then keep it synced reactively via effect().
  applyPub(pubOrGetter());
  effect(() => {
    applyPub(pubOrGetter());
  });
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

  const capturedScope = useRustScopeIfPresent();
  const binder = capturedScope?.binder ?? useBinder();

  return memo(() => {
    const pub = props.pub;
    if (isRustPubIn(pub) && isRefkey(pub.in)) {
      if (!binder) {
        return "";
      }
      const resolveResult = binder.resolveDeclarationByKey<
        RustScopeBase,
        RustOutputSymbol
      >(capturedScope, pub.in);
      if (!resolveResult.value) {
        return "";
      }
      const path = resolveRefkeyModulePath(resolveResult.value);
      return `pub(in ${path}) `;
    }

    const visibility = toRustVisibility(pub);
    return visibility ? `${visibility} ` : "";
  });
}
