import {
  shallowReactive,
  type Children,
  type OutputScopeOptions,
  type OutputSpace,
} from "@alloy-js/core";

import type { RustVisibilityProps } from "../components/visibility.jsx";
import { RustScopeBase } from "./rust-scope.js";

/**
 * Detailed dependency specification for `Cargo.toml`.
 */
export interface CrateDependencyDetails {
  /**
   * Semver version requirement (e.g., `"1.0"`).
   */
  version: string;

  /**
   * Optional list of Cargo features to enable for this dependency.
   */
  features?: string[];
}

/**
 * Cargo dependency entry: either a version string or a detailed specification.
 */
export type CrateDependency = string | CrateDependencyDetails;

/**
 * Metadata for a child module (`mod foo;`) registered under a crate or module scope.
 */
export interface RustChildModuleDeclaration extends RustVisibilityProps {
  /**
   * Module identifier name (without `.rs`).
   */
  name: string;

  /**
   * Optional attributes (e.g., `#[cfg(test)]`) rendered above the `mod` item.
   */
  attributes?: Children[];
}

/**
 * Options for constructing a {@link RustCrateScope}.
 */
export interface RustCrateScopeOptions extends OutputScopeOptions {
  /**
   * Whether this crate represents a Rust built-in/standard crate (`std`, `core`,
   * `alloc`) that should not be added to `Cargo.toml` dependencies.
   */
  builtin?: boolean;
}

/**
 * Root scope for a Rust crate. Tracks top-level `types` and `values`
 * declaration spaces, child module declarations, and crate dependencies.
 */
export class RustCrateScope extends RustScopeBase {
  public static readonly declarationSpaces: readonly string[] = [
    "types",
    "values",
  ];

  #version: string | undefined;
  #builtin: boolean;
  #childModules = shallowReactive<Map<string, RustChildModuleDeclaration>>(
    new Map(),
  );
  #dependencies = shallowReactive<Map<string, CrateDependency>>(new Map());

  constructor(
    name: string,
    version?: string,
    options: RustCrateScopeOptions = {},
  ) {
    super(name, undefined, options);
    this.#version = version;
    this.#builtin = options.builtin ?? false;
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

  override get enclosingCrate(): RustCrateScope {
    return this;
  }

  /**
   * Child modules registered under this crate root (rendered in `lib.rs`/`main.rs`).
   */
  get childModules(): Map<string, RustChildModuleDeclaration> {
    return this.#childModules;
  }

  /**
   * Register a child module declaration if not already present.
   */
  addChildModule(
    declaration: RustChildModuleDeclaration,
  ): RustChildModuleDeclaration {
    const existing = this.#childModules.get(declaration.name);
    if (existing) {
      return existing;
    }

    this.#childModules.set(declaration.name, declaration);
    return declaration;
  }

  /**
   * External crate dependencies referenced by modules in this crate.
   */
  get dependencies(): Map<string, CrateDependency> {
    return this.#dependencies;
  }

  /**
   * Record an external crate dependency if not already present.
   */
  addDependency(name: string, dependency: CrateDependency): CrateDependency {
    const existing = this.#dependencies.get(name);
    if (existing) {
      return existing;
    }

    this.#dependencies.set(name, dependency);
    return dependency;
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
