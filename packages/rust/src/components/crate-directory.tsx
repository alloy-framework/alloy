import {
  createScope,
  Scope,
  Show,
  SourceDirectory,
  type Children,
} from "@alloy-js/core";

import {
  CrateContext,
  type CrateContextValue,
} from "../context/crate-context.jsx";
import {
  RustCrateScope,
  type CrateDependency,
} from "../scopes/rust-crate-scope.js";
import { CargoTomlFile } from "./cargo-toml-file.jsx";

/**
 * Props for {@link CrateDirectory}.
 */
export interface CrateDirectoryProps {
  /**
   * Crate name (used in `Cargo.toml` and cross-crate references).
   */
  name: string;

  /**
   * Directory path relative to the parent directory. Defaults to `"."`.
   */
  path?: string;

  /**
   * Optional subdirectory under the crate root where Rust source files are
   * emitted (e.g., `"src"` for standard Cargo layout). When omitted, children
   * are emitted directly under `path`.
   */
  srcDir?: string;

  /**
   * Crate version string (e.g., `"0.1.0"`).
   */
  version?: string;

  /**
   * Rust edition for the crate (e.g., `"2021"`, `"2024"`). Defaults to `"2021"`.
   */
  edition?: string;

  /**
   * Target crate kind (`"lib"` or `"bin"`). Defaults to `"lib"`.
   */
  crateType?: "lib" | "bin";

  /**
   * Explicit dependencies written into `Cargo.toml` when `includeCargoToml` is enabled.
   */
  dependencies?: Record<string, CrateDependency>;

  /**
   * Whether to automatically emit a `Cargo.toml` manifest at the crate root.
   * Defaults to `false` (opt-in).
   */
  includeCargoToml?: boolean;

  /**
   * Crate source files and module directories.
   */
  children?: Children;
}

/**
 * Root directory component for a Rust crate. Establishes a
 * {@link RustCrateScope} and {@link CrateContext}, optionally nests Rust
 * sources inside `srcDir` (e.g., `src/`), and optionally emits `Cargo.toml`
 * when `includeCargoToml` is enabled.
 *
 * @example
 * ```tsx
 * <Output>
 *   <CrateDirectory name="my_crate" srcDir="src" includeCargoToml>
 *     <SourceFile path="lib.rs" />
 *     <SourceFile path="models.rs" pub>
 *       <Declaration name="User" nameKind="struct" pub>
 *         struct <Name />;
 *       </Declaration>
 *     </SourceFile>
 *   </CrateDirectory>
 * </Output>
 * ```
 */
export function CrateDirectory(props: CrateDirectoryProps): Children {
  const scope = createScope(RustCrateScope, props.name, props.version);
  const context: CrateContextValue = {
    scope,
    name: props.name,
    version: props.version,
    edition: props.edition ?? "2021",
    crateType: props.crateType ?? "lib",
    srcDir: props.srcDir,
  };

  return (
    <SourceDirectory path={props.path ?? "."}>
      <Scope value={scope}>
        <CrateContext.Provider value={context}>
          <Show when={props.srcDir !== undefined}>
            <SourceDirectory path={props.srcDir!}>
              {props.children}
            </SourceDirectory>
          </Show>
          <Show when={props.srcDir === undefined}>{props.children}</Show>
          <Show when={Boolean(props.includeCargoToml)}>
            <CargoTomlFile
              name={props.name}
              version={props.version}
              edition={props.edition}
              crateType={props.crateType}
              srcDir={props.srcDir}
              dependencies={props.dependencies}
            />
          </Show>
        </CrateContext.Provider>
      </Scope>
    </SourceDirectory>
  );
}
