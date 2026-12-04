import {
  createNamedContext,
  useContext,
  type ComponentContext,
} from "@alloy-js/core";

import type { RustCrateScope } from "../scopes/rust-crate-scope.js";

/**
 * Context value describing the enclosing Rust crate.
 */
export interface CrateContextValue {
  /**
   * The crate's root scope.
   */
  scope: RustCrateScope;

  /**
   * The crate name (as declared in `Cargo.toml`).
   */
  name: string;

  /**
   * Optional crate version string (e.g., `"0.1.0"`).
   */
  version?: string;

  /**
   * The Rust edition used by this crate (e.g., `"2021"`, `"2024"`).
   */
  edition: string;

  /**
   * Whether the crate is a library (`"lib"`) or binary (`"bin"`) crate.
   */
  crateType: "lib" | "bin";

  /**
   * Optional subdirectory holding crate source files (e.g., `"src"`).
   */
  srcDir?: string;
}

/**
 * Context providing metadata about the enclosing {@link CrateDirectory}.
 */
export const CrateContext: ComponentContext<CrateContextValue> =
  createNamedContext("RustCrate");

/**
 * Retrieve the enclosing Rust crate context, if rendered inside a
 * `CrateDirectory`.
 */
export function useCrateContext(): CrateContextValue | undefined {
  return useContext(CrateContext);
}
