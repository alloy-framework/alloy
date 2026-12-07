import {
  createScope,
  createSymbol,
  isLibrarySymbolReference,
  refkey,
  REFKEYABLE,
  TO_SYMBOL,
  useBinder,
  type Binder,
  type LibrarySymbolReference,
  type OutputSymbol,
} from "@alloy-js/core";

import { RustCrateScope, RustModuleScope } from "./scopes/index.js";
import {
  FunctionSymbol,
  NamedTypeSymbol,
  RustOutputSymbol,
  type RustSymbolKind,
} from "./symbols/index.js";

/**
 * Descriptor for a member (method, associated function, field, enum variant,
 * associated constant, or associated type) on an external crate symbol.
 */
export interface MemberDescriptor {
  /**
   * Semantic kind of the member symbol.
   */
  kind: RustSymbolKind;

  /**
   * Optional explicit Rust identifier name when it differs from the descriptor
   * property key.
   */
  name?: string;

  /**
   * When `true` on a function/method member, marks it as an associated
   * function (no `self` receiver, accessed with `::` such as `HashMap::new`).
   * Otherwise function/method members default to instance methods (`.`).
   */
  associated?: boolean;

  /**
   * Optional type symbol reference for chained external member resolution
   * (e.g., `memberRefkey(x, crate.Outer.inner, crate.Inner.field)`). May be a
   * thunk `() => LibrarySymbolReference` to break circular references.
   */
  type?: LibrarySymbolReference | (() => LibrarySymbolReference);

  /**
   * Cargo features required when this member is referenced, merged into the
   * enclosing crate's `Cargo.toml` dependency entry.
   */
  features?: readonly string[];

  /**
   * Arbitrary metadata attached to the created member symbol (e.g.,
   * `{ since: "1.0.0" }`).
   */
  metadata?: Record<string, unknown>;
}

/**
 * Descriptor for a non-module item exported by an external Rust crate module
 * (`struct`, `enum`, `trait`, `type-alias`, `function`, `const`, `static`,
 * `macro`, etc.).
 */
export interface SymbolDescriptor {
  /**
   * Semantic kind of the exported symbol.
   */
  kind: Exclude<RustSymbolKind, "module">;

  /**
   * Optional explicit Rust identifier name when it differs from the descriptor
   * property key.
   */
  name?: string;

  /**
   * Cargo features required when this symbol is referenced, merged into the
   * enclosing crate's `Cargo.toml` dependency entry.
   */
  features?: readonly string[];

  /**
   * Arbitrary metadata attached to the created symbol (e.g.,
   * `{ since: "1.0.0" }`).
   */
  metadata?: Record<string, unknown>;

  /**
   * Optional members (inherent methods, associated functions, fields, enum
   * variants, trait methods, associated constants, associated types) belonging
   * to this symbol.
   */
  members?: Record<string, MemberDescriptor>;
}

/**
 * Descriptor for a crate-root macro exposed under `crate.macros.<name>`.
 */
export interface MacroDescriptor {
  /**
   * Always `"macro"`.
   */
  kind: "macro";

  /**
   * Optional explicit Rust macro identifier when it differs from the
   * descriptor property key.
   */
  name?: string;

  /**
   * Cargo features required when this macro is referenced.
   */
  features?: readonly string[];

  /**
   * Arbitrary metadata attached to the created macro symbol.
   */
  metadata?: Record<string, unknown>;
}

/**
 * Descriptor for a nested Rust module inside an external crate.
 */
export interface ModuleDescriptor<
  TMembers extends Record<string, CrateItemDescriptor> = Record<
    string,
    CrateItemDescriptor
  >,
> {
  /**
   * Always `"module"`.
   */
  kind: "module";

  /**
   * Optional explicit Rust module identifier when it differs from the
   * descriptor property key.
   */
  name?: string;

  /**
   * Items exported by this module (symbols, nested submodules, or re-exports).
   */
  members: TMembers;
}

/**
 * Descriptor for a re-exported symbol that shares canonical symbol identity
 * with another item in the same crate (e.g., `std.collections.hash_map.HashMap`
 * sharing the canonical `NamedTypeSymbol` of `std.collections.HashMap`).
 */
export interface ReexportDescriptor<
  TFrom extends readonly string[] = readonly string[],
  TName extends string | undefined = string | undefined,
> {
  /**
   * Always `"reexport"`.
   */
  kind: "reexport";

  /**
   * Module path segments from the crate root to the module containing the
   * canonical item (e.g., `["collections"]` or `["collections", "hash_map"]`,
   * or `[]` for crate root).
   */
  from: TFrom;

  /**
   * Optional symbol key inside the target module when renamed on re-export
   * (defaults to this property's own key).
   */
  name?: TName;
}

/**
 * Any item that can appear inside a crate's `modules` map or a nested
 * {@link ModuleDescriptor.members}.
 */
export type CrateItemDescriptor =
  | ModuleDescriptor<any>
  | SymbolDescriptor
  | ReexportDescriptor<any, any>;

/**
 * Declarative description of an external Rust crate, its hierarchical modules
 * and root items, and its crate-root macros, passed to {@link createCrate}.
 */
export interface CrateDescriptor<
  TModules extends Record<string, CrateItemDescriptor> = Record<
    string,
    CrateItemDescriptor
  >,
  TMacros extends Record<string, MacroDescriptor> = Record<
    string,
    MacroDescriptor
  >,
> {
  /**
   * Crate name (may be hyphenated like `"async-trait"`). Rust `use` paths
   * normalize `-` to `_`, while `Cargo.toml` preserves the package name.
   */
  name: string;

  /**
   * Optional Cargo package name when different from `name` (e.g.,
   * `name: "async_trait", package: "async-trait"` or renamed dependencies
   * like `name: "http_v1", package: "http"`).
   */
  package?: string;

  /**
   * Semver version requirement recorded in `Cargo.toml` when symbols from this
   * crate are referenced (ignored when `builtin` is `true`).
   */
  version?: string;

  /**
   * Marks this crate as a Rust standard/built-in crate (`std`, `core`,
   * `alloc`) so referencing it does not add a `Cargo.toml` dependency.
   */
  builtin?: boolean;

  /**
   * When `true`, referencing any symbol from this crate registers an explicit
   * `extern crate <name>;` item at the consuming crate root (e.g., `alloc`,
   * which is not in Rust's automatic extern prelude).
   */
  needsExternCrate?: boolean;

  /**
   * Crate-level Cargo features enabled whenever any symbol from this crate is
   * referenced.
   */
  features?: readonly string[];

  /**
   * Hierarchical modules and crate-root non-macro items exported by this
   * crate.
   */
  modules?: TModules;

  /**
   * Crate-root macros exported by this crate (e.g., `println`, `vec`,
   * `format`), exposed under `crate.macros.<name>` on the returned handle
   * while resolving to the crate root (`std::println`, NOT
   * `std::macros::println`).
   */
  macros?: TMacros;
}

/**
 * Reference to a member on an external crate symbol. Implements
 * {@link LibrarySymbolReference} so it lazily materializes the member symbol
 * on first access in the active binder.
 */
export type CrateMemberRef = LibrarySymbolReference;

/**
 * Reference to an external crate symbol, optionally exposing typed member
 * references for each declared member.
 */
export type CrateSymbolRef<
  TSymbol extends SymbolDescriptor = SymbolDescriptor,
> = TSymbol extends {
  members: infer M extends Record<string, MemberDescriptor>;
}
  ? LibrarySymbolReference & { readonly [K in keyof M]: CrateMemberRef }
  : LibrarySymbolReference;

type WalkModulePath<
  TMap,
  TPath extends readonly string[],
> = TPath extends readonly [
  infer Head extends string,
  ...infer Tail extends readonly string[],
]
  ? Head extends keyof TMap
    ? TMap[Head] extends { readonly kind: "module"; readonly members: infer M }
      ? WalkModulePath<M, Tail>
      : never
    : never
  : TMap;

type ResolveReexport<
  D,
  TRoot,
  TPath extends readonly string[],
  TKey extends string,
> =
  WalkModulePath<TRoot, TPath> extends infer TargetMap
    ? (
        D extends { readonly name: infer N extends string } ? N : TKey
      ) extends infer K extends keyof TargetMap
      ? ResolveCrateItem<TargetMap[K], TRoot, K & string>
      : LibrarySymbolReference
    : LibrarySymbolReference;

type ResolveCrateItem<D, TRoot, TKey extends string> = D extends {
  readonly kind: "module";
  readonly members: infer M;
}
  ? {
      readonly [K in keyof M]: ResolveCrateItem<M[K], TRoot, K & string>;
    }
  : D extends {
        readonly kind: "reexport";
        readonly from: infer P extends readonly string[];
      }
    ? ResolveReexport<D, TRoot, P, TKey>
    : D extends { readonly members: infer M }
      ? LibrarySymbolReference & { readonly [K in keyof M]: CrateMemberRef }
      : LibrarySymbolReference;

type CrateModulesRef<TModules> = {
  readonly [K in keyof TModules]: ResolveCrateItem<
    TModules[K],
    TModules,
    K & string
  >;
};

type CrateMacrosRef<TMacros> = keyof TMacros extends never
  ? {}
  : {
      readonly macros: {
        readonly [K in keyof TMacros]: LibrarySymbolReference;
      };
    };

/**
 * Strongly-typed handle returned by {@link createCrate}, exposing lazy nested
 * module namespaces, {@link LibrarySymbolReference} symbols/members, and
 * crate-root macros under `.macros`.
 */
export type CrateRef<TDescriptor extends CrateDescriptor = CrateDescriptor> =
  CrateModulesRef<NonNullable<TDescriptor["modules"]>> &
    CrateMacrosRef<NonNullable<TDescriptor["macros"]>>;

/**
 * Metadata about an external crate returned by {@link getCrateInfo}.
 */
export interface CrateInfo {
  name: string;
  version?: string;
  package?: string;
  features?: readonly string[];
}

const crateFactoryStateSymbol: unique symbol = Symbol(
  "RustCreateCrateFactoryState",
);

interface CrateFactoryState {
  name: string;
  package?: string;
  version?: string;
  builtin: boolean;
  needsExternCrate: boolean;
  features?: readonly string[];
  scopes: WeakMap<Binder, RustCrateScope>;
}

/**
 * Branded interface implemented by crate handles returned from
 * {@link createCrate}, accepted by {@link getCrateInfo},
 * {@link getCrateScope}, and {@link isBuiltinCrate}.
 */
export interface ExternalCrate {
  [crateFactoryStateSymbol]: unknown;
}

interface BinderState {
  crateScope: RustCrateScope;
  moduleScopes: Map<string, RustModuleScope>;
  symbols: Map<string, RustOutputSymbol>;
  members: Map<string, RustOutputSymbol>;
}

const TYPE_DECLARATION_KINDS = new Set<RustSymbolKind>([
  "struct",
  "enum",
  "trait",
  "type-alias",
]);

/**
 * Return the crate name, optional version, and optional package/features
 * metadata for an external crate created with {@link createCrate}.
 */
export function getCrateInfo(crate: ExternalCrate): CrateInfo {
  const state = getFactoryState(crate);
  return {
    name: state.name,
    version: state.version,
    ...(state.package !== undefined ? { package: state.package } : {}),
    ...(state.features !== undefined ? { features: [...state.features] } : {}),
  };
}

/**
 * Return the lazily materialized {@link RustCrateScope} for `crate` within
 * `binder`, or `undefined` if no symbol from `crate` has been referenced in
 * that binder yet.
 */
export function getCrateScope(
  crate: ExternalCrate,
  binder: Binder,
): RustCrateScope | undefined {
  return getFactoryState(crate).scopes.get(binder);
}

/**
 * Return whether an {@link ExternalCrate} or {@link RustCrateScope} represents
 * a built-in Rust crate (`std`, `core`, `alloc`).
 */
export function isBuiltinCrate(crate: ExternalCrate | RustCrateScope): boolean {
  if (crate instanceof RustCrateScope) {
    return crate.builtin;
  }

  return getFactoryState(crate).builtin;
}

/**
 * Define a lazy external Rust crate descriptor whose module/symbol/member JS
 * wrappers are allocated lazily via `Object.defineProperty` getters and whose
 * binder scopes and symbols are materialized on demand per binder on first
 * reference via Alloy's `[REFKEYABLE]` / `[TO_SYMBOL]` protocol.
 *
 * Crates created with `createCrate` do not need to be passed to
 * `<Output externals={...}>`; referencing any symbol, macro, or member directly
 * in JSX or via `<Reference>` materializes only the required crate scope,
 * module scope chain, and symbol(s).
 *
 * @example
 * ```tsx
 * const serde = createCrate({
 *   name: "serde",
 *   version: "1.0",
 *   modules: {
 *     Serialize: { kind: "trait", features: ["derive"] },
 *     Deserialize: { kind: "trait", features: ["derive"] },
 *     de: {
 *       kind: "module",
 *       members: {
 *         Deserializer: { kind: "trait" },
 *       },
 *     },
 *   },
 * });
 * ```
 */
export function createCrate<
  const TModules extends Record<string, CrateItemDescriptor> = {},
  const TMacros extends Record<string, MacroDescriptor> = {},
>(
  descriptor: CrateDescriptor<TModules, TMacros>,
): CrateRef<CrateDescriptor<TModules, TMacros>> & ExternalCrate {
  const binderStates = new WeakMap<Binder, BinderState>();
  let unboundState: BinderState | undefined;

  const crateFactoryState: CrateFactoryState = {
    name: descriptor.name,
    package: descriptor.package,
    version: descriptor.version,
    builtin: descriptor.builtin ?? false,
    needsExternCrate: descriptor.needsExternCrate ?? false,
    features: descriptor.features ? [...descriptor.features] : undefined,
    scopes: new WeakMap<Binder, RustCrateScope>(),
  };

  function getBinderState(binder: Binder | undefined): BinderState {
    if (binder === undefined) {
      if (unboundState === undefined) {
        unboundState = createBinderState(
          undefined,
          descriptor,
          crateFactoryState,
        );
      }
      return unboundState;
    }

    let state = binderStates.get(binder);
    if (state === undefined) {
      state = createBinderState(binder, descriptor, crateFactoryState);
      binderStates.set(binder, state);
    }
    return state;
  }

  function getOrCreateSymbol(
    binder: Binder | undefined,
    pathSegments: readonly string[],
    exportName: string,
    symbolDescriptor: SymbolDescriptor | MacroDescriptor,
    cacheNamespace: "item" | "macro",
  ): RustOutputSymbol {
    const state = getBinderState(binder);
    const cacheKey = `${cacheNamespace}\0${pathSegments.join("::")}\0${exportName}`;
    const existing = state.symbols.get(cacheKey);
    if (existing) {
      return existing;
    }

    const moduleScope = ensureModuleScope(state, pathSegments, descriptor.name);
    const membersMap =
      "members" in symbolDescriptor ? symbolDescriptor.members : undefined;

    const lazyMemberInitializer = membersMap
      ? () => {
          for (const [memberName, memberDesc] of Object.entries(membersMap)) {
            getOrCreateMemberSymbol(
              binder,
              pathSegments,
              exportName,
              symbolDescriptor,
              memberName,
              memberDesc,
            );
          }
        }
      : undefined;

    const symbol = createSymbolFromDescriptor(
      binder,
      moduleScope,
      exportName,
      symbolDescriptor,
      lazyMemberInitializer,
    );
    state.symbols.set(cacheKey, symbol);
    return symbol;
  }

  function getOrCreateMemberSymbol(
    binder: Binder | undefined,
    pathSegments: readonly string[],
    exportName: string,
    symbolDescriptor: SymbolDescriptor | MacroDescriptor,
    memberName: string,
    memberDescriptor: MemberDescriptor,
  ): RustOutputSymbol {
    const state = getBinderState(binder);
    const cacheKey = `${pathSegments.join("::")}\0${exportName}\0${memberName}`;
    const existing = state.members.get(cacheKey);
    if (existing) {
      return existing;
    }

    const ownerSymbol = getOrCreateSymbol(
      binder,
      pathSegments,
      exportName,
      symbolDescriptor,
      "item",
    );
    if (!(ownerSymbol instanceof NamedTypeSymbol)) {
      throw new Error(
        `Cannot attach member '${memberName}' to non-type external symbol '${ownerSymbol.name}'.`,
      );
    }

    const memberSymbol = createMemberSymbolFromDescriptor(
      binder,
      ownerSymbol,
      memberName,
      memberDescriptor,
    );
    state.members.set(cacheKey, memberSymbol);
    return memberSymbol;
  }

  const resolvingReexports = new Set<string>();

  function buildMemberRef(
    pathSegments: readonly string[],
    exportName: string,
    symbolDescriptor: SymbolDescriptor,
    memberName: string,
    memberDescriptor: MemberDescriptor,
  ): LibrarySymbolReference {
    return {
      [REFKEYABLE]() {
        return getOrCreateMemberSymbol(
          useBinder(),
          pathSegments,
          exportName,
          symbolDescriptor,
          memberName,
          memberDescriptor,
        ).refkeys[0];
      },
      [TO_SYMBOL]() {
        return getOrCreateMemberSymbol(
          useBinder(),
          pathSegments,
          exportName,
          symbolDescriptor,
          memberName,
          memberDescriptor,
        );
      },
    };
  }

  function buildSymbolRef(
    pathSegments: readonly string[],
    exportName: string,
    symbolDescriptor: SymbolDescriptor | MacroDescriptor,
    cacheNamespace: "item" | "macro",
  ): LibrarySymbolReference {
    const symbolRef: LibrarySymbolReference & Record<string, unknown> = {
      [REFKEYABLE]() {
        return getOrCreateSymbol(
          useBinder(),
          pathSegments,
          exportName,
          symbolDescriptor,
          cacheNamespace,
        ).refkeys[0];
      },
      [TO_SYMBOL]() {
        return getOrCreateSymbol(
          useBinder(),
          pathSegments,
          exportName,
          symbolDescriptor,
          cacheNamespace,
        );
      },
    };

    const membersMap =
      "members" in symbolDescriptor ? symbolDescriptor.members : undefined;
    if (membersMap) {
      for (const [memberName, memberDescriptor] of Object.entries(membersMap)) {
        defineLazyProp(symbolRef, memberName, () =>
          buildMemberRef(
            pathSegments,
            exportName,
            symbolDescriptor as SymbolDescriptor,
            memberName,
            memberDescriptor,
          ),
        );
      }
    }

    return symbolRef;
  }

  function resolveReexportRef(
    currentPath: readonly string[],
    key: string,
    reexportDescriptor: ReexportDescriptor,
  ): unknown {
    const visitKey = `${currentPath.join("::")}::${key}`;
    if (resolvingReexports.has(visitKey)) {
      throw new Error(
        `Circular re-export detected at '${descriptor.name}::${visitKey}'.`,
      );
    }

    resolvingReexports.add(visitKey);
    try {
      let cursor: Record<string, unknown> = crateRef;
      for (const segment of reexportDescriptor.from) {
        const next = cursor[segment];
        if (!next || typeof next !== "object") {
          throw new Error(
            `Re-export '${descriptor.name}::${visitKey}' targets missing module segment '${segment}' in '${reexportDescriptor.from.join("::")}'.`,
          );
        }
        cursor = next as Record<string, unknown>;
      }

      const targetKey = reexportDescriptor.name ?? key;
      const target = cursor[targetKey];
      if (target === undefined) {
        throw new Error(
          `Re-export '${descriptor.name}::${visitKey}' targets missing symbol '${targetKey}' in '${reexportDescriptor.from.join("::") || descriptor.name}'.`,
        );
      }
      return target;
    } finally {
      resolvingReexports.delete(visitKey);
    }
  }

  function buildModuleRef(
    moduleDescriptor: ModuleDescriptor,
    pathSegments: readonly string[],
  ): Record<string, unknown> {
    const modRef: Record<string, unknown> = {};
    defineLazyItems(modRef, moduleDescriptor.members, pathSegments);
    return modRef;
  }

  function defineLazyItems(
    target: Record<string, unknown>,
    items: Record<string, CrateItemDescriptor>,
    pathSegments: readonly string[],
  ): void {
    for (const [key, itemDescriptor] of Object.entries(items)) {
      defineLazyProp(target, key, () => {
        if (itemDescriptor.kind === "module") {
          const segmentName = itemDescriptor.name ?? key;
          return buildModuleRef(itemDescriptor, [...pathSegments, segmentName]);
        }
        if (itemDescriptor.kind === "reexport") {
          return resolveReexportRef(pathSegments, key, itemDescriptor);
        }
        return buildSymbolRef(pathSegments, key, itemDescriptor, "item");
      });
    }
  }

  const crateRef: Record<string | symbol, unknown> = {
    [crateFactoryStateSymbol]: crateFactoryState,
  };

  if (descriptor.modules) {
    defineLazyItems(crateRef, descriptor.modules, []);
  }

  if (descriptor.macros && Object.keys(descriptor.macros).length > 0) {
    const macrosDesc = descriptor.macros;
    defineLazyProp(crateRef, "macros", () => {
      const macrosRef: Record<string, unknown> = {};
      for (const [macroKey, macroDescriptor] of Object.entries(macrosDesc)) {
        defineLazyProp(macrosRef, macroKey, () =>
          buildSymbolRef([], macroKey, macroDescriptor, "macro"),
        );
      }
      return macrosRef;
    });
  }

  return crateRef as CrateRef<CrateDescriptor<TModules, TMacros>> &
    ExternalCrate;
}

function defineLazyProp<T>(
  target: object,
  key: string,
  compute: () => T,
): void {
  Object.defineProperty(target, key, {
    enumerable: true,
    configurable: true,
    get() {
      const value = compute();
      Object.defineProperty(target, key, {
        value,
        enumerable: true,
        configurable: false,
        writable: false,
      });
      return value;
    },
  });
}

function getFactoryState(crate: ExternalCrate): CrateFactoryState {
  return crate[crateFactoryStateSymbol] as CrateFactoryState;
}

function createBinderState(
  binder: Binder | undefined,
  descriptor: CrateDescriptor<any, any>,
  crateFactoryState: CrateFactoryState,
): BinderState {
  const crateScope = createScope(
    RustCrateScope,
    descriptor.name,
    descriptor.version,
    {
      binder,
      builtin: crateFactoryState.builtin,
      needsExternCrate: crateFactoryState.needsExternCrate,
      package: crateFactoryState.package,
      features: crateFactoryState.features,
      metadata: {
        external: true,
        builtin: crateFactoryState.builtin,
      },
    },
  );

  if (binder !== undefined) {
    crateFactoryState.scopes.set(binder, crateScope);
  }

  return {
    crateScope,
    moduleScopes: new Map(),
    symbols: new Map(),
    members: new Map(),
  };
}

function ensureModuleScope(
  state: BinderState,
  pathSegments: readonly string[],
  crateName: string,
): RustModuleScope {
  if (pathSegments.length === 0) {
    return state.crateScope;
  }

  const fullKey = pathSegments.join("::");
  const existing = state.moduleScopes.get(fullKey);
  if (existing) {
    return existing;
  }

  let currentParent: RustModuleScope = state.crateScope;
  let currentPath = "";

  for (const segment of pathSegments) {
    currentPath =
      currentPath.length === 0 ? segment : `${currentPath}::${segment}`;

    let nextScope = state.moduleScopes.get(currentPath);
    if (!nextScope) {
      nextScope = createScope(RustModuleScope, segment, currentParent, {
        binder: state.crateScope.binder,
        moduleSegments: [segment],
        visibility: "pub",
        metadata: {
          crate: crateName,
        },
      });
      state.moduleScopes.set(currentPath, nextScope);
    }
    currentParent = nextScope;
  }

  return currentParent;
}

function mergeMetadata(
  metadata: Record<string, unknown> | undefined,
  features: readonly string[] | undefined,
): Record<string, unknown> | undefined {
  if (!metadata && (!features || features.length === 0)) {
    return undefined;
  }
  return {
    ...(metadata ?? {}),
    ...(features && features.length > 0 ? { features: [...features] } : {}),
  };
}

function resolveTypeRef(
  type: MemberDescriptor["type"],
): OutputSymbol | undefined {
  if (type === undefined) {
    return undefined;
  }
  const resolved = typeof type === "function" ? type() : type;
  if (isLibrarySymbolReference(resolved)) {
    return resolved[TO_SYMBOL]();
  }
  return undefined;
}

function createSymbolFromDescriptor(
  binder: Binder | undefined,
  moduleScope: RustModuleScope,
  exportName: string,
  descriptor: SymbolDescriptor | MacroDescriptor,
  lazyMemberInitializer: (() => void) | undefined,
): RustOutputSymbol {
  const symbolName = descriptor.name ?? exportName;
  const options = {
    binder,
    refkeys: refkey(),
    visibility: "pub" as const,
    symbolKind: descriptor.kind,
    isConst: descriptor.kind === "const",
    metadata: mergeMetadata(descriptor.metadata, descriptor.features),
    ignoreNamePolicy: true,
    ignoreNameConflict: true,
    lazyMemberInitializer,
  };

  if (TYPE_DECLARATION_KINDS.has(descriptor.kind)) {
    return createSymbol(
      NamedTypeSymbol,
      symbolName,
      moduleScope.types,
      descriptor.kind as "struct" | "enum" | "trait" | "type-alias",
      options,
    );
  }

  if (descriptor.kind === "function" || descriptor.kind === "method") {
    return createSymbol(FunctionSymbol, symbolName, moduleScope.values, {
      ...options,
    });
  }

  return createSymbol(RustOutputSymbol, symbolName, moduleScope.values, {
    ...options,
  });
}

function createMemberSymbolFromDescriptor(
  binder: Binder | undefined,
  ownerSymbol: NamedTypeSymbol,
  memberName: string,
  memberDescriptor: MemberDescriptor,
): RustOutputSymbol {
  const symbolName = memberDescriptor.name ?? memberName;
  const resolvedType = resolveTypeRef(memberDescriptor.type);
  const options = {
    binder,
    refkeys: refkey(),
    visibility: "pub" as const,
    symbolKind: memberDescriptor.kind,
    isConst: memberDescriptor.kind === "const",
    ...(resolvedType !== undefined ? { type: resolvedType } : {}),
    metadata: mergeMetadata(
      memberDescriptor.metadata,
      memberDescriptor.features,
    ),
    ignoreNamePolicy: true,
    ignoreNameConflict: true,
  };

  switch (memberDescriptor.kind) {
    case "function":
    case "method":
      return createSymbol(
        FunctionSymbol,
        symbolName,
        ownerSymbol.members,
        memberDescriptor.associated
          ? options
          : { ...options, receiverType: "&self" },
      );
    case "field":
      return createSymbol(
        RustOutputSymbol,
        symbolName,
        ownerSymbol.fields,
        options,
      );
    case "associated-type":
      return createSymbol(
        RustOutputSymbol,
        symbolName,
        ownerSymbol.associatedTypes,
        options,
      );
    default:
      return createSymbol(
        RustOutputSymbol,
        symbolName,
        ownerSymbol.members,
        options,
      );
  }
}
