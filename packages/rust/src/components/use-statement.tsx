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
  watch,
  type Children,
  type Refkey,
  type RefkeyableObject,
} from "@alloy-js/core";

import { RUST_USE_IMPORT_METADATA } from "../name-conflict-resolver.js";
import { useRustScopeIfPresent } from "../scopes/contexts.js";
import { RustCrateScope } from "../scopes/rust-crate-scope.js";
import { RustLexicalScope } from "../scopes/rust-lexical-scope.js";
import {
  getModuleSpacesForSymbol,
  RustModuleScope,
} from "../scopes/rust-module-scope.js";
import type { RustScopeBase } from "../scopes/rust-scope.js";
import {
  buildModulePath,
  checkAncestorModuleVisibility,
  isVisibilityAtMost,
  isVisibleFrom,
  memberResolver,
  registerExternalCrateRequirements,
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
 * external-crate module path reactively, enforces reachability and visibility
 * (including Rust E0365 re-export visibility rules), deduplicates module-level
 * private imports with automatic `<UseStatements />`, keeps block-scoped
 * imports local to their enclosing lexical scope, and registers a re-exported
 * alias symbol in the enclosing module scope when `pub` is set.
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

interface UseTargetPathProps {
  modulePath: string;
  lexicalDeclaration: RustOutputSymbol;
  memberPath: RustOutputSymbol[];
}

function UseTargetPath(props: UseTargetPathProps): Children {
  return memo(() => {
    const segments = [
      props.modulePath,
      props.lexicalDeclaration.name,
      ...props.memberPath.map((member) => member.name),
    ];
    return segments.join("::");
  });
}

interface UseAliasSuffixProps {
  target: RustOutputSymbol;
  local?: RustOutputSymbol;
  staticAlias?: string;
}

function UseAliasSuffix(props: UseAliasSuffixProps): Children {
  return memo(() => {
    const localName = props.local ? props.local.name : props.staticAlias;
    return localName !== undefined && localName !== props.target.name
      ? code` as ${localName}`
      : "";
  });
}

/**
 * Renders a single Rust `use` statement, supporting both explicit `path` +
 * `symbol` strings and reactive `refkey` targets, with optional visibility
 * (`pub use`) and aliasing (`as Alias`).
 *
 * - When `refkey` and `pub` are provided at module level, validates that the
 *   re-export visibility does not exceed the target item's visibility (E0365)
 *   and registers a re-exported alias symbol (reactively emitting
 *   `as <deconflictedName>` on name collisions).
 * - When `refkey` is provided without `pub` at module level, registers an
 *   explicit import binding on the enclosing module scope so subsequent `ref()`
 *   references reuse it without emitting a duplicate automatic `use` in
 *   `<UseStatements />`.
 * - When rendered inside a lexical block (e.g., `BlockScope`), registers the
 *   binding locally in that block so it does not suppress module-level auto
 *   imports needed by sibling functions.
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
  const isModuleLevel =
    currentModule !== undefined && currentScope === currentModule;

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
      if (!(targetScope instanceof RustModuleScope)) {
        throw new Error(
          `Cannot import non-module symbol '${untrack(() => lexicalDeclaration.name)}' declared in '${targetScope?.constructor.name ?? "unknown"}' in a use statement.`,
        );
      }
      const targetModule = targetScope;
      const targetCrate = targetScope.enclosingCrate;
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
              `Cannot reference symbol '${untrack(() => lexicalDeclaration.name)}' through non-public module '${ancestorCheck.blockedModule!.name}' in external crate '${targetCrate.name}'.`,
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
              `Cannot reference non-public symbol '${untrack(() => lexicalDeclaration.name)}' from external crate '${targetCrate.name}'.`,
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
              `Cannot reference symbol '${untrack(() => lexicalDeclaration.name)}' through private or restricted module '${ancestorCheck.blockedModule!.name}' from module '${currentModule.name}'.`,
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
              `Cannot reference private or restricted symbol '${untrack(() => lexicalDeclaration.name)}' from module '${currentModule.name}'.`,
            );
          }
        }
      }

      const modulePath = isExternalCrate
        ? buildModulePath(toRustCrateIdent(targetCrate.name), targetModule)
        : buildModulePath("crate", targetModule);

      if (isExternalCrate) {
        const memberFeatures: string[] = [];
        for (const member of memberPath) {
          const features = member.metadata?.features;
          if (Array.isArray(features)) {
            for (const feature of features) {
              if (typeof feature === "string") {
                memberFeatures.push(feature);
              }
            }
          }
        }
        registerExternalCrateRequirements(
          sourceCrate,
          targetCrate,
          lexicalDeclaration,
          memberFeatures,
        );
      }

      const initialFinalName = untrack(() => finalSym.name);
      const localName = props.alias ?? initialFinalName;

      let localBindingSym: RustOutputSymbol | undefined;

      if (isModuleLevel && currentModule) {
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
          const validateReexportVisibility = () => {
            const reexportVis = reexportSym.visibility;
            if (
              reexportVis !== undefined &&
              !isVisibilityAtMost(
                reexportVis,
                currentModule,
                lexicalDeclaration.visibility,
                targetModule,
                isSameCrate,
              )
            ) {
              throw new Error(
                `Cannot re-export '${untrack(() => lexicalDeclaration.name)}' with visibility '${reexportVis}' wider than its declared visibility '${lexicalDeclaration.visibility ?? "private"}'.`,
              );
            }
          };

          try {
            applyVisibility(reexportSym, () => props.pub, {
              declaringModule: currentModule,
              scope: currentScope,
            });
            validateReexportVisibility();
            effect(validateReexportVisibility);
          } catch (error) {
            reexportSym.delete();
            throw error;
          }
          const releaseExplicitUse = untrack(() =>
            currentModule.registerExplicitUseSymbol(
              finalSym,
              props.alias,
              reexportSym,
            ),
          );
          const stopNameWatch = watch(
            () => finalSym.name,
            (newName) => {
              if (props.alias === undefined) {
                reexportSym.name = newName;
              }
            },
          );
          onCleanup(() => {
            stopNameWatch();
            releaseExplicitUse();
            reexportSym.delete();
          });
          localBindingSym = reexportSym;
        } else {
          const acquired = untrack(() =>
            currentModule.addExplicitUse(finalSym, props.alias),
          );
          onCleanup(() => acquired.release());
          localBindingSym = acquired.symbol;
        }
      } else if (currentScope instanceof RustLexicalScope) {
        // Block-scoped `use` creates a binding local to the lexical scope
        // without suppressing module-level auto imports needed by siblings.
        const targetSpaces = getModuleSpacesForSymbol(currentScope, finalSym);
        const blockAliasSym = untrack(() =>
          createSymbol(RustOutputSymbol, localName, targetSpaces, {
            binder: currentScope.binder,
            aliasTarget: finalSym,
            isLocalImport: true,
            symbolKind: finalSym.symbolKind,
            ignoreNamePolicy: true,
            metadata: { [RUST_USE_IMPORT_METADATA]: true },
          }),
        );
        const stopNameWatch = watch(
          () => finalSym.name,
          (newName) => {
            if (props.alias === undefined) {
              blockAliasSym.name = newName;
            }
          },
        );
        onCleanup(() => {
          stopNameWatch();
          blockAliasSym.delete();
        });
        localBindingSym = blockAliasSym;
      }

      return (
        <>
          <VisibilityPrefix pub={props.pub} />
          {code`use `}
          <UseTargetPath
            modulePath={modulePath}
            lexicalDeclaration={lexicalDeclaration}
            memberPath={memberPath}
          />
          <UseAliasSuffix
            target={finalSym}
            local={localBindingSym}
            staticAlias={props.alias}
          />
          ;
        </>
      );
    });

    return <>{rendered}</>;
  }

  if (isModuleLevel && currentModule) {
    effect(() => {
      const localName = props.alias ?? props.symbol;
      untrack(() => currentModule.addExplicitUseName(localName));
      onCleanup(() => currentModule.removeExplicitUseName(localName));
    });
  } else if (currentScope instanceof RustLexicalScope) {
    effect(() => {
      const localName = props.alias ?? props.symbol;
      untrack(() => currentScope.addExplicitUseName(localName));
      onCleanup(() => currentScope.removeExplicitUseName(localName));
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
