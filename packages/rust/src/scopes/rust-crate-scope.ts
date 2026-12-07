import {
  shallowReactive,
  track,
  TrackOpTypes,
  trigger,
  TriggerOpTypes,
  type OutputScopeOptions,
} from "@alloy-js/core";

import {
  RustModuleScope,
  type RustChildModuleDeclaration,
} from "./rust-module-scope.js";

export type { RustChildModuleDeclaration };

/**
 * Detailed dependency specification for `Cargo.toml`.
 */
export interface CrateDependencyDetails {
  /**
   * Semver version requirement (e.g., `"1.0"`). Optional when `path` or
   * `workspace` is specified.
   */
  version?: string;

  /**
   * Optional list of Cargo features to enable for this dependency.
   */
  features?: string[];

  /**
   * Whether to enable the dependency's default features (`default-features`).
   */
  defaultFeatures?: boolean;

  /**
   * Whether the dependency is optional (`optional = true`).
   */
  optional?: boolean;

  /**
   * Local filesystem path for a path dependency (`path = "..."`).
   */
  path?: string;

  /**
   * Whether to inherit the dependency specification from the Cargo workspace
   * (`workspace = true`).
   */
  workspace?: boolean;

  /**
   * Renamed Cargo package name (`package = "..."`).
   */
  package?: string;
}

/**
 * Cargo dependency entry: either a version string or a detailed specification.
 */
export type CrateDependency = string | CrateDependencyDetails;

/**
 * Options for constructing a {@link RustCrateScope}.
 */
export interface RustCrateScopeOptions extends OutputScopeOptions {
  /**
   * Whether this crate represents a Rust built-in/standard crate (`std`, `core`,
   * `alloc`) that should not be added to `Cargo.toml` dependencies.
   */
  builtin?: boolean;

  /**
   * Whether referencing this crate requires an explicit `extern crate <name>;`
   * declaration at the consuming crate root (e.g., `alloc` in `#![no_std]` or
   * standard crates, since `alloc` is not in Rust's automatic extern prelude).
   */
  needsExternCrate?: boolean;

  /**
   * Cargo package name when different from the crate name (e.g.,
   * `"async-trait"` for crate identifier `"async_trait"`, or renamed dependency
   * package `"http"` when `name` is `"http_v1"`).
   */
  package?: string;

  /**
   * Crate-level Cargo features enabled whenever any symbol from this crate is
   * referenced.
   */
  features?: readonly string[];

  /**
   * When this scope represents a binary target (`main.rs`) co-located inside a
   * library crate, points to the sibling library {@link RustCrateScope}.
   * References from the binary target to the library emit `use <crate_ident>::...;`
   * without adding the crate to its own `Cargo.toml` `[dependencies]`.
   */
  binaryForCrate?: RustCrateScope;
}

function toDependencyDetails(dep: CrateDependency): CrateDependencyDetails {
  return typeof dep === "string" ? { version: dep } : dep;
}

function hasExtraDetails(details: CrateDependencyDetails): boolean {
  return (
    (details.features !== undefined && details.features.length > 0) ||
    details.defaultFeatures !== undefined ||
    details.optional !== undefined ||
    details.path !== undefined ||
    details.workspace !== undefined ||
    details.package !== undefined
  );
}

/**
 * Merge two {@link CrateDependency} entries for the same crate, combining
 * `features` arrays and preserving the more specific version and metadata
 * fields.
 */
export function mergeCrateDependencies(
  base: CrateDependency,
  incoming: CrateDependency,
): CrateDependency {
  const left = toDependencyDetails(base);
  const right = toDependencyDetails(incoming);

  const version =
    right.version !== undefined && right.version !== "*"
      ? right.version
      : (left.version ?? right.version);

  const featureSet = new Set<string>([
    ...(left.features ?? []),
    ...(right.features ?? []),
  ]);
  const features =
    featureSet.size > 0
      ? [...featureSet].sort((a, b) => a.localeCompare(b))
      : undefined;

  const merged: CrateDependencyDetails = {
    ...(version !== undefined ? { version } : {}),
    ...(features !== undefined ? { features } : {}),
    ...(right.defaultFeatures !== undefined
      ? { defaultFeatures: right.defaultFeatures }
      : left.defaultFeatures !== undefined
        ? { defaultFeatures: left.defaultFeatures }
        : {}),
    ...(right.optional !== undefined
      ? { optional: right.optional }
      : left.optional !== undefined
        ? { optional: left.optional }
        : {}),
    ...(right.path !== undefined
      ? { path: right.path }
      : left.path !== undefined
        ? { path: left.path }
        : {}),
    ...(right.workspace !== undefined
      ? { workspace: right.workspace }
      : left.workspace !== undefined
        ? { workspace: left.workspace }
        : {}),
    ...(right.package !== undefined
      ? { package: right.package }
      : left.package !== undefined
        ? { package: left.package }
        : {}),
  };

  if (
    !hasExtraDetails(merged) &&
    typeof base === "string" &&
    typeof incoming === "string" &&
    merged.version !== undefined
  ) {
    return merged.version;
  }

  return merged;
}

/**
 * Root scope for a Rust crate. Extends {@link RustModuleScope} because the
 * crate root (`lib.rs` / `main.rs`) IS the crate's root module (`crate`),
 * sharing `types`, `values`, `imports`, and `childModules`, while also tracking
 * crate version, builtin status, and refcounted external crate dependencies.
 */
export class RustCrateScope extends RustModuleScope {
  #version: string | undefined;
  #builtin: boolean;
  #needsExternCrate: boolean;
  #package: string | undefined;
  #features: readonly string[] | undefined;
  #binaryForCrate: RustCrateScope | undefined;
  #libRootCount = 0;
  #binRootCount = 0;
  #externCrates = shallowReactive<Set<string>>(new Set());
  #externCrateCounts = new Map<string, number>();
  #dependencies = shallowReactive<Map<string, CrateDependency>>(new Map());
  #dependencyEntries = new Map<string, CrateDependency[]>();

  constructor(
    name: string,
    version?: string,
    options: RustCrateScopeOptions = {},
  ) {
    super(name, undefined, {
      ...options,
      moduleSegments: [],
      visibility: "pub",
    });
    this.#version = version;
    this.#builtin = options.builtin ?? false;
    this.#needsExternCrate = options.needsExternCrate ?? false;
    this.#package = options.package;
    this.#features = options.features ? [...options.features] : undefined;
    this.#binaryForCrate = options.binaryForCrate;
  }

  /**
   * Crate version string, if specified.
   */
  get version(): string | undefined {
    return this.#version;
  }

  /**
   * Whether this crate is a Rust built-in crate (`std`, `core`, `alloc`).
   */
  get builtin(): boolean {
    return this.#builtin;
  }

  /**
   * Whether referencing this crate requires an explicit `extern crate <name>;`
   * item at the consuming crate root (e.g., `alloc`).
   */
  get needsExternCrate(): boolean {
    return this.#needsExternCrate;
  }

  /**
   * Cargo package name when different from the crate name, if specified.
   */
  get package(): string | undefined {
    return this.#package;
  }

  /**
   * Default Cargo features enabled whenever symbols from this crate are
   * referenced, if specified.
   */
  get features(): readonly string[] | undefined {
    return this.#features;
  }

  /**
   * Sibling library crate scope when this scope represents a co-located binary
   * target (`main.rs` alongside `lib.rs` in the same package).
   */
  get binaryForCrate(): RustCrateScope | undefined {
    return this.#binaryForCrate;
  }

  /**
   * Whether at least one `lib.rs` root source file is mounted in this crate.
   *
   * @reactive
   * @internal
   */
  get hasLibRoot(): boolean {
    track(this, TrackOpTypes.GET, "hasLibRoot");
    return this.#libRootCount > 0;
  }

  /**
   * Whether at least one `main.rs` binary root source file is mounted in this crate.
   *
   * @reactive
   * @internal
   */
  get hasBinRoot(): boolean {
    track(this, TrackOpTypes.GET, "hasBinRoot");
    return this.#binRootCount > 0;
  }

  /**
   * Register a mounted `lib.rs` root file, returning an idempotent cleanup
   * callback for `onCleanup`.
   *
   * @internal
   */
  registerLibRoot(): () => void {
    const prev = this.#libRootCount > 0;
    this.#libRootCount++;
    if (!prev) {
      trigger(this, TriggerOpTypes.SET, "hasLibRoot", true, false);
    }
    let released = false;
    return () => {
      if (released) {
        return;
      }
      released = true;
      this.#libRootCount = Math.max(0, this.#libRootCount - 1);
      if (this.#libRootCount === 0) {
        trigger(this, TriggerOpTypes.SET, "hasLibRoot", false, true);
      }
    };
  }

  /**
   * Register a mounted `main.rs` binary root file, returning an idempotent
   * cleanup callback for `onCleanup`.
   *
   * @internal
   */
  registerBinRoot(): () => void {
    const prev = this.#binRootCount > 0;
    this.#binRootCount++;
    if (!prev) {
      trigger(this, TriggerOpTypes.SET, "hasBinRoot", true, false);
    }
    let released = false;
    return () => {
      if (released) {
        return;
      }
      released = true;
      this.#binRootCount = Math.max(0, this.#binRootCount - 1);
      if (this.#binRootCount === 0) {
        trigger(this, TriggerOpTypes.SET, "hasBinRoot", false, true);
      }
    };
  }

  override get enclosingCrate(): RustCrateScope {
    return this;
  }

  /**
   * Crate identifiers that must be declared with `extern crate <ident>;` at
   * this crate's root (`lib.rs` / `main.rs`), e.g., `"alloc"`.
   */
  get externCrates(): ReadonlySet<string> {
    return this.#externCrates;
  }

  /**
   * Register a refcounted `extern crate <crateIdent>;` declaration on this
   * crate root.
   */
  addExternCrate(crateIdent: string): void {
    const count = this.#externCrateCounts.get(crateIdent) ?? 0;
    this.#externCrateCounts.set(crateIdent, count + 1);
    if (count === 0) {
      this.#externCrates.add(crateIdent);
    }
  }

  /**
   * Release one reference to an `extern crate <crateIdent>;` declaration. When
   * the count reaches zero, removes it from {@link RustCrateScope.externCrates}.
   */
  removeExternCrate(crateIdent: string): void {
    const count = this.#externCrateCounts.get(crateIdent);
    if (count === undefined) {
      return;
    }
    if (count <= 1) {
      this.#externCrateCounts.delete(crateIdent);
      this.#externCrates.delete(crateIdent);
    } else {
      this.#externCrateCounts.set(crateIdent, count - 1);
    }
  }

  /**
   * External crate dependencies referenced by modules in this crate.
   */
  get dependencies(): Map<string, CrateDependency> {
    return this.#dependencies;
  }

  /**
   * Record an external crate dependency, merging features and metadata when
   * called multiple times for the same crate. Each call increments the
   * dependency's reference list so {@link RustCrateScope.removeDependency} can
   * cleanly release conditional references on unmount.
   */
  addDependency(name: string, dependency: CrateDependency): CrateDependency {
    let entries = this.#dependencyEntries.get(name);
    if (!entries) {
      entries = [];
      this.#dependencyEntries.set(name, entries);
    }
    entries.push(dependency);
    return this.#recomputeDependency(name, entries)!;
  }

  /**
   * Remove one previously added dependency entry for `name`. When no entries
   * remain, deletes `name` from {@link RustCrateScope.dependencies}.
   */
  removeDependency(name: string, dependency?: CrateDependency): void {
    const entries = this.#dependencyEntries.get(name);
    if (!entries || entries.length === 0) {
      return;
    }

    if (dependency !== undefined) {
      const idx = entries.indexOf(dependency);
      if (idx >= 0) {
        entries.splice(idx, 1);
      } else {
        entries.pop();
      }
    } else {
      entries.pop();
    }

    if (entries.length === 0) {
      this.#dependencyEntries.delete(name);
      this.#dependencies.delete(name);
    } else {
      this.#recomputeDependency(name, entries);
    }
  }

  #recomputeDependency(
    name: string,
    entries: CrateDependency[],
  ): CrateDependency | undefined {
    if (entries.length === 0) {
      return undefined;
    }
    let merged = entries[0];
    for (let i = 1; i < entries.length; i++) {
      merged = mergeCrateDependencies(merged, entries[i]);
    }
    this.#dependencies.set(name, merged);
    return merged;
  }
}
