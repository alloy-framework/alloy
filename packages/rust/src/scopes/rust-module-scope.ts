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
import { escapeRustIdentifier } from "../name-policy.js";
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
  path: string;
  refCount: number;
  stopWatch: () => void;
}

interface ChildModuleRegistration {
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

function isTypeNamespaceSymbol(symbol: RustOutputSymbol): boolean {
  if (TYPE_NAMESPACE_KINDS.has(symbol.symbolKind)) {
    return true;
  }
  return symbol.spaces.some((space) => space.key === "types");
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
   * Register a `use` import for `targetSymbol` from `path` in this module scope.
   *
   * Creates a local alias symbol in the matching declaration space (`types` or
   * `values`) so name conflict resolution can automatically alias collisions
   * (`use path::Sym as Sym_2;`). Subsequent calls for the same target symbol
   * reuse the existing local symbol and increment its reference count.
   */
  addUse(path: string, targetSymbol: RustOutputSymbol): RustOutputSymbol {
    const existing = this.#importEntries.get(targetSymbol);
    if (existing) {
      existing.refCount++;
      return existing.record.local;
    }

    const targetSpace = isTypeNamespaceSymbol(targetSymbol)
      ? this.types
      : this.values;

    const localSymbol = createSymbol(
      RustOutputSymbol,
      targetSymbol.name,
      targetSpace,
      {
        binder: this.binder,
        aliasTarget: targetSymbol,
        isLocalImport: true,
        ignoreNamePolicy: true,
        symbolKind: targetSymbol.symbolKind,
        metadata: { [RUST_USE_IMPORT_METADATA]: true },
      },
    );

    const stopWatch = watch(
      () => targetSymbol.name,
      (newName) => {
        localSymbol.name = newName;
      },
    );

    let symbolsForPath = this.#imports.get(path);
    if (!symbolsForPath) {
      symbolsForPath = shallowReactive(new Set<RustImportedSymbol>());
      this.#imports.set(path, symbolsForPath);
    }

    const record: RustImportedSymbol = {
      local: localSymbol,
      target: targetSymbol,
    };
    symbolsForPath.add(record);
    this.#importedSymbols.set(targetSymbol, localSymbol);
    this.#importEntries.set(targetSymbol, {
      record,
      path,
      refCount: 1,
      stopWatch,
    });

    return localSymbol;
  }

  /**
   * Decrement the reference count for a `use` import previously registered via
   * {@link RustModuleScope.addUse | addUse}. When the last live reference is
   * cleaned up, the local alias symbol is deleted so surviving symbols can
   * reclaim their unaliased names.
   */
  removeUse(targetSymbol: RustOutputSymbol): void {
    const entry = this.#importEntries.get(targetSymbol);
    if (!entry) {
      return;
    }

    if (entry.refCount > 1) {
      entry.refCount--;
      return;
    }

    entry.stopWatch();
    entry.record.local.delete();
    this.#importedSymbols.delete(targetSymbol);
    this.#importEntries.delete(targetSymbol);

    const symbolsForPath = this.#imports.get(entry.path);
    if (symbolsForPath) {
      symbolsForPath.delete(entry.record);
      if (symbolsForPath.size === 0) {
        this.#imports.delete(entry.path);
      }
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
    const allAttributes: Children[] = [];
    const allRefkeys: Refkey[] = [];

    for (const reg of state.registrations) {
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

    const refkeysChanged =
      state.symbol.refkeys.length !== allRefkeys.length ||
      state.symbol.refkeys.some((rk, i) => rk !== allRefkeys[i]);
    if (refkeysChanged) {
      state.symbol.refkeys = allRefkeys;
      this.binder?.notifySymbolCreated(state.symbol);
    }
    this.#childModules.set(state.rawName, {
      name: state.rawName,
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
