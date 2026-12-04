import {
  For,
  memo,
  onCleanup,
  resolve,
  unresolvedRefkey,
  untrack,
  type Children,
  type MemberResolutionContext,
  type MemberResolver,
  type Refkey,
  type ResolutionResult,
} from "@alloy-js/core";

import { isPreludeItem } from "../builtins/prelude.js";
import { useCrateContext } from "../context/crate-context.jsx";
import { useRustScope } from "../scopes/contexts.js";
import { RustCrateScope } from "../scopes/rust-crate-scope.js";
import { RustLexicalScope } from "../scopes/rust-lexical-scope.js";
import { RustModuleScope } from "../scopes/rust-module-scope.js";
import type { RustScopeBase } from "../scopes/rust-scope.js";
import { NamedTypeSymbol } from "./named-type-symbol.js";
import { RustOutputSymbol, type RustVisibility } from "./rust-output-symbol.js";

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
    // `alloc::vec::Vec`, and local shadows still generate `use` imports and
    // Cargo dependencies).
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

    if (!skipPreludeImport) {
      if (isExternalCrate) {
        if (
          !isVisibleFrom(
            lexicalDeclaration.visibility,
            targetModule instanceof RustModuleScope ? targetModule : undefined,
            currentModuleScope,
            false,
            targetCrate.builtin,
          )
        ) {
          throw new Error(
            `Cannot reference non-public symbol '${declarationName}' from external crate '${targetCrate.name}'.`,
          );
        }

        const externalCratePath = buildModulePath(
          targetCrate.name,
          targetModule instanceof RustModuleScope ? targetModule : undefined,
        );
        localSymbol = untrack(() =>
          currentModuleScope.addUse(externalCratePath, lexicalDeclaration),
        );
        onCleanup(() => currentModuleScope.removeUse(lexicalDeclaration));

        if (sourceCrate instanceof RustCrateScope && !targetCrate.builtin) {
          sourceCrate.addDependency(
            targetCrate.name,
            targetCrate.version ?? "*",
          );
        }
      } else if (
        isSameCrate &&
        ((targetModule instanceof RustModuleScope &&
          targetModule !== currentModuleScope) ||
          declarationScope instanceof RustCrateScope)
      ) {
        const currentSegments = getModulePathSegments(currentModuleScope);
        const resolvedTargetModule =
          targetModule instanceof RustModuleScope ? targetModule : undefined;

        if (
          !isVisibleFrom(
            lexicalDeclaration.visibility,
            resolvedTargetModule,
            currentModuleScope,
            true,
            false,
          )
        ) {
          throw new Error(
            `Cannot reference private or restricted symbol '${declarationName}' from module '${currentModuleScope.name}'.`,
          );
        }

        if (!arraysEqual(targetSegments, currentSegments)) {
          const sameCratePath = buildModulePath("crate", resolvedTargetModule);
          localSymbol = untrack(() =>
            currentModuleScope.addUse(sameCratePath, lexicalDeclaration),
          );
          onCleanup(() => currentModuleScope.removeUse(lexicalDeclaration));
        }
      }
    }

    const emittedSymbol =
      memberPath.length > 0 ? symbol : (localSymbol ?? symbol);

    return [
      buildReferenceChildren(
        commonScope,
        localSymbol ?? lexicalDeclaration,
        memberPath,
      ),
      emittedSymbol,
    ];
  });
}

function validateSymbolReachable(
  pathDown: RustScopeBase[],
  symbol: RustOutputSymbol,
): void {
  for (const scope of pathDown) {
    if (scope instanceof RustLexicalScope) {
      throw new Error(
        `Cannot reference local symbol '${symbol.name}' outside its enclosing lexical scope.`,
      );
    }
  }
}

function checkMemberVisibility(
  memberOwner: RustOutputSymbol,
  member: RustOutputSymbol,
  context: MemberResolutionContext<RustScopeBase>,
): void {
  // Enum variants and trait items inherit their enclosing type's visibility.
  const inheritsOwnerVisibility =
    member.symbolKind === "variant" ||
    (memberOwner instanceof NamedTypeSymbol &&
      memberOwner.typeKind === "trait");

  if (inheritsOwnerVisibility) {
    return;
  }

  const ownerScope = memberOwner.scope as RustScopeBase | undefined;
  const ownerModule = ownerScope?.enclosingModule;
  const ownerCrate = ownerScope?.enclosingCrate;
  const refScope = context.referencePath[context.referencePath.length - 1];
  const refModule = refScope?.enclosingModule;
  const refCrate = refScope?.enclosingCrate;

  const hasOwnerContainer =
    ownerModule instanceof RustModuleScope ||
    ownerScope instanceof RustCrateScope;

  if (
    hasOwnerContainer &&
    refModule instanceof RustModuleScope &&
    ownerModule !== refModule
  ) {
    const isExternalCrate =
      ownerCrate instanceof RustCrateScope && ownerCrate !== refCrate;
    const visible = isVisibleFrom(
      member.visibility,
      ownerModule instanceof RustModuleScope ? ownerModule : undefined,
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

const memberResolver: MemberResolver<RustScopeBase, RustOutputSymbol> =
  function (
    owner: RustOutputSymbol,
    member: RustOutputSymbol,
    context: MemberResolutionContext<RustScopeBase>,
  ) {
    if (context.isMemberAccess) {
      if (!member.isMemberSymbol) {
        throw new Error(`${member.name} is not a member symbol.`);
      }

      const memberOwner = owner.hasTypeSymbol ? owner.type : owner.dealias();
      if (member.ownerSymbol !== memberOwner) {
        throw new Error(`${member.name} is not a member of ${owner.name}.`);
      }

      if (memberOwner instanceof RustOutputSymbol) {
        checkMemberVisibility(memberOwner, member, context);
      }
    } else {
      const inOwnerMemberScope = context.referencePath.some(
        (scope) => scope.isMemberScope && scope.ownerSymbol === owner,
      );
      if (inOwnerMemberScope) {
        return;
      }

      // Associated items (associated functions, variants, associated consts/types)
      // may be referenced directly as `Type::item` outside their member scope
      // (e.g. `{std.collections.HashMap.new}`), subject to member visibility.
      if (!member.isInstanceMemberSymbol) {
        const memberOwner = owner.hasTypeSymbol ? owner.type : owner.dealias();
        if (memberOwner instanceof RustOutputSymbol) {
          checkMemberVisibility(memberOwner, member, context);
        }
        return;
      }

      throw new Error(
        `Cannot reference member '${member.name}' of '${owner.name}' outside its member scope without memberRefkey().`,
      );
    }
  };

interface SymbolNameProps {
  symbol: RustOutputSymbol;
}

function SymbolName(props: SymbolNameProps): Children {
  return <>{props.symbol.name}</>;
}

function buildReferenceChildren(
  commonScope: RustScopeBase | undefined,
  renderedDeclaration: RustOutputSymbol,
  memberPath: RustOutputSymbol[],
): Children {
  const isBareGenericParam =
    renderedDeclaration.symbolKind === "type-parameter" ||
    renderedDeclaration.symbolKind === "lifetime";

  const base =
    commonScope && commonScope.isMemberScope && !isBareGenericParam ? (
      renderedDeclaration.isInstanceMemberSymbol ? (
        <>
          self.
          <SymbolName symbol={renderedDeclaration} />
        </>
      ) : (
        <>
          <SymbolName symbol={commonScope.ownerSymbol!} />
          ::
          <SymbolName symbol={renderedDeclaration} />
        </>
      )
    ) : (
      <SymbolName symbol={renderedDeclaration} />
    );

  return (
    <>
      {base}
      <For each={memberPath} joiner="">
        {(member) => (
          <>
            {member.isInstanceMemberSymbol ? "." : "::"}
            <SymbolName symbol={member} />
          </>
        )}
      </For>
    </>
  );
}

/**
 * Determine whether a Rust item with `visibility` declared in `targetModule`
 * is visible from `currentModule`.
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

  const declSegments = getModulePathSegments(targetModule);
  const refSegments = getModulePathSegments(currentModule);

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

function parseVisibilityPathSegments(
  rawPath: string,
  declSegments: string[],
): string[] {
  if (rawPath === "crate") {
    return [];
  }
  if (rawPath.startsWith("crate::")) {
    return rawPath
      .slice("crate::".length)
      .split("::")
      .filter((segment) => segment.length > 0);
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
        .filter((segment) => segment.length > 0),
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
    return [...base, ...parts.slice(superCount)];
  }
  return rawPath.split("::").filter((segment) => segment.length > 0);
}

function isSameOrDescendant(candidate: string[], ancestor: string[]): boolean {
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

function arraysEqual(left: string[], right: string[]): boolean {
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
 * Return the full crate-relative module path segments for a Rust scope by
 * walking its ancestor `RustModuleScope` chain up to the enclosing crate.
 */
export function getModulePathSegments(
  scope: RustScopeBase | undefined,
): string[] {
  const moduleChain: RustModuleScope[] = [];
  let current: RustScopeBase | undefined = scope?.enclosingModule;

  while (current && !(current instanceof RustCrateScope)) {
    if (current instanceof RustModuleScope) {
      moduleChain.push(current);
    }
    current = current.parent as RustScopeBase | undefined;
  }

  moduleChain.reverse();

  const segments: string[] = [];
  for (const modScope of moduleChain) {
    const modSegments =
      modScope.moduleSegments ?? moduleNameSegments(modScope.name);
    segments.push(...modSegments);
  }

  return segments;
}

/**
 * Build a full Rust module path (`prefix::a::b`) from `scope`'s complete
 * crate-relative module ancestor chain.
 */
export function buildModulePath(
  prefix: string,
  scope: RustScopeBase | undefined,
): string {
  const segments = getModulePathSegments(scope);
  return [prefix, ...segments].join("::");
}

/**
 * Build a Rust `use` path from an ordered list of scopes (such as
 * `ResolutionResult.fullSymbolPath`).
 */
export function buildUsePath(prefix: string, scopes: RustScopeBase[]): string {
  const moduleSegments: string[] = [];

  for (const scope of scopes) {
    if (scope instanceof RustModuleScope) {
      const modSegments =
        scope.moduleSegments ?? moduleNameSegments(scope.name);
      moduleSegments.push(...modSegments);
    }
  }

  return [prefix, ...moduleSegments].join("::");
}

/**
 * Compute the full `crate::...` module path targeted by a resolved refkey,
 * used for `pub(in ...)` visibility targets.
 */
export function resolveRefkeyModulePath(
  result: ResolutionResult<RustScopeBase, RustOutputSymbol>,
): string {
  const decl = result.lexicalDeclaration;
  const declScope = decl.scope as RustScopeBase | undefined;

  if (decl.symbolKind === "module") {
    const parentSegments = getModulePathSegments(declScope);
    const modSegments = moduleNameSegments(decl.name);
    return ["crate", ...parentSegments, ...modSegments].join("::");
  }

  return buildModulePath("crate", declScope?.enclosingModule);
}

/**
 * Split and normalize a module scope name or source file path into Rust module
 * identifier segments, stripping `.rs` extensions and module-root filenames
 * (`lib`, `main`, `mod`).
 */
export function moduleNameSegments(moduleName: string): string[] {
  return moduleName
    .split("/")
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0)
    .map((segment) =>
      segment.endsWith(".rs") ? segment.slice(0, -3) : segment,
    )
    .filter(
      (segment) => segment !== "mod" && segment !== "lib" && segment !== "main",
    );
}
