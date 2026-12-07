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

import { useRustScopeIfPresent } from "../scopes/contexts.js";
import { RustCrateScope } from "../scopes/rust-crate-scope.js";
import { RustModuleScope } from "../scopes/rust-module-scope.js";
import type { RustScopeBase } from "../scopes/rust-scope.js";
import { buildModulePath, toRustCrateIdent } from "../symbols/reference.jsx";
import {
  RustOutputSymbol,
  type RustSymbolKind,
} from "../symbols/rust-output-symbol.js";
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
 * external-crate module path reactively, and registers a re-exported symbol in
 * the enclosing module scope when `pub` is set.
 */
export interface UseStatementPropsWithRefkey extends RustVisibilityProps {
  /**
   * Target symbol refkey (or refkeyable object) to import or re-export.
   */
  refkey: Refkey | RefkeyableObject;

  /**
   * Optional local alias for the imported or re-exported symbol (`as Alias`).
   */
  alias?: string;

  /**
   * Optional refkey(s) attached to the re-exported symbol registered in the
   * current module scope when `pub` is set, allowing other modules to reference
   * the re-export directly.
   */
  reexportRefkey?: Refkey | Refkey[];
}

/**
 * Props for {@link UseStatement}.
 */
export type UseStatementProps =
  | UseStatementPropsWithPath
  | UseStatementPropsWithRefkey;

const TYPE_NAMESPACE_KINDS = new Set<RustSymbolKind>([
  "struct",
  "enum",
  "trait",
  "type-alias",
  "module",
]);

function isTypeNamespaceSymbol(symbol: RustOutputSymbol): boolean {
  if (TYPE_NAMESPACE_KINDS.has(symbol.symbolKind)) {
    return true;
  }
  return symbol.spaces.some((space) => space.key === "types");
}

/**
 * Renders a single Rust `use` statement, supporting both explicit `path` +
 * `symbol` strings and reactive `refkey` targets, with optional visibility
 * (`pub use`) and aliasing (`as Alias`).
 *
 * When `refkey` and `pub` are provided inside a Rust module, also registers a
 * re-exported alias symbol in the enclosing module scope so downstream modules
 * can reference the re-export via `reexportRefkey`.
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
    );

    const rendered = memo(() => {
      if (!resolveResult.value) {
        return unresolvedRefkey(resolvedRefkey);
      }

      const targetSym = resolveResult.value.lexicalDeclaration;
      const targetScope = targetSym.scope as RustScopeBase | undefined;
      const targetModule =
        targetScope?.enclosingModule instanceof RustModuleScope
          ? targetScope.enclosingModule
          : undefined;
      const targetCrate = targetScope?.enclosingCrate;
      const sourceCrate = currentModule?.enclosingCrate;

      const isExternalCrate =
        targetCrate instanceof RustCrateScope && targetCrate !== sourceCrate;
      const modulePath = isExternalCrate
        ? buildModulePath(toRustCrateIdent(targetCrate.name), targetModule)
        : buildModulePath("crate", targetModule);

      if (
        isExternalCrate &&
        sourceCrate instanceof RustCrateScope &&
        !targetCrate.builtin
      ) {
        const depSpec = targetCrate.version ?? "*";
        untrack(() => sourceCrate.addDependency(targetCrate.name, depSpec));
        onCleanup(() =>
          sourceCrate.removeDependency(targetCrate.name, depSpec),
        );
      }

      const targetName = targetSym.name;
      const localName = props.alias ?? targetName;
      const aliasPart =
        props.alias && props.alias !== targetName ? ` as ${props.alias}` : "";

      if (currentModule) {
        const hasPub =
          toRustVisibility(props.pub) !== undefined || isRustPubIn(props.pub);

        if (hasPub) {
          const targetSpace = isTypeNamespaceSymbol(targetSym)
            ? currentModule.types
            : currentModule.values;
          const reexportSym = untrack(() =>
            createSymbol(RustOutputSymbol, localName, targetSpace, {
              binder: currentModule.binder,
              aliasTarget: targetSym,
              refkeys: props.reexportRefkey,
              symbolKind: targetSym.symbolKind,
              ignoreNamePolicy: true,
            }),
          );
          applyVisibility(reexportSym, () => props.pub, {
            declaringModule: currentModule,
            scope: currentScope,
          });
          onCleanup(() => reexportSym.delete());
        } else {
          untrack(() => currentModule.addExplicitUseName(localName));
          onCleanup(() => currentModule.removeExplicitUseName(localName));
        }
      }

      return (
        <>
          <VisibilityPrefix pub={props.pub} />
          {code`use ${modulePath}::${targetName}${aliasPart};`}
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
