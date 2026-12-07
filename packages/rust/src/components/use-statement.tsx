import {
  code,
  computed,
  createSymbol,
  effect,
  isRefkey,
  memo,
  onCleanup,
  REFKEYABLE,
  resolve,
  unresolvedRefkey,
  untrack,
  type Children,
  type Refkey,
  type RefkeyableObject,
} from "@alloy-js/core";

import { RUST_USE_IMPORT_METADATA } from "../name-conflict-resolver.js";
import { useRustScopeIfPresent } from "../scopes/contexts.js";
import { RustCrateScope } from "../scopes/rust-crate-scope.js";
import {
  getModuleSpacesForSymbol,
  RustModuleScope,
} from "../scopes/rust-module-scope.js";
import type { RustScopeBase } from "../scopes/rust-scope.js";
import {
  buildModulePath,
  checkAncestorModuleVisibility,
  isVisibleFrom,
  memberResolver,
  toRustCrateIdent,
  validateSymbolReachable,
} from "../symbols/reference.jsx";
import { RustOutputSymbol } from "../symbols/rust-output-symbol.js";
import {
  applyVisibility,
  isRustPubIn,
  toRustVisibility,
  VisibilityPrefix,
  type RustVisibilityProps,
} from "./visibility.jsx";

/**
 * Props for {@link UseStatement} using an explicit string path and symbol name.
 */
export interface UseStatementPropsWithPath extends RustVisibilityProps {
  /**
   * The Rust module path to import from (e.g., `"std::collections"` or `"crate::models"`).
   */
  path: string;

  /**
   * The symbol name to import (e.g., `"HashMap"`).
   */
  symbol: string;

  /**
   * Optional local alias for the imported symbol (`use path::Sym as Alias;`).
   */
  alias?: string;
}

/**
 * Props for {@link UseStatement} driven by a {@link Refkey} or
 * {@link RefkeyableObject}. Resolves the target symbol's full crate-relative or
 * external-crate module path reactively, enforces reachability and visibility,
 * deduplicates private imports with automatic `<UseStatements />`, and
 * registers a re-exported alias symbol in the enclosing module scope when
 * `pub` is set.
 */
export interface UseStatementPropsWithRefkey extends RustVisibilityProps {
  /**
   * Target symbol refkey (or refkeyable object) to import or re-export.
   * Supports module items and importable member paths such as enum variants
   * (`memberRefkey(enumRef, variantRef)`).
   */
  refkey: Refkey | RefkeyableObject;

  /**
   * Optional local alias for the imported or re-exported symbol (`as Alias`).
   */
  alias?: string;

  /**
   * Optional refkey(s) attached to the re-exported symbol registered in the
   * current module scope when `pub` is set, allowing other modules to reference
   * the re-export (and its members via `memberRefkey(reexportRef, "Variant")`)
   * directly.
   */
  reexportRefkey?: Refkey | Refkey[];
}

/**
 * Props for {@link UseStatement}.
 */
export type UseStatementProps =
  | UseStatementPropsWithPath
  | UseStatementPropsWithRefkey;

interface UseAliasSuffixProps {
  target: RustOutputSymbol;
  local: RustOutputSymbol;
}

function UseAliasSuffix(props: UseAliasSuffixProps): Children {
  return memo(() =>
    props.local.name !== props.target.name ? code` as ${props.local.name}` : "",
  );
}

/**
 * Renders a single Rust `use` statement, supporting both explicit `path` +
 * `symbol` strings and reactive `refkey` targets, with optional visibility
 * (`pub use`) and aliasing (`as Alias`).
 *
 * When `refkey` and `pub` are provided inside a Rust module, registers a
 * re-exported alias symbol in the enclosing module scope (reactively emitting
 * `as <deconflictedName>` on name collisions) so downstream modules can
 * reference the re-export via `reexportRefkey`.
 *
 * When `refkey` is provided without `pub`, registers an explicit import binding
 * on the enclosing module scope so subsequent `ref()` references reuse it
 * without emitting a duplicate automatic `use` in `<UseStatements />`.
 *
 * @example
 * ```tsx
 * <UseStatement path="crate::models" symbol="User" pub />
 * // Renders: pub use crate::models::User;
 *
 * <UseStatement pub refkey={innerUserRef} alias="AppUser" />
 * // Renders: pub use crate::internal::User as AppUser;
 * ```
 */
export function UseStatement(props: UseStatementProps): Children {
  const currentScope = useRustScopeIfPresent();
  const currentModule =
    currentScope?.enclosingModule instanceof RustModuleScope
      ? currentScope.enclosingModule
      : undefined;

  if ("refkey" in props) {
    const resolvedRefkey = isRefkey(props.refkey)
      ? props.refkey
      : props.refkey[REFKEYABLE]();
    const resolveResult = resolve<RustScopeBase, RustOutputSymbol>(
      resolvedRefkey,
      { memberResolver },
    );

    const rendered = memo(() => {
      if (!resolveResult.value) {
        return unresolvedRefkey(resolvedRefkey);
      }

      const result = resolveResult.value;
      const {
        lexicalDeclaration,
        memberPath,
        pathDown,
        symbol: finalSym,
      } = result;

      validateSymbolReachable(pathDown, finalSym);

      // Rust only allows importing enum variants (not struct fields, inherent
      // methods, or associated items) via `use` member paths.
      for (const member of memberPath) {
        if (member.symbolKind !== "variant") {
          throw new Error(
            `Cannot import Rust member '${member.name}' of kind '${member.symbolKind}' in a use statement.`,
          );
        }
      }

      const targetScope = lexicalDeclaration.scope as RustScopeBase | undefined;
      const targetModule =
        targetScope?.enclosingModule instanceof RustModuleScope
          ? targetScope.enclosingModule
          : undefined;
      const targetCrate = targetScope?.enclosingCrate;
      const sourceCrate = currentModule?.enclosingCrate;

      const isExternalCrate =
        targetCrate instanceof RustCrateScope && targetCrate !== sourceCrate;
      const isSameCrate = !isExternalCrate;

      if (currentModule) {
        if (isExternalCrate) {
          const ancestorCheck = checkAncestorModuleVisibility(
            targetModule,
            currentModule,
            false,
            targetCrate.builtin,
          );
          if (!ancestorCheck.visible) {
            throw new Error(
              `Cannot reference symbol '${lexicalDeclaration.name}' through non-public module '${ancestorCheck.blockedModule!.name}' in external crate '${targetCrate.name}'.`,
            );
          }
          if (
            !isVisibleFrom(
              lexicalDeclaration.visibility,
              targetModule,
              currentModule,
              false,
              targetCrate.builtin,
            )
          ) {
            throw new Error(
              `Cannot reference non-public symbol '${lexicalDeclaration.name}' from external crate '${targetCrate.name}'.`,
            );
          }
        } else if (
          isSameCrate &&
          targetModule &&
          targetModule !== currentModule
        ) {
          const ancestorCheck = checkAncestorModuleVisibility(
            targetModule,
            currentModule,
            true,
            false,
          );
          if (!ancestorCheck.visible) {
            throw new Error(
              `Cannot reference symbol '${lexicalDeclaration.name}' through private or restricted module '${ancestorCheck.blockedModule!.name}' from module '${currentModule.name}'.`,
            );
          }
          if (
            !isVisibleFrom(
              lexicalDeclaration.visibility,
              targetModule,
              currentModule,
              true,
              false,
            )
          ) {
            throw new Error(
              `Cannot reference private or restricted symbol '${lexicalDeclaration.name}' from module '${currentModule.name}'.`,
            );
          }
        }
      }

      const modulePath = isExternalCrate
        ? buildModulePath(toRustCrateIdent(targetCrate.name), targetModule)
        : buildModulePath("crate", targetModule);

      if (
        isExternalCrate &&
        sourceCrate instanceof RustCrateScope &&
        !targetCrate.builtin &&
        sourceCrate.binaryForCrate !== targetCrate
      ) {
        const depOwner = sourceCrate.binaryForCrate ?? sourceCrate;
        const depSpec = targetCrate.version ?? "*";
        untrack(() => depOwner.addDependency(targetCrate.name, depSpec));
        onCleanup(() => depOwner.removeDependency(targetCrate.name, depSpec));
      }

      const declName = untrack(() => lexicalDeclaration.name);
      const memberSegments = memberPath.map((m) => untrack(() => m.name));
      const fullPath = [modulePath, declName, ...memberSegments].join("::");
      const finalName = untrack(() => finalSym.name);
      const localName = props.alias ?? finalName;

      let localBindingSym: RustOutputSymbol | undefined;

      if (currentModule) {
        const hasPub =
          toRustVisibility(props.pub) !== undefined || isRustPubIn(props.pub);

        if (hasPub) {
          const targetSpaces = getModuleSpacesForSymbol(
            currentModule,
            finalSym,
          );
          const reexportSym = untrack(() =>
            createSymbol(RustOutputSymbol, localName, targetSpaces, {
              binder: currentModule.binder,
              aliasTarget: finalSym,
              isLocalImport: true,
              refkeys: props.reexportRefkey,
              symbolKind: finalSym.symbolKind,
              ignoreNamePolicy: true,
              metadata: { [RUST_USE_IMPORT_METADATA]: true },
            }),
          );
          applyVisibility(reexportSym, () => props.pub, {
            declaringModule: currentModule,
            scope: currentScope,
          });
          onCleanup(() => reexportSym.delete());
          localBindingSym = reexportSym;
        } else {
          const explicitSym = untrack(() =>
            currentModule.addExplicitUse(finalSym, props.alias),
          );
          onCleanup(() => currentModule.removeExplicitUse(finalSym));
          localBindingSym = explicitSym;
        }
      }

      const staticAliasPart =
        !localBindingSym && props.alias && props.alias !== finalName
          ? ` as ${props.alias}`
          : "";

      return (
        <>
          <VisibilityPrefix pub={props.pub} />
          {code`use ${fullPath}`}
          {localBindingSym ? (
            <UseAliasSuffix target={finalSym} local={localBindingSym} />
          ) : (
            staticAliasPart
          )}
          ;
        </>
      );
    });

    return <>{rendered}</>;
  }

  if (currentModule) {
    effect(() => {
      const localName = props.alias ?? props.symbol;
      untrack(() => currentModule.addExplicitUseName(localName));
      onCleanup(() => currentModule.removeExplicitUseName(localName));
    });
  }

  const aliasPart = computed(() =>
    props.alias && props.alias !== props.symbol ? ` as ${props.alias}` : "",
  );

  return (
    <>
      <VisibilityPrefix pub={props.pub} />
      {code`use ${props.path}::${props.symbol}${aliasPart.value};`}
    </>
  );
}
