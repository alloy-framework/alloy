import {
  createScope,
  createSymbol,
  refkey,
  REFKEYABLE,
  TO_SYMBOL,
  useBinder,
  type Binder,
  type LibrarySymbolReference,
} from "@alloy-js/core";

import { RustCrateScope, RustModuleScope } from "./scopes/index.js";
import {
  FunctionSymbol,
  NamedTypeSymbol,
  RustOutputSymbol,
  type RustSymbolKind,
} from "./symbols/index.js";

/**
 * Descriptor for a member (method, associated function, field, variant,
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
   * Arbitrary metadata attached to the created member symbol (e.g.,
   * `{ since: "1.0.0" }`).
   */
  metadata?: Record<string, unknown>;
}

/**
 * Descriptor for a top-level item exported by a module in an external crate.
 */
export interface SymbolDescriptor {
  /**
   * Semantic kind of the exported symbol.
   */
  kind: RustSymbolKind;

  /**
   * Optional explicit Rust identifier name when it differs from the descriptor
   * property key.
   */
  name?: string;

  /**
   * Arbitrary metadata attached to the created symbol (e.g.,
   * `{ since: "1.0.0" }`).
   */
  metadata?: Record<string, unknown>;

  /**
   * Optional members (inherent methods, associated functions, fields, variants,
   * associated types) belonging to this symbol.
   */
  members?: Record<string, MemberDescriptor>;
}

/**
 * Declarative description of an external Rust crate and its exported modules
 * and symbols, passed to {@link createCrate}.
 */
export interface CrateDescriptor<
  TModules extends Record<string, Record<string, SymbolDescriptor>> = Record<
    string,
    Record<string, SymbolDescriptor>
  >,
> {
  /**
   * Crate name as used in `use <name>::...;` statements and `Cargo.toml`.
   */
  name: string;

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
   * Map from crate-relative module path (`""` for the crate root, `"fmt"`,
   * `"collections::hash_map"`, etc.) to exported symbol descriptors.
   */
  modules: TModules;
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
  ? LibrarySymbolReference & { [K in keyof M]: CrateMemberRef }
  : LibrarySymbolReference;

type RootCrateSymbols<
  TModules extends Record<string, Record<string, SymbolDescriptor>>,
> = "" extends keyof TModules
  ? {
      [S in Exclude<keyof TModules[""], keyof TModules>]: CrateSymbolRef<
        TModules[""][S]
      >;
    }
  : {};

/**
 * Strongly-typed handle returned by {@link createCrate}, exposing lazy
 * {@link LibrarySymbolReference} entries for each module and symbol (plus
 * top-level aliases for non-colliding root-module symbols).
 */
export type CrateRef<TDescriptor extends CrateDescriptor = CrateDescriptor> = {
  [P in keyof TDescriptor["modules"]]: {
    [S in keyof TDescriptor["modules"][P]]: CrateSymbolRef<
      TDescriptor["modules"][P][S]
    >;
  };
} & RootCrateSymbols<TDescriptor["modules"]>;

/**
 * Basic metadata about an external crate returned by {@link getCrateInfo}.
 */
export interface CrateInfo {
  name: string;
  version?: string;
}

const crateFactoryStateSymbol: unique symbol = Symbol(
  "RustCreateCrateFactoryState",
);

interface CrateFactoryState {
  name: string;
  version?: string;
  builtin: boolean;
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
 * Return the crate name and optional version for an external crate created
 * with {@link createCrate}.
 */
export function getCrateInfo(crate: ExternalCrate): CrateInfo {
  const state = getFactoryState(crate);
  return {
    name: state.name,
    version: state.version,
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
 * Define a lazy external Rust crate descriptor whose scopes, symbols, and
 * members are materialized on demand per binder on first reference.
 *
 * Unlike eager `SymbolCreator` libraries, crates created with `createCrate`
 * do not need to be passed to `<Output externals={...}>`; referencing any
 * symbol or member directly in JSX or via `<Reference>` automatically creates
 * only the required crate scope, module scope chain, and symbol(s).
 *
 * @example
 * ```tsx
 * const serde = createCrate({
 *   name: "serde",
 *   version: "1.0",
 *   modules: {
 *     "": {
 *       Serialize: { kind: "trait" },
 *       Deserialize: { kind: "trait" },
 *     },
 *   },
 * });
 * ```
 */
export function createCrate<
  const TModules extends Record<string, Record<string, SymbolDescriptor>>,
>(
  descriptor: CrateDescriptor<TModules>,
): CrateRef<CrateDescriptor<TModules>> & ExternalCrate {
  const binderStates = new WeakMap<Binder, BinderState>();
  let unboundState: BinderState | undefined;

  const crateFactoryState: CrateFactoryState = {
    name: descriptor.name,
    version: descriptor.version,
    builtin: descriptor.builtin ?? false,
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
    modulePath: string,
    exportName: string,
    symbolDescriptor: SymbolDescriptor,
  ): RustOutputSymbol {
    const state = getBinderState(binder);
    const cacheKey = `${modulePath}\0${exportName}`;
    const existing = state.symbols.get(cacheKey);
    if (existing) {
      return existing;
    }

    const moduleScope = ensureModuleScope(state, modulePath, descriptor.name);
    const lazyMemberInitializer = symbolDescriptor.members
      ? () => {
          for (const [memberName, memberDesc] of Object.entries(
            symbolDescriptor.members!,
          )) {
            getOrCreateMemberSymbol(
              binder,
              modulePath,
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
    modulePath: string,
    exportName: string,
    symbolDescriptor: SymbolDescriptor,
    memberName: string,
    memberDescriptor: MemberDescriptor,
  ): RustOutputSymbol {
    const state = getBinderState(binder);
    const cacheKey = `${modulePath}\0${exportName}\0${memberName}`;
    const existing = state.members.get(cacheKey);
    if (existing) {
      return existing;
    }

    const ownerSymbol = getOrCreateSymbol(
      binder,
      modulePath,
      exportName,
      symbolDescriptor,
    );
    const memberSymbol = createMemberSymbolFromDescriptor(
      binder,
      ownerSymbol,
      memberName,
      memberDescriptor,
    );
    state.members.set(cacheKey, memberSymbol);
    return memberSymbol;
  }

  const crateRef: Record<string | symbol, unknown> = {
    [crateFactoryStateSymbol]: crateFactoryState,
  };

  for (const [modulePath, symbols] of Object.entries(descriptor.modules)) {
    const moduleRefs: Record<string, unknown> = {};

    for (const [exportName, symbolDescriptor] of Object.entries(symbols)) {
      const symbolRef: LibrarySymbolReference & Record<string, unknown> = {
        [REFKEYABLE]() {
          return getOrCreateSymbol(
            useBinder(),
            modulePath,
            exportName,
            symbolDescriptor,
          ).refkeys[0];
        },
        [TO_SYMBOL]() {
          return getOrCreateSymbol(
            useBinder(),
            modulePath,
            exportName,
            symbolDescriptor,
          );
        },
      };

      if (symbolDescriptor.members) {
        for (const [memberName, memberDescriptor] of Object.entries(
          symbolDescriptor.members,
        )) {
          const memberRef: LibrarySymbolReference = {
            [REFKEYABLE]() {
              return getOrCreateMemberSymbol(
                useBinder(),
                modulePath,
                exportName,
                symbolDescriptor,
                memberName,
                memberDescriptor,
              ).refkeys[0];
            },
            [TO_SYMBOL]() {
              return getOrCreateMemberSymbol(
                useBinder(),
                modulePath,
                exportName,
                symbolDescriptor,
                memberName,
                memberDescriptor,
              );
            },
          };
          symbolRef[memberName] = memberRef;
        }
      }

      moduleRefs[exportName] = symbolRef;

      // Also expose root-module symbols directly on the crate object when
      // their names do not collide with any module path key.
      if (
        modulePath === "" &&
        !Object.prototype.hasOwnProperty.call(descriptor.modules, exportName)
      ) {
        crateRef[exportName] = symbolRef;
      }
    }

    crateRef[modulePath] = moduleRefs;
  }

  return crateRef as CrateRef<CrateDescriptor<TModules>> & ExternalCrate;
}

function getFactoryState(crate: ExternalCrate): CrateFactoryState {
  return crate[crateFactoryStateSymbol] as CrateFactoryState;
}

function createBinderState(
  binder: Binder | undefined,
  descriptor: CrateDescriptor,
  crateFactoryState: CrateFactoryState,
): BinderState {
  const crateScope = createScope(
    RustCrateScope,
    descriptor.name,
    descriptor.version,
    {
      binder,
      builtin: crateFactoryState.builtin,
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
  modulePath: string,
  crateName: string,
): RustModuleScope {
  const normalizedPath = modulePath.trim();
  const existing = state.moduleScopes.get(normalizedPath);
  if (existing) {
    return existing;
  }

  const segments = parseModulePath(normalizedPath);
  if (segments.length === 0) {
    const rootScope = createScope(RustModuleScope, "", state.crateScope, {
      binder: state.crateScope.binder,
      moduleSegments: [],
      metadata: {
        crate: crateName,
      },
    });
    state.moduleScopes.set("", rootScope);
    return rootScope;
  }

  let currentParent: RustCrateScope | RustModuleScope = state.crateScope;
  let currentPath = "";

  for (const segment of segments) {
    currentPath =
      currentPath.length === 0 ? segment : `${currentPath}::${segment}`;

    let nextScope = state.moduleScopes.get(currentPath);
    if (!nextScope) {
      currentParent.addChildModule({ name: segment, pub: true });
      nextScope = createScope(RustModuleScope, segment, currentParent, {
        binder: state.crateScope.binder,
        moduleSegments: [segment],
        metadata: {
          crate: crateName,
        },
      });
      state.moduleScopes.set(currentPath, nextScope);
    }
    currentParent = nextScope;
  }

  const leafScope = currentParent as RustModuleScope;
  state.moduleScopes.set(normalizedPath, leafScope);
  return leafScope;
}

function createSymbolFromDescriptor(
  binder: Binder | undefined,
  moduleScope: RustModuleScope,
  exportName: string,
  descriptor: SymbolDescriptor,
  lazyMemberInitializer: (() => void) | undefined,
): RustOutputSymbol {
  const symbolName = descriptor.name ?? exportName;
  const options = {
    binder,
    refkeys: refkey(),
    visibility: "pub" as const,
    symbolKind: descriptor.kind,
    metadata: descriptor.metadata,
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

  if (descriptor.kind === "module") {
    return createSymbol(RustOutputSymbol, symbolName, moduleScope.types, {
      ...options,
    });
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
  ownerSymbol: RustOutputSymbol,
  memberName: string,
  memberDescriptor: MemberDescriptor,
): RustOutputSymbol {
  const symbolName = memberDescriptor.name ?? memberName;
  const options = {
    binder,
    refkeys: refkey(),
    visibility: "pub" as const,
    symbolKind: memberDescriptor.kind,
    metadata: memberDescriptor.metadata,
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

function parseModulePath(path: string): string[] {
  if (path === "") {
    return [];
  }

  return path
    .split(/::|\//g)
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0);
}
