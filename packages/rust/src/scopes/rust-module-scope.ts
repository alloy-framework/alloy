import {
  createScope,
  createSymbol,
  shallowReactive,
  track,
  TrackOpTypes,
  trigger,
  TriggerOpTypes,
  watch,
  type Children,
  type OutputScopeOptions,
  type OutputSpace,
  type Refkey,
} from "@alloy-js/core";

import type { RustVisibilityProps } from "../components/visibility.jsx";
import { RUST_USE_IMPORT_METADATA } from "../name-conflict-resolver.js";
import { escapeRustIdentifier, isNonRawRustKeyword } from "../name-policy.js";
import { NamedTypeSymbol } from "../symbols/named-type-symbol.js";
import {
  RustOutputSymbol,
  type RustSymbolKind,
  type RustVisibility,
} from "../symbols/rust-output-symbol.js";
import { RustScopeBase } from "./rust-scope.js";

/**
 * Metadata for a child module (`mod foo;`) registered under a crate or module
 * scope.
 */
export interface RustChildModuleDeclaration extends RustVisibilityProps {
  /**
   * Raw module name (without `.rs` extension). Escaped when rendered in `mod`.
   */
  name: string;

  /**
   * Optional `#[path = "..."]` target required when `name` is a non-raw Rust
   * keyword (`self`, `Self`, `super`, `crate`) whose identifier is suffixed
   * (e.g., `#[path = "self.rs"] mod self_;`).
   */
  pathAttribute?: string;

  /**
   * Optional attributes (e.g., `#[cfg(test)]`) rendered above the `mod` item.
   */
  attributes?: Children[];
}

/**
 * Metadata for a child module declared within a {@link RustModuleScope}.
 */
export type RustModuleDeclaration = RustChildModuleDeclaration;

/**
 * Pair linking a local `use`-import alias symbol in a module scope to the
 * original target symbol it imports.
 */
export interface RustImportedSymbol {
  /**
   * Local alias symbol registered in this module's declaration space. Its
   * `name` reflects any conflict-resolution alias (e.g., `Config_2`).
   */
  local: RustOutputSymbol;

  /**
   * The original target symbol declared in the imported module.
   */
  target: RustOutputSymbol;
}

interface UseImportEntry {
  record: RustImportedSymbol;
  path: string | undefined;
  autoRefCount: number;
  explicitRefCount: number;
  explicitAlias: string | undefined;
  stopWatch: () => void;
}

interface ChildModuleRegistration {
  kind: "file" | "directory";
  pub?: RustVisibilityProps["pub"];
  attributes?: Children[];
  refkeys: Refkey[];
}

interface ChildModuleState {
  rawName: string;
  scope: RustModuleScope;
  symbol: RustOutputSymbol;
  registrations: Set<ChildModuleRegistration>;
}

/**
 * Result returned by {@link RustModuleScope.acquireChildModule}.
 */
export interface AcquiredChildModule {
  /**
   * The shared child {@link RustModuleScope} for this logical module.
   */
  scope: RustModuleScope;

  /**
   * The child module's {@link RustOutputSymbol} in the parent's `types` space.
   */
  symbol: RustOutputSymbol;

  /**
   * Update this registration's reactive props (`pub`, `attributes`, `refkey`).
   */
  update: (options: {
    pub?: RustVisibilityProps["pub"];
    attributes?: Children[];
    refkey?: Refkey | Refkey[];
  }) => void;

  /**
   * Release this registration on unmount. When the last registration is
   * released, the child `mod` entry and module symbol are cleaned up.
   */
  release: () => void;
}

const TYPE_NAMESPACE_KINDS = new Set<RustSymbolKind>([
  "struct",
  "enum",
  "trait",
  "type-alias",
  "module",
]);

/**
 * Determine which declaration space(s) (`types`, `values`, or both for unit
 * and tuple structs) a Rust symbol occupies inside a {@link RustModuleScope}.
 *
 * @internal
 */
export function getModuleSpacesForSymbol(
  moduleScope: RustModuleScope,
  symbol: RustOutputSymbol,
): OutputSpace[] {
  const dealiasSym = symbol.dealias();
  const hasValueCtor =
    (dealiasSym instanceof NamedTypeSymbol && dealiasSym.hasValueConstructor) ||
    (symbol.spaces.some((s) => s.key === "types") &&
      symbol.spaces.some((s) => s.key === "values"));

  if (hasValueCtor) {
    return [moduleScope.types, moduleScope.values];
  }

  if (
    TYPE_NAMESPACE_KINDS.has(symbol.symbolKind) ||
    symbol.spaces.some((space) => space.key === "types")
  ) {
    return [moduleScope.types];
  }

  return [moduleScope.values];
}

/**
 * Options for constructing a {@link RustModuleScope}.
 */
export interface RustModuleScopeOptions extends OutputScopeOptions {
  /**
   * Explicit Rust module path segments contributed by this scope (e.g.,
   * `["models"]` for `models.rs` or `[]` for `lib.rs`). When omitted, segments
   * are derived from the scope `name`.
   */
  moduleSegments?: readonly string[];

  /**
   * Visibility of this module within its parent module (`undefined` for private).
   */
  visibility?: RustVisibility;
}

/**
 * Scope representing a logical Rust module (a crate root, a `ModuleDirectory`,
 * a standalone `.rs` file, or a paired `api.rs` + `api/` directory).
 *
 * Manages the module's `types` and `values` declaration spaces, child `mod`
 * declarations, reactive module visibility, and `use` imports with local alias
 * tracking for conflict resolution.
 */
export class RustModuleScope extends RustScopeBase {
  public static readonly declarationSpaces: readonly string[] = [
    "types",
    "values",
  ];

  #moduleSegments: readonly string[] | undefined;
  #visibility: RustVisibility;
  #imports = shallowReactive<Map<string, Set<RustImportedSymbol>>>(new Map());
  #importedSymbols = shallowReactive<Map<RustOutputSymbol, RustOutputSymbol>>(
    new Map(),
  );
  #importEntries = new Map<RustOutputSymbol, UseImportEntry>();
  #explicitUseCounts = shallowReactive<Map<string, number>>(new Map());
  #childModules = shallowReactive<Map<string, RustModuleDeclaration>>(
    new Map(),
  );
  #childModuleStates = new Map<string, ChildModuleState>();

  constructor(
    name: string,
    parent: RustModuleScope | undefined,
    options?: RustModuleScopeOptions,
  ) {
    const { moduleSegments, visibility, ...scopeOptions } = options ?? {};
    super(name, parent, scopeOptions);
    this.#moduleSegments = moduleSegments ? [...moduleSegments] : undefined;
    this.#visibility = visibility;
  }

  override get parent(): RustModuleScope | undefined {
    return super.parent as RustModuleScope | undefined;
  }

  override set parent(value: RustModuleScope | undefined) {
    super.parent = value;
  }

  override get enclosingModule(): RustModuleScope {
    return this;
  }

  /**
   * Explicit module path segments for this scope, if supplied at construction.
   */
  get moduleSegments(): readonly string[] | undefined {
    return this.#moduleSegments;
  }

  /**
   * Visibility of this module within its parent module (`pub`, `pub(crate)`,
   * `pub(super)`, `pub(in ...)`, or `undefined` for private).
   *
   * @reactive
   */
  get visibility(): RustVisibility {
    track(this, TrackOpTypes.GET, "visibility");
    return this.#visibility;
  }

  set visibility(value: RustVisibility) {
    const old = this.#visibility;
    if (old === value) {
      return;
    }

    this.#visibility = value;
    trigger(this, TriggerOpTypes.SET, "visibility", value, old);
  }

  /**
   * Reactive map from Rust module path (e.g., `"crate::models"`) to the set of
   * imported symbol records from that path.
   */
  get imports(): Map<string, Set<RustImportedSymbol>> {
    return this.#imports;
  }

  /**
   * Reactive map from imported target symbol to its local alias symbol in this
   * module scope.
   */
  get importedSymbols(): Map<RustOutputSymbol, RustOutputSymbol> {
    return this.#importedSymbols;
  }

  /**
   * Register an automatic `use` import for `targetSymbol` from `path` in this
   * module scope.
   *
   * Creates a local alias symbol in the matching declaration space(s) (`types`,
   * `values`, or both for unit/tuple structs) so name conflict resolution can
   * automatically alias collisions (`use path::Sym as Sym_2;`). If an explicit
   * `<UseStatement refkey={...} />` already imports `targetSymbol`, reuses
   * that binding without adding a duplicate entry to {@link imports}.
   */
  addUse(path: string, targetSymbol: RustOutputSymbol): RustOutputSymbol {
    const existing = this.#importEntries.get(targetSymbol);
    if (existing) {
      existing.autoRefCount++;
      existing.path ??= path;
      if (existing.explicitRefCount === 0) {
        this.#addImportRecord(existing.path, existing.record);
      }
      return existing.record.local;
    }

    const entry = this.#createImportEntry(targetSymbol, path, undefined);
    entry.autoRefCount = 1;
    this.#addImportRecord(path, entry.record);
    return entry.record.local;
  }

  /**
   * Decrement the automatic reference count for a `use` import previously
   * registered via {@link RustModuleScope.addUse | addUse}. When no automatic
   * or explicit references remain, deletes the local alias symbol so surviving
   * symbols can reclaim their unaliased names.
   */
  removeUse(targetSymbol: RustOutputSymbol): void {
    const entry = this.#importEntries.get(targetSymbol);
    if (!entry) {
      return;
    }

    if (entry.autoRefCount > 0) {
      entry.autoRefCount--;
    }

    if (entry.autoRefCount === 0 && entry.explicitRefCount === 0) {
      this.#teardownImportEntry(targetSymbol, entry);
    }
  }

  /**
   * Register an explicit (manual) `<UseStatement refkey={...} />` binding in
   * this module scope so subsequent `ref()` calls reuse it instead of emitting
   * a duplicate automatic `use` statement in `<UseStatements />`.
   *
   * @internal
   */
  addExplicitUse(
    targetSymbol: RustOutputSymbol,
    alias?: string,
  ): RustOutputSymbol {
    const existing = this.#importEntries.get(targetSymbol);
    if (existing) {
      existing.explicitRefCount++;
      if (alias !== undefined) {
        existing.explicitAlias = alias;
        existing.record.local.name = alias;
      }
      if (existing.path !== undefined) {
        this.#removeImportRecord(existing.path, existing.record);
      }
      return existing.record.local;
    }

    const entry = this.#createImportEntry(targetSymbol, undefined, alias);
    entry.explicitRefCount = 1;
    return entry.record.local;
  }

  /**
   * Release an explicit `<UseStatement refkey={...} />` binding registered via
   * {@link RustModuleScope.addExplicitUse}. If automatic `ref()` consumers are
   * still active, restores the import in `<UseStatements />`; otherwise tears
   * it down completely.
   *
   * @internal
   */
  removeExplicitUse(targetSymbol: RustOutputSymbol): void {
    const entry = this.#importEntries.get(targetSymbol);
    if (!entry) {
      return;
    }

    if (entry.explicitRefCount > 0) {
      entry.explicitRefCount--;
    }

    if (entry.explicitRefCount === 0 && entry.autoRefCount === 0) {
      this.#teardownImportEntry(targetSymbol, entry);
    } else if (entry.explicitRefCount === 0 && entry.autoRefCount > 0) {
      entry.explicitAlias = undefined;
      entry.record.local.name = targetSymbol.name;
      if (entry.path !== undefined) {
        this.#addImportRecord(entry.path, entry.record);
      }
    }
  }

  #createImportEntry(
    targetSymbol: RustOutputSymbol,
    path: string | undefined,
    alias: string | undefined,
  ): UseImportEntry {
    const targetSpaces = getModuleSpacesForSymbol(this, targetSymbol);
    const localSymbol = createSymbol(
      RustOutputSymbol,
      alias ?? targetSymbol.name,
      targetSpaces,
      {
        binder: this.binder,
        aliasTarget: targetSymbol,
        isLocalImport: true,
        ignoreNamePolicy: true,
        symbolKind: targetSymbol.symbolKind,
        metadata: { [RUST_USE_IMPORT_METADATA]: true },
      },
    );

    const record: RustImportedSymbol = {
      local: localSymbol,
      target: targetSymbol,
    };

    const entry: UseImportEntry = {
      record,
      path,
      autoRefCount: 0,
      explicitRefCount: 0,
      explicitAlias: alias,
      stopWatch: () => {},
    };

    entry.stopWatch = watch(
      () => targetSymbol.name,
      (newName) => {
        if (entry.explicitAlias === undefined) {
          localSymbol.name = newName;
        }
      },
    );

    this.#importedSymbols.set(targetSymbol, localSymbol);
    this.#importEntries.set(targetSymbol, entry);
    return entry;
  }

  #addImportRecord(path: string, record: RustImportedSymbol): void {
    let symbolsForPath = this.#imports.get(path);
    if (!symbolsForPath) {
      symbolsForPath = shallowReactive(new Set<RustImportedSymbol>());
      this.#imports.set(path, symbolsForPath);
    }
    symbolsForPath.add(record);
  }

  #removeImportRecord(path: string, record: RustImportedSymbol): void {
    const symbolsForPath = this.#imports.get(path);
    if (symbolsForPath) {
      symbolsForPath.delete(record);
      if (symbolsForPath.size === 0) {
        this.#imports.delete(path);
      }
    }
  }

  #teardownImportEntry(
    targetSymbol: RustOutputSymbol,
    entry: UseImportEntry,
  ): void {
    entry.stopWatch();
    entry.record.local.delete();
    this.#importedSymbols.delete(targetSymbol);
    this.#importEntries.delete(targetSymbol);
    if (entry.path !== undefined) {
      this.#removeImportRecord(entry.path, entry.record);
    }
  }

  /**
   * Track a locally imported identifier introduced by an explicit
   * `<UseStatement>` component (for prelude shadowing detection).
   *
   * @internal
   */
  addExplicitUseName(name: string): void {
    const count = this.#explicitUseCounts.get(name) ?? 0;
    this.#explicitUseCounts.set(name, count + 1);
  }

  /**
   * Remove one reference to an explicit `<UseStatement>` identifier name.
   *
   * @internal
   */
  removeExplicitUseName(name: string): void {
    const count = this.#explicitUseCounts.get(name) ?? 0;
    if (count <= 1) {
      this.#explicitUseCounts.delete(name);
    } else {
      this.#explicitUseCounts.set(name, count - 1);
    }
  }

  /**
   * Check whether an explicit `<UseStatement>` in this module introduces `name`.
   *
   * @internal
   */
  hasExplicitUseName(name: string): boolean {
    return (this.#explicitUseCounts.get(name) ?? 0) > 0;
  }

  /**
   * Child modules registered under this module scope.
   */
  get childModules(): Map<string, RustModuleDeclaration> {
    return this.#childModules;
  }

  /**
   * Register a child module declaration if not already present.
   */
  addChildModule(declaration: RustModuleDeclaration): RustModuleDeclaration {
    const existing = this.#childModules.get(declaration.name);
    if (existing) {
      return existing;
    }

    this.#childModules.set(declaration.name, declaration);
    return declaration;
  }

  /**
   * Remove a child module declaration by raw name.
   */
  removeChildModule(name: string): void {
    this.#childModules.delete(name);
  }

  /**
   * Acquire (creating or reusing) a logical child module scope and its
   * corresponding module symbol in this scope's `types` space, with
   * refcounted cleanup on release.
   *
   * Used by both `SourceFile` (e.g., `api.rs`) and `ModuleDirectory` (e.g.,
   * `api/`) so Rust 2018+ paired `api.rs` + `api/` share one logical
   * {@link RustModuleScope}, one `mod api;` declaration, and one module symbol.
   */
  acquireChildModule(
    rawName: string,
    options: {
      scopeName: string;
      kind?: "file" | "directory";
      pub?: RustVisibilityProps["pub"];
      attributes?: Children[];
      refkey?: Refkey | Refkey[];
    },
  ): AcquiredChildModule {
    const refkeys =
      options.refkey === undefined
        ? []
        : Array.isArray(options.refkey)
          ? options.refkey
          : [options.refkey];

    const registration: ChildModuleRegistration = {
      kind: options.kind ?? "file",
      pub: options.pub,
      attributes: options.attributes,
      refkeys,
    };

    let state = this.#childModuleStates.get(rawName);
    if (!state) {
      const escapedIdent = escapeRustIdentifier(rawName);
      const childScope = createScope(RustModuleScope, options.scopeName, this, {
        binder: this.binder,
        moduleSegments: [rawName],
      });
      const modSymbol = createSymbol(
        RustOutputSymbol,
        escapedIdent,
        this.types,
        {
          binder: this.binder,
          refkeys,
          symbolKind: "module",
          ignoreNamePolicy: true,
        },
      );
      state = {
        rawName,
        scope: childScope,
        symbol: modSymbol,
        registrations: new Set(),
      };
      this.#childModuleStates.set(rawName, state);
    }

    state.registrations.add(registration);
    this.#syncChildModuleState(state);

    let released = false;
    const update = (next: {
      pub?: RustVisibilityProps["pub"];
      attributes?: Children[];
      refkey?: Refkey | Refkey[];
    }) => {
      if (released) {
        return;
      }
      const nextRefkeys =
        next.refkey === undefined
          ? []
          : Array.isArray(next.refkey)
            ? next.refkey
            : [next.refkey];
      const pubChanged = registration.pub !== next.pub;
      const attrsChanged = registration.attributes !== next.attributes;
      const refkeysChanged =
        registration.refkeys.length !== nextRefkeys.length ||
        registration.refkeys.some((rk, i) => rk !== nextRefkeys[i]);
      if (!pubChanged && !attrsChanged && !refkeysChanged) {
        return;
      }
      registration.pub = next.pub;
      registration.attributes = next.attributes;
      registration.refkeys = nextRefkeys;
      this.#syncChildModuleState(state);
    };

    const release = () => {
      if (released) {
        return;
      }
      released = true;
      state.registrations.delete(registration);
      if (state.registrations.size === 0) {
        this.#childModules.delete(rawName);
        this.#childModuleStates.delete(rawName);
        state.symbol.delete();
      } else {
        this.#syncChildModuleState(state);
      }
    };

    return {
      scope: state.scope,
      symbol: state.symbol,
      update,
      release,
    };
  }

  /**
   * Update the effective `pub` / `attributes` for an active child module
   * registration (used when reactive props change).
   *
   * @internal
   */
  syncChildModuleDeclaration(rawName: string): void {
    const state = this.#childModuleStates.get(rawName);
    if (state) {
      this.#syncChildModuleState(state);
    }
  }

  #syncChildModuleState(state: ChildModuleState): void {
    let effectivePub: RustVisibilityProps["pub"] = undefined;
    let hasFile = false;
    let hasDir = false;
    const allAttributes: Children[] = [];
    const allRefkeys: Refkey[] = [];

    for (const reg of state.registrations) {
      if (reg.kind === "file") {
        hasFile = true;
      } else {
        hasDir = true;
      }
      if (effectivePub === undefined && reg.pub !== undefined) {
        effectivePub = reg.pub;
      }
      if (reg.attributes) {
        allAttributes.push(...reg.attributes);
      }
      for (const rk of reg.refkeys) {
        if (!allRefkeys.includes(rk)) {
          allRefkeys.push(rk);
        }
      }
    }

    let pathAttribute: string | undefined;
    if (isNonRawRustKeyword(state.rawName)) {
      if (hasFile) {
        pathAttribute = `${state.rawName}.rs`;
      } else if (hasDir) {
        pathAttribute = `${state.rawName}/mod.rs`;
      }
    }

    const refkeysChanged =
      state.symbol.refkeys.length !== allRefkeys.length ||
      state.symbol.refkeys.some((rk, i) => rk !== allRefkeys[i]);
    if (refkeysChanged) {
      state.symbol.refkeys = allRefkeys;
      this.binder?.notifySymbolCreated(state.symbol);
    }
    this.#childModules.set(state.rawName, {
      name: state.rawName,
      pathAttribute,
      pub: effectivePub,
      attributes: allAttributes.length > 0 ? allAttributes : undefined,
    });
  }

  /**
   * Type namespace (`struct`, `enum`, `trait`, `type`, `mod`).
   */
  get types(): OutputSpace {
    return this.spaceFor("types")!;
  }

  /**
   * Value namespace (`fn`, `const`, `static`).
   */
  get values(): OutputSpace {
    return this.spaceFor("values")!;
  }
}
