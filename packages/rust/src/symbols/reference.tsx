import {
  effect,
  For,
  memo,
  onCleanup,
  resolve,
  unresolvedRefkey,
  untrack,
  type Children,
  type MemberResolutionContext,
  type MemberResolver,
  type OutputSymbol,
  type Refkey,
  type ResolutionResult,
} from "@alloy-js/core";

import { isPreludeItem } from "../builtins/prelude.js";
import {
  useCrateContext,
  type CrateContextValue,
} from "../context/crate-context.jsx";
import { escapeRustIdentifier } from "../name-policy.js";
import { useRustScope } from "../scopes/contexts.js";
import {
  RustCrateScope,
  type CrateDependency,
} from "../scopes/rust-crate-scope.js";
import { RustGenericScope } from "../scopes/rust-generic-scope.js";
import { RustLexicalScope } from "../scopes/rust-lexical-scope.js";
import { RustModuleScope } from "../scopes/rust-module-scope.js";
import type { RustScopeBase } from "../scopes/rust-scope.js";
import { RustTraitImplScope } from "../scopes/rust-trait-impl-scope.js";
import { NamedTypeSymbol } from "./named-type-symbol.js";
import {
  RustOutputSymbol,
  type RustSymbolKind,
  type RustVisibility,
} from "./rust-output-symbol.js";

const TYPE_NAMESPACE_KINDS = new Set<RustSymbolKind>([
  "struct",
  "enum",
  "trait",
  "type-alias",
  "module",
  "type-parameter",
]);

function isTypeNamespaceSymbol(symbol: RustOutputSymbol): boolean {
  if (TYPE_NAMESPACE_KINDS.has(symbol.symbolKind)) {
    return true;
  }
  return symbol.spaces.some((space) => space.key === "types");
}

function getSpaceKeysForSymbol(
  symbol: RustOutputSymbol,
): ("types" | "values")[] {
  const dealiasSym = symbol.dealias();
  const hasValueCtor =
    (dealiasSym instanceof NamedTypeSymbol && dealiasSym.hasValueConstructor) ||
    (symbol.spaces.some((s) => s.key === "types") &&
      symbol.spaces.some((s) => s.key === "values"));
  if (hasValueCtor) {
    return ["types", "values"];
  }
  return [isTypeNamespaceSymbol(symbol) ? "types" : "values"];
}

function isTypePosition(symbol: RustOutputSymbol): boolean {
  return (
    symbol instanceof NamedTypeSymbol ||
    symbol.symbolKind === "struct" ||
    symbol.symbolKind === "enum" ||
    symbol.symbolKind === "trait" ||
    symbol.symbolKind === "type-alias" ||
    symbol.symbolKind === "associated-type"
  );
}

function resolveEffectiveOwner(owner: RustOutputSymbol): OutputSymbol {
  let current: OutputSymbol = owner.dealias();
  const visited = new Set<OutputSymbol>();
  while (current.hasTypeSymbol && current.type && !visited.has(current)) {
    visited.add(current);
    current = current.type.dealias();
  }
  return current;
}

/**
 * Convert a Cargo crate package name (e.g., `"my-lib"`) into its Rust path
 * identifier (e.g., `"my_lib"`).
 *
 * @internal
 */
export function toRustCrateIdent(crateName: string): string {
  return escapeRustIdentifier(crateName.replace(/-/g, "_"));
}

function collectSymbolFeatures(
  symbol: RustOutputSymbol | undefined,
): readonly string[] {
  const features = symbol?.metadata?.features;
  return Array.isArray(features)
    ? features.filter((f): f is string => typeof f === "string")
    : [];
}

/**
 * Register crate-level requirements (`extern crate <ident>;` when
 * `targetCrate.needsExternCrate` is set, and Cargo dependency + package rename
 * + merged crate/symbol/extra features when `targetCrate` is non-builtin) onto
 * `sourceCrate`, attaching reactive `onCleanup` callbacks to release them on
 * unmount or re-evaluation.
 *
 * @internal
 */
export function registerExternalCrateRequirements(
  sourceCrate: RustScopeBase | undefined,
  targetCrate: RustScopeBase | undefined,
  symbol?: RustOutputSymbol,
  extraFeatures: readonly string[] = [],
): void {
  if (
    !(sourceCrate instanceof RustCrateScope) ||
    !(targetCrate instanceof RustCrateScope) ||
    targetCrate === sourceCrate
  ) {
    return;
  }

  if (targetCrate.needsExternCrate) {
    const targetCrateIdent = toRustCrateIdent(targetCrate.name);
    untrack(() => sourceCrate.addExternCrate(targetCrateIdent));
    onCleanup(() => sourceCrate.removeExternCrate(targetCrateIdent));
  }

  if (targetCrate.builtin || sourceCrate.binaryForCrate === targetCrate) {
    return;
  }

  const depOwner = sourceCrate.binaryForCrate ?? sourceCrate;
  const crateFeatures = targetCrate.features ?? [];
  const mergedFeatures = new Set<string>([
    ...crateFeatures,
    ...collectSymbolFeatures(symbol),
    ...extraFeatures,
  ]);

  const rawName = targetCrate.name;
  const pkgName = targetCrate.package;
  const isRenamedPackage =
    pkgName !== undefined &&
    toRustCrateIdent(pkgName) !== toRustCrateIdent(rawName);
  const depKey = isRenamedPackage ? rawName : (pkgName ?? rawName);

  const version = targetCrate.version ?? "*";
  const depSpec: CrateDependency =
    mergedFeatures.size > 0 || isRenamedPackage
      ? {
          version,
          ...(isRenamedPackage ? { package: pkgName } : {}),
          ...(mergedFeatures.size > 0
            ? {
                features: [...mergedFeatures].sort((a, b) =>
                  a.localeCompare(b),
                ),
              }
            : {}),
        }
      : version;

  untrack(() => depOwner.addDependency(depKey, depSpec));
  onCleanup(() => depOwner.removeDependency(depKey, depSpec));
}

interface SymbolImportRegistration {
  localSymbol: RustOutputSymbol | undefined;
  qualifiedPrefix: string | undefined;
  useModuleImportLookup: boolean;
}

interface RegisterSymbolImportOptions {
  /**
   * When `true`, the caller only needs the symbol brought into scope at module
   * level (e.g., importing an owning trait for `.method()` lookup) and does
   * not emit the returned qualified prefix. Skips the `qualifiedPrefix`
   * shadowing shortcut so `addUse()` always registers a module-level `use`
   * import (aliased if needed on module-level collisions).
   */
  importOnly?: boolean;

  /**
   * Additional Cargo features (e.g. from referenced member items) to merge
   * into the target crate's dependency specification.
   */
  extraFeatures?: readonly string[];
}

function registerSymbolImport(
  lexicalDeclaration: RustOutputSymbol,
  currentScope: RustScopeBase,
  currentModuleScope: RustModuleScope,
  crateContext: CrateContextValue | undefined,
  options: RegisterSymbolImportOptions = {},
): SymbolImportRegistration {
  const importOnly = Boolean(options.importOnly);
  const extraFeatures = options.extraFeatures ?? [];
  const declarationName = untrack(() => lexicalDeclaration.name);
  const sourceCrate = currentModuleScope.enclosingCrate;
  const declarationScope = lexicalDeclaration.scope as
    | RustScopeBase
    | undefined;
  const targetModule = declarationScope?.enclosingModule;
  const targetCrate = declarationScope?.enclosingCrate;
  const targetSegments = getModulePathSegments(
    targetModule instanceof RustModuleScope ? targetModule : undefined,
  );

  const isExternalCrate =
    targetCrate instanceof RustCrateScope && targetCrate !== sourceCrate;
  const isSameCrate = !isExternalCrate;

  // Only skip `use` generation for prelude items when the symbol comes from a
  // Rust built-in crate (`std`/`core`) AND its module path belongs to the
  // active edition's prelude (so `anyhow::Result`, `std::io::Result`,
  // `core::boxed::Box`, `std::result::sub::Result`, and local shadows still
  // generate `use` imports and Cargo dependencies).
  const skipPreludeImport =
    isExternalCrate &&
    targetCrate.builtin &&
    isPreludeItem(
      declarationName,
      targetSegments,
      crateContext?.edition,
      targetCrate.name,
    );

  let localSymbol: RustOutputSymbol | undefined;
  let useModuleImportLookup = false;
  let qualifiedPrefix: string | undefined;
  const spaceKeys = getSpaceKeysForSymbol(lexicalDeclaration);

  const lexicalAlias = findLexicalAliasForTarget(
    lexicalDeclaration,
    spaceKeys,
    currentScope,
    currentModuleScope,
  );

  if (lexicalAlias) {
    localSymbol = lexicalAlias;
  } else if (skipPreludeImport) {
    if (
      isPreludeNameShadowed(
        declarationName,
        spaceKeys,
        currentScope,
        currentModuleScope,
        lexicalDeclaration,
      )
    ) {
      const preludePath = buildModulePath(
        toRustCrateIdent(targetCrate.name),
        targetModule instanceof RustModuleScope ? targetModule : undefined,
      );
      if (importOnly) {
        localSymbol = untrack(() =>
          currentModuleScope.addUse(preludePath, lexicalDeclaration),
        );
        useModuleImportLookup = true;
        onCleanup(() => currentModuleScope.removeUse(lexicalDeclaration));
      } else {
        qualifiedPrefix = preludePath;
      }
    }
  } else if (isExternalCrate) {
    const resolvedTargetModule =
      targetModule instanceof RustModuleScope ? targetModule : undefined;

    const ancestorCheck = checkAncestorModuleVisibility(
      resolvedTargetModule,
      currentModuleScope,
      false,
      targetCrate.builtin,
    );
    if (!ancestorCheck.visible) {
      throw new Error(
        `Cannot reference symbol '${declarationName}' through non-public module '${ancestorCheck.blockedModule!.name}' in external crate '${targetCrate.name}'.`,
      );
    }

    if (
      !isVisibleFrom(
        lexicalDeclaration.visibility,
        resolvedTargetModule,
        currentModuleScope,
        false,
        targetCrate.builtin,
      )
    ) {
      throw new Error(
        `Cannot reference non-public symbol '${declarationName}' from external crate '${targetCrate.name}'.`,
      );
    }

    const targetCrateIdent = toRustCrateIdent(targetCrate.name);
    const externalCratePath = buildModulePath(
      targetCrateIdent,
      resolvedTargetModule,
    );

    registerExternalCrateRequirements(
      sourceCrate,
      targetCrate,
      lexicalDeclaration,
      extraFeatures,
    );

    if (
      !importOnly &&
      isShadowedInEnclosingScopes(
        declarationName,
        spaceKeys,
        currentScope,
        currentModuleScope,
        lexicalDeclaration,
      )
    ) {
      qualifiedPrefix = externalCratePath;
    } else {
      localSymbol = untrack(() =>
        currentModuleScope.addUse(externalCratePath, lexicalDeclaration),
      );
      useModuleImportLookup = true;
      onCleanup(() => currentModuleScope.removeUse(lexicalDeclaration));
    }
  } else if (
    isSameCrate &&
    targetModule instanceof RustModuleScope &&
    targetModule !== currentModuleScope
  ) {
    const currentSegments = getModulePathSegments(currentModuleScope);

    const ancestorCheck = checkAncestorModuleVisibility(
      targetModule,
      currentModuleScope,
      true,
      false,
    );
    if (!ancestorCheck.visible) {
      throw new Error(
        `Cannot reference symbol '${declarationName}' through private or restricted module '${ancestorCheck.blockedModule!.name}' from module '${currentModuleScope.name}'.`,
      );
    }

    if (
      !isVisibleFrom(
        lexicalDeclaration.visibility,
        targetModule,
        currentModuleScope,
        true,
        false,
      )
    ) {
      throw new Error(
        `Cannot reference private or restricted symbol '${declarationName}' from module '${currentModuleScope.name}'.`,
      );
    }

    const sameCratePath = buildModulePath("crate", targetModule);
    if (
      !importOnly &&
      isShadowedInEnclosingScopes(
        declarationName,
        spaceKeys,
        currentScope,
        currentModuleScope,
        lexicalDeclaration,
      )
    ) {
      qualifiedPrefix = sameCratePath;
    } else if (!arraysEqual(targetSegments, currentSegments)) {
      localSymbol = untrack(() =>
        currentModuleScope.addUse(sameCratePath, lexicalDeclaration),
      );
      useModuleImportLookup = true;
      onCleanup(() => currentModuleScope.removeUse(lexicalDeclaration));
    }
  } else if (
    !importOnly &&
    declarationScope instanceof RustModuleScope &&
    declarationScope === currentModuleScope &&
    isShadowedInEnclosingScopes(
      declarationName,
      spaceKeys,
      currentScope,
      currentModuleScope,
      lexicalDeclaration,
    )
  ) {
    qualifiedPrefix = buildModulePath("crate", currentModuleScope);
  }

  return { localSymbol, qualifiedPrefix, useModuleImportLookup };
}

/**
 * Reactively ensure a Rust symbol (such as an owning trait for a trait method
 * call) is imported into the enclosing module scope via the standard Rust `use`
 * and visibility pipeline, without emitting identifier text.
 *
 * Always registers a module-level `use` import (aliased automatically on
 * module-level conflicts) even when an enclosing generic parameter or local
 * binding shadows the trait's name.
 *
 * @internal
 */
export function useImportRustSymbol(
  getSymbol: () => RustOutputSymbol | undefined,
): void {
  const currentScope = useRustScope();
  const currentModuleScope = currentScope.enclosingModule;
  if (!(currentModuleScope instanceof RustModuleScope)) {
    throw new Error(
      `Expected an enclosing Rust module scope, but got ${currentScope.constructor.name}.`,
    );
  }
  const crateContext = useCrateContext();

  effect(() => {
    const target = getSymbol();
    if (!target) {
      return;
    }

    registerSymbolImport(
      target,
      currentScope,
      currentModuleScope,
      crateContext,
      { importOnly: true },
    );
  });
}

/**
 * Reactively register external crate requirements (crate dependency, package
 * rename, `extern crate`, crate-level features, owner features, and member
 * features) for an external crate member symbol (inherent method, field, or
 * trait method), independent of whether a `use` import is needed.
 *
 * @internal
 */
export function useRegisterExternalMemberDependency(
  getMember: () => RustOutputSymbol | undefined,
): void {
  const currentScope = useRustScope();
  const currentModuleScope = currentScope.enclosingModule;
  if (!(currentModuleScope instanceof RustModuleScope)) {
    throw new Error(
      `Expected an enclosing Rust module scope, but got ${currentScope.constructor.name}.`,
    );
  }

  effect(() => {
    const member = getMember();
    if (!member) {
      return;
    }

    const owner = member.ownerSymbol?.dealias();
    if (!(owner instanceof RustOutputSymbol)) {
      return;
    }

    const ownerScope = owner.scope as RustScopeBase | undefined;
    const memberCrate = ownerScope?.enclosingCrate;

    registerExternalCrateRequirements(
      currentModuleScope.enclosingCrate,
      memberCrate,
      owner,
      collectSymbolFeatures(member),
    );
  });
}

function findEnclosingScope(
  currentScope: RustScopeBase,
  predicate: (scope: RustScopeBase) => boolean,
): RustScopeBase | undefined {
  let cursor: RustScopeBase | undefined = currentScope;
  while (cursor) {
    if (predicate(cursor)) {
      return cursor;
    }
    cursor = cursor.parent as RustScopeBase | undefined;
  }
  return undefined;
}

function computePathDown(
  currentScope: RustScopeBase,
  targetScope: RustScopeBase | undefined,
): RustScopeBase[] {
  if (!targetScope) {
    return [];
  }

  const currentAncestors = new Set<RustScopeBase>();
  let cursor: RustScopeBase | undefined = currentScope;
  while (cursor) {
    currentAncestors.add(cursor);
    cursor = cursor.parent as RustScopeBase | undefined;
  }

  const pathDown: RustScopeBase[] = [];
  cursor = targetScope;
  while (cursor && !currentAncestors.has(cursor)) {
    pathDown.push(cursor);
    cursor = cursor.parent as RustScopeBase | undefined;
  }

  pathDown.reverse();
  return pathDown;
}

/**
 * Resolve a direct {@link RustOutputSymbol} reference in the current scope,
 * preserving member qualification (`self.` / `Self::`) inside `impl` and trait
 * `impl` scopes, enforcing lexical/member reachability, registering any
 * required `use` import (and external crate dependency), and returning
 * `[renderedChildren, resolvedSymbol]`.
 *
 * @internal
 */
export function refSymbol(
  getSymbol: () => RustOutputSymbol | undefined,
): () => [Children, RustOutputSymbol | undefined] {
  const currentScope = useRustScope();
  const currentModuleScope = currentScope.enclosingModule;
  if (!(currentModuleScope instanceof RustModuleScope)) {
    throw new Error(
      `Expected an enclosing Rust module scope, but got ${currentScope.constructor.name}.`,
    );
  }
  const crateContext = useCrateContext();

  return memo(() => {
    const target = getSymbol();
    if (!target) {
      return ["<unresolved symbol>", undefined];
    }

    if (target.isMemberSymbol) {
      const memberScope = findEnclosingScope(
        currentScope,
        (scope) =>
          scope.isMemberScope && scope.ownerSymbol === target.ownerSymbol,
      );
      if (!memberScope) {
        const ownerName = target.ownerSymbol?.name ?? "unknown";
        throw new Error(
          `Cannot reference member '${target.name}' of '${ownerName}' outside its member scope without memberRefkey().`,
        );
      }

      return [buildReferenceChildren(memberScope, target, target, []), target];
    }

    const targetScope = target.scope as RustScopeBase | undefined;
    const pathDown = computePathDown(currentScope, targetScope);
    validateSymbolReachable(pathDown, target);

    if (targetScope instanceof RustTraitImplScope) {
      return [buildReferenceChildren(targetScope, target, target, []), target];
    }

    const { localSymbol, qualifiedPrefix, useModuleImportLookup } =
      registerSymbolImport(
        target,
        currentScope,
        currentModuleScope,
        crateContext,
      );

    const renderedSymbol = localSymbol ?? target;
    return [
      buildReferenceChildren(
        undefined,
        target,
        renderedSymbol,
        [],
        qualifiedPrefix,
        useModuleImportLookup ? currentModuleScope : undefined,
      ),
      renderedSymbol,
    ];
  });
}

/**
 * Resolve a Rust refkey in the current scope, registering any required `use`
 * import (and external crate dependency) on the enclosing module/crate scope.
 *
 * Returns a reactive getter yielding `[renderedChildren, resolvedSymbol]`.
 */
export function ref(
  refkey: Refkey,
): () => [Children, RustOutputSymbol | undefined] {
  const currentScope = useRustScope();
  const currentModuleScope = currentScope.enclosingModule;
  if (!(currentModuleScope instanceof RustModuleScope)) {
    throw new Error(
      `Expected an enclosing Rust module scope, but got ${currentScope.constructor.name}.`,
    );
  }

  const resolveResult = resolve<RustScopeBase, RustOutputSymbol>(refkey, {
    memberResolver,
  });

  const crateContext = useCrateContext();

  return memo(() => {
    if (resolveResult.value === undefined) {
      return [unresolvedRefkey(refkey), undefined];
    }

    const result = resolveResult.value;
    const { symbol, lexicalDeclaration, commonScope, memberPath, pathDown } =
      result;

    validateSymbolReachable(pathDown, symbol);

    const declCrate = (lexicalDeclaration.scope as RustScopeBase | undefined)
      ?.enclosingCrate;
    const sameCrateMemberFeatures: string[] = [];
    const externalMemberFeaturesByCrate = new Map<RustCrateScope, string[]>();

    for (const member of memberPath) {
      const memberFeatures = collectSymbolFeatures(member);
      if (memberFeatures.length === 0) {
        continue;
      }
      const ownerScope = (
        member.ownerSymbol instanceof RustOutputSymbol
          ? member.ownerSymbol.scope
          : undefined
      ) as RustScopeBase | undefined;
      const memberCrate = ownerScope?.enclosingCrate;
      if (memberCrate instanceof RustCrateScope) {
        if (memberCrate === declCrate) {
          sameCrateMemberFeatures.push(...memberFeatures);
        } else {
          const list = externalMemberFeaturesByCrate.get(memberCrate) ?? [];
          list.push(...memberFeatures);
          externalMemberFeaturesByCrate.set(memberCrate, list);
        }
      }
    }

    const { localSymbol, qualifiedPrefix, useModuleImportLookup } =
      registerSymbolImport(
        lexicalDeclaration,
        currentScope,
        currentModuleScope,
        crateContext,
        { extraFeatures: sameCrateMemberFeatures },
      );

    for (const [memberCrate, features] of externalMemberFeaturesByCrate) {
      registerExternalCrateRequirements(
        currentModuleScope.enclosingCrate,
        memberCrate,
        undefined,
        features,
      );
    }

    const emittedSymbol =
      memberPath.length > 0 ? symbol : (localSymbol ?? symbol);

    return [
      buildReferenceChildren(
        commonScope,
        lexicalDeclaration,
        localSymbol ?? lexicalDeclaration,
        memberPath,
        qualifiedPrefix,
        useModuleImportLookup ? currentModuleScope : undefined,
      ),
      emittedSymbol,
    ];
  });
}

function findLexicalAliasForTarget(
  targetSymbol: RustOutputSymbol,
  spaceKeys: readonly ("types" | "values")[],
  currentScope: RustScopeBase,
  currentModuleScope: RustModuleScope,
): RustOutputSymbol | undefined {
  let cursor: RustScopeBase | undefined = currentScope;
  const targetDealiased = targetSymbol.dealias();
  const seenShadowNames = new Set<string>();

  while (cursor && cursor !== currentModuleScope) {
    for (const spaceKey of spaceKeys) {
      const space = cursor.spaceFor(spaceKey);
      if (!space) {
        continue;
      }
      for (const sym of space) {
        const rustSym = sym as RustOutputSymbol;
        if (
          rustSym.aliasTarget &&
          rustSym.dealias() === targetDealiased &&
          !seenShadowNames.has(rustSym.name)
        ) {
          return rustSym;
        }
      }
      for (const sym of space) {
        seenShadowNames.add(sym.name);
      }
    }
    cursor = cursor.parent as RustScopeBase | undefined;
  }

  return undefined;
}

function isShadowedInEnclosingScopes(
  name: string,
  spaceKeys: readonly ("types" | "values")[],
  currentScope: RustScopeBase,
  currentModuleScope: RustModuleScope,
  targetSymbol: RustOutputSymbol,
): boolean {
  let cursor: RustScopeBase | undefined = currentScope;

  while (cursor && cursor !== currentModuleScope) {
    for (const spaceKey of spaceKeys) {
      const space = cursor.spaceFor(spaceKey);
      if (space) {
        for (const sym of space) {
          if (sym !== targetSymbol && sym.name === name) {
            return true;
          }
        }
      }
    }
    cursor = cursor.parent as RustScopeBase | undefined;
  }

  return false;
}

function isPreludeNameShadowed(
  name: string,
  spaceKeys: readonly ("types" | "values")[],
  currentScope: RustScopeBase,
  currentModuleScope: RustModuleScope,
  targetSymbol: RustOutputSymbol,
): boolean {
  let cursor: RustScopeBase | undefined = currentScope;

  while (cursor) {
    for (const spaceKey of spaceKeys) {
      const space = cursor.spaceFor(spaceKey);
      if (space) {
        for (const sym of space) {
          if (sym !== targetSymbol && sym.name === name) {
            return true;
          }
        }
      }
    }
    if (cursor instanceof RustLexicalScope && cursor.hasExplicitUseName(name)) {
      return true;
    }
    if (cursor === currentModuleScope) {
      break;
    }
    cursor = cursor.parent as RustScopeBase | undefined;
  }

  return currentModuleScope.hasExplicitUseName(name);
}

/**
 * Validate that a resolved symbol is not nested inside an unreachable lexical,
 * generic, or trait-impl scope.
 *
 * @internal
 */
export function validateSymbolReachable(
  pathDown: RustScopeBase[],
  symbol: RustOutputSymbol,
): void {
  for (const scope of pathDown) {
    if (
      scope instanceof RustLexicalScope ||
      scope instanceof RustGenericScope ||
      scope instanceof RustTraitImplScope
    ) {
      throw new Error(
        `Cannot reference local symbol '${symbol.name}' outside its enclosing lexical scope.`,
      );
    }
  }
}

/**
 * Validate that a member symbol (`field`, `method`, etc.) owned by
 * `memberOwner` is visible from `refScope` under Rust visibility rules.
 *
 * @internal
 */
export function validateMemberVisibility(
  member: RustOutputSymbol,
  memberOwner: OutputSymbol | undefined,
  refScope: RustScopeBase | undefined,
): void {
  // Enum variants and trait items inherit their enclosing type's visibility.
  const inheritsOwnerVisibility =
    member.symbolKind === "variant" ||
    (memberOwner instanceof NamedTypeSymbol &&
      memberOwner.typeKind === "trait");

  if (inheritsOwnerVisibility || !(memberOwner instanceof RustOutputSymbol)) {
    return;
  }

  const ownerScope = memberOwner.scope as RustScopeBase | undefined;
  const ownerModule = ownerScope?.enclosingModule;
  const ownerCrate = ownerScope?.enclosingCrate;
  const refModule = refScope?.enclosingModule;
  const refCrate = refScope?.enclosingCrate;

  if (
    ownerModule instanceof RustModuleScope &&
    refModule instanceof RustModuleScope &&
    ownerModule !== refModule
  ) {
    const isExternalCrate =
      ownerCrate instanceof RustCrateScope && ownerCrate !== refCrate;
    const visible = isVisibleFrom(
      member.visibility,
      ownerModule,
      refModule,
      !isExternalCrate,
      ownerCrate instanceof RustCrateScope ? ownerCrate.builtin : false,
    );

    if (!visible) {
      throw new Error(
        `Cannot access private or restricted member '${member.name}' of '${memberOwner.name}' from module '${refModule.name}'.`,
      );
    }
  }
}

/**
 * Rust member resolver enforcing member ownership, value-level receivers for
 * struct fields, and cross-module member visibility.
 *
 * @internal
 */
export const memberResolver: MemberResolver<RustScopeBase, RustOutputSymbol> =
  function (
    owner: RustOutputSymbol,
    member: RustOutputSymbol,
    context: MemberResolutionContext<RustScopeBase>,
  ) {
    if (context.isMemberAccess) {
      if (!member.isMemberSymbol) {
        throw new Error(`${member.name} is not a member symbol.`);
      }

      const memberOwner = resolveEffectiveOwner(owner);
      if (member.ownerSymbol !== memberOwner) {
        throw new Error(`${member.name} is not a member of ${owner.name}.`);
      }

      // Struct fields require a value/instance receiver, never a bare type.
      if (member.symbolKind === "field" && isTypePosition(owner)) {
        throw new Error(
          `Cannot access field '${member.name}' on type '${owner.name}' without an instance value.`,
        );
      }

      validateMemberVisibility(
        member,
        memberOwner,
        context.referencePath[context.referencePath.length - 1],
      );
    } else {
      const inOwnerMemberScope = context.referencePath.some(
        (scope) => scope.isMemberScope && scope.ownerSymbol === owner,
      );
      if (inOwnerMemberScope) {
        return;
      }

      // Associated items (associated functions, enum variants, associated
      // constants/types) may be referenced directly as `Type::item` outside
      // their member scope (e.g., `{std.collections.HashMap.new}` or
      // `{std.option.Option.Some}`), subject to member visibility.
      if (!member.isInstanceMemberSymbol) {
        const memberOwner = resolveEffectiveOwner(owner);
        validateMemberVisibility(
          member,
          memberOwner,
          context.referencePath[context.referencePath.length - 1],
        );
        return;
      }

      throw new Error(
        `Cannot reference member '${member.name}' of '${owner.name}' outside its member scope without memberRefkey().`,
      );
    }
  };

interface SymbolNameProps {
  symbol: RustOutputSymbol;
  importModuleScope?: RustModuleScope;
  importTarget?: RustOutputSymbol;
}

function SymbolName(props: SymbolNameProps): Children {
  return memo(() => {
    const active =
      props.importModuleScope && props.importTarget
        ? (props.importModuleScope.importedSymbols.get(props.importTarget) ??
          props.symbol)
        : props.symbol;
    return active.name;
  });
}

function buildReferenceChildren(
  commonScope: RustScopeBase | undefined,
  lexicalDeclaration: RustOutputSymbol,
  renderedDeclaration: RustOutputSymbol,
  memberPath: RustOutputSymbol[],
  qualifiedPreludePrefix?: string,
  importModuleScope?: RustModuleScope,
): Children {
  let base: Children;

  if (qualifiedPreludePrefix !== undefined) {
    base = (
      <>
        {qualifiedPreludePrefix}::
        <SymbolName symbol={renderedDeclaration} />
      </>
    );
  } else if (
    renderedDeclaration.symbolKind === "type-parameter" ||
    renderedDeclaration.symbolKind === "lifetime"
  ) {
    base = <SymbolName symbol={renderedDeclaration} />;
  } else if (commonScope && commonScope.isMemberScope) {
    if (renderedDeclaration.isInstanceMemberSymbol) {
      base = (
        <>
          self.
          <SymbolName symbol={renderedDeclaration} />
        </>
      );
    } else {
      base = (
        <>
          Self::
          <SymbolName symbol={renderedDeclaration} />
        </>
      );
    }
  } else if (
    commonScope instanceof RustTraitImplScope &&
    (renderedDeclaration.symbolKind === "method" ||
      renderedDeclaration.symbolKind === "associated-type" ||
      renderedDeclaration.symbolKind === "const")
  ) {
    if (renderedDeclaration.isInstanceMemberSymbol) {
      base = (
        <>
          self.
          <SymbolName symbol={renderedDeclaration} />
        </>
      );
    } else {
      base = (
        <>
          Self::
          <SymbolName symbol={renderedDeclaration} />
        </>
      );
    }
  } else {
    base = (
      <SymbolName
        symbol={renderedDeclaration}
        importModuleScope={importModuleScope}
        importTarget={importModuleScope ? lexicalDeclaration : undefined}
      />
    );
  }

  const indexedMembers = memberPath.map((member, index) => ({
    member,
    prev: index === 0 ? lexicalDeclaration : memberPath[index - 1],
  }));

  return (
    <>
      {base}
      <For each={indexedMembers} joiner="">
        {(entry) => (
          <>
            {isTypePosition(entry.prev)
              ? "::"
              : entry.member.isInstanceMemberSymbol
                ? "."
                : "::"}
            <SymbolName symbol={entry.member} />
          </>
        )}
      </For>
    </>
  );
}

function getModuleChain(scope: RustScopeBase | undefined): RustModuleScope[] {
  const chain: RustModuleScope[] = [];
  let current: RustScopeBase | undefined = scope?.enclosingModule;

  while (current && !(current instanceof RustCrateScope)) {
    if (current instanceof RustModuleScope) {
      chain.push(current);
    }
    current = current.parent as RustScopeBase | undefined;
  }

  chain.reverse();
  return chain;
}

/**
 * Verify that every module along the path to `targetModule` (from the common
 * ancestor for same-crate references, or from the crate root for cross-crate
 * references) is visible from `currentModule`.
 *
 * @internal
 */
export function checkAncestorModuleVisibility(
  targetModule: RustModuleScope | undefined,
  currentModule: RustModuleScope,
  sameCrate: boolean,
  targetIsBuiltinCrate = false,
): { visible: boolean; blockedModule?: RustModuleScope } {
  const targetChain = getModuleChain(targetModule);
  if (targetChain.length === 0) {
    return { visible: true };
  }

  let startIndex = 0;
  if (sameCrate) {
    const currentChain = getModuleChain(currentModule);
    while (
      startIndex < targetChain.length &&
      startIndex < currentChain.length &&
      targetChain[startIndex] === currentChain[startIndex]
    ) {
      startIndex++;
    }
  }

  for (let i = startIndex; i < targetChain.length; i++) {
    const mod = targetChain[i];
    const declaringParent = mod.parent;
    if (
      !isVisibleFrom(
        mod.visibility,
        declaringParent,
        currentModule,
        sameCrate,
        targetIsBuiltinCrate,
      )
    ) {
      return { visible: false, blockedModule: mod };
    }
  }

  return { visible: true };
}

/**
 * Determine whether a Rust item with `visibility` declared in `targetModule`
 * is visible from `currentModule`.
 *
 * @internal
 */
export function isVisibleFrom(
  visibility: RustVisibility,
  targetModule: RustModuleScope | undefined,
  currentModule: RustModuleScope,
  sameCrate: boolean,
  targetIsBuiltinCrate = false,
): boolean {
  if (!sameCrate) {
    if (visibility === "pub") {
      return true;
    }
    return targetIsBuiltinCrate && visibility === undefined;
  }

  if (visibility === "pub" || visibility === "pub(crate)") {
    return true;
  }

  const declSegments = getEscapedModulePathSegments(targetModule);
  const refSegments = getEscapedModulePathSegments(currentModule);

  if (visibility === undefined) {
    return isSameOrDescendant(refSegments, declSegments);
  }

  if (visibility === "pub(super)") {
    const parentSegments = declSegments.slice(0, -1);
    return isSameOrDescendant(refSegments, parentSegments);
  }

  if (visibility.startsWith("pub(in ") && visibility.endsWith(")")) {
    const rawPath = visibility.slice("pub(in ".length, -1).trim();
    const allowedSegments = parseVisibilityPathSegments(rawPath, declSegments);
    return isSameOrDescendant(refSegments, allowedSegments);
  }

  return false;
}

interface VisibilityRegion {
  allCrates: boolean;
  segments: string[];
}

function visibilityToRegion(
  visibility: RustVisibility,
  declaringModule: RustModuleScope | undefined,
): VisibilityRegion {
  if (visibility === "pub") {
    return { allCrates: true, segments: [] };
  }
  if (visibility === "pub(crate)") {
    return { allCrates: false, segments: [] };
  }
  const declSegments = getEscapedModulePathSegments(declaringModule);
  if (visibility === undefined) {
    return { allCrates: false, segments: declSegments };
  }
  if (visibility === "pub(super)") {
    return { allCrates: false, segments: declSegments.slice(0, -1) };
  }
  if (visibility.startsWith("pub(in ") && visibility.endsWith(")")) {
    const rawPath = visibility.slice("pub(in ".length, -1).trim();
    return {
      allCrates: false,
      segments: parseVisibilityPathSegments(rawPath, declSegments),
    };
  }
  return { allCrates: false, segments: declSegments };
}

/**
 * Verify Rust E0365: a re-export's visibility (`reexportVisibility` in
 * `reexportModule`) must not be wider than the target item's visibility
 * (`targetVisibility` in `targetModule`).
 *
 * @internal
 */
export function isVisibilityAtMost(
  reexportVisibility: RustVisibility,
  reexportModule: RustModuleScope,
  targetVisibility: RustVisibility,
  targetModule: RustModuleScope | undefined,
  sameCrate: boolean,
): boolean {
  if (!sameCrate) {
    // External items are already verified `pub`, which is >= every visibility.
    return true;
  }

  const targetRegion = visibilityToRegion(targetVisibility, targetModule);
  if (targetRegion.allCrates) {
    return true;
  }

  const reexportRegion = visibilityToRegion(reexportVisibility, reexportModule);
  if (reexportRegion.allCrates) {
    return false;
  }

  return isSameOrDescendant(reexportRegion.segments, targetRegion.segments);
}

/**
 * Parse a `pub(in <path>)` target path into crate-relative escaped Rust module
 * identifier segments relative to `declSegments`.
 *
 * @internal
 */
export function parseVisibilityPathSegments(
  rawPath: string,
  declSegments: readonly string[],
): string[] {
  const normalize = (segment: string) => escapeRustIdentifier(segment);

  if (rawPath === "crate") {
    return [];
  }
  if (rawPath.startsWith("crate::")) {
    return rawPath
      .slice("crate::".length)
      .split("::")
      .filter((segment) => segment.length > 0)
      .map(normalize);
  }
  if (rawPath === "self") {
    return [...declSegments];
  }
  if (rawPath.startsWith("self::")) {
    return [
      ...declSegments,
      ...rawPath
        .slice("self::".length)
        .split("::")
        .filter((segment) => segment.length > 0)
        .map(normalize),
    ];
  }
  if (rawPath === "super" || rawPath.startsWith("super::")) {
    const parts = rawPath.split("::").filter((segment) => segment.length > 0);
    let superCount = 0;
    while (superCount < parts.length && parts[superCount] === "super") {
      superCount++;
    }
    const base = declSegments.slice(
      0,
      Math.max(0, declSegments.length - superCount),
    );
    return [...base, ...parts.slice(superCount).map(normalize)];
  }
  return rawPath
    .split("::")
    .filter((segment) => segment.length > 0)
    .map(normalize);
}

/**
 * Check whether `candidate` is the same module path as `ancestor` or a
 * descendant of `ancestor`.
 *
 * @internal
 */
export function isSameOrDescendant(
  candidate: readonly string[],
  ancestor: readonly string[],
): boolean {
  if (candidate.length < ancestor.length) {
    return false;
  }
  for (let i = 0; i < ancestor.length; i++) {
    if (candidate[i] !== ancestor[i]) {
      return false;
    }
  }
  return true;
}

function arraysEqual(
  left: readonly string[],
  right: readonly string[],
): boolean {
  if (left.length !== right.length) {
    return false;
  }
  for (let i = 0; i < left.length; i++) {
    if (left[i] !== right[i]) {
      return false;
    }
  }
  return true;
}

/**
 * Return the full crate-relative raw module path segments for a Rust scope by
 * walking its ancestor `RustModuleScope` chain up to the enclosing crate.
 *
 * @internal
 */
export function getModulePathSegments(
  scope: RustScopeBase | undefined,
): string[] {
  const moduleChain = getModuleChain(scope);

  const segments: string[] = [];
  for (const modScope of moduleChain) {
    const modSegments =
      modScope.moduleSegments ?? moduleNameSegments(modScope.name);
    segments.push(...modSegments);
  }

  return segments;
}

/**
 * Return the full crate-relative escaped Rust module identifier segments for a
 * Rust scope by walking its ancestor `RustModuleScope` chain up to the
 * enclosing crate.
 *
 * @internal
 */
export function getEscapedModulePathSegments(
  scope: RustScopeBase | undefined,
): string[] {
  return getModulePathSegments(scope).map((segment) =>
    escapeRustIdentifier(segment),
  );
}

/**
 * Build a full escaped Rust module path (`prefix::a::r#type`) from `scope`'s
 * complete crate-relative module ancestor chain.
 *
 * @internal
 */
export function buildModulePath(
  prefix: string,
  scope: RustScopeBase | undefined,
): string {
  const segments = getEscapedModulePathSegments(scope);
  return [prefix, ...segments].join("::");
}

/**
 * Compute the full escaped `crate::...` module path targeted by a resolved
 * refkey, used for `pub(in ...)` visibility targets.
 *
 * @internal
 */
export function resolveRefkeyModulePath(
  result: ResolutionResult<RustScopeBase, RustOutputSymbol>,
): string {
  const decl = result.lexicalDeclaration;
  const declScope = decl.scope as RustScopeBase | undefined;

  if (decl.symbolKind === "module") {
    const parentSegments = getModulePathSegments(declScope).map((s) =>
      escapeRustIdentifier(s),
    );
    const modSegments = moduleNameSegments(decl.name).map((s) =>
      escapeRustIdentifier(s),
    );
    return ["crate", ...parentSegments, ...modSegments].join("::");
  }

  return buildModulePath("crate", declScope?.enclosingModule);
}

/**
 * Split and normalize a module scope name or source file path into Rust module
 * segments. Only discards a terminal root filename (`lib.rs`, `main.rs`,
 * `mod.rs`) before stripping `.rs`, preserving directory modules named `"lib"`,
 * `"mod"`, or `"main"`.
 *
 * @internal
 */
export function moduleNameSegments(modulePath: string): string[] {
  const rawSegments = modulePath
    .split("/")
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0 && segment !== ".");

  if (rawSegments.length === 0) {
    return [];
  }

  const last = rawSegments[rawSegments.length - 1];
  if (last === "lib.rs" || last === "main.rs" || last === "mod.rs") {
    rawSegments.pop();
  } else if (last.endsWith(".rs")) {
    rawSegments[rawSegments.length - 1] = last.slice(0, -3);
  }

  return rawSegments;
}
