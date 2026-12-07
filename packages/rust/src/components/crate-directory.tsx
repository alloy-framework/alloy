import {
  computed,
  createScope,
  Scope,
  Show,
  SourceDirectory,
  Wrap,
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
   * Subdirectory under the crate root where Rust source files are emitted.
   * Defaults to `"src"` (standard Cargo layout). Pass `null` for a flat layout
   * directly under `path`.
   */
  srcDir?: string | null;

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
   * Explicit dependencies merged into `Cargo.toml` when `includeCargoToml` is enabled.
   */
  dependencies?: Record<string, CrateDependency>;

  /**
   * Whether to automatically emit a `Cargo.toml` manifest at the crate root.
   * Defaults to `true`. Pass `false` to opt out.
   */
  includeCargoToml?: boolean;

  /**
   * Crate source files and module directories.
   */
  children?: Children;
}

/**
 * Root directory component for a Rust crate. Establishes a
 * {@link RustCrateScope} and reactive {@link CrateContext}, places Rust
 * sources inside `src/` by default (pass `srcDir={null}` for a flat layout),
 * and emits `Cargo.toml` by default (pass `includeCargoToml={false}` to opt out).
 *
 * @example
 * ```tsx
 * <Output>
 *   <CrateDirectory name="my_crate">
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
  const resolvedSrcDir = computed(() => {
    if (props.srcDir === null || props.srcDir === "") {
      return undefined;
    }
    return props.srcDir ?? "src";
  });

  const context: CrateContextValue = {
    scope,
    get name() {
      return props.name;
    },
    get version() {
      return props.version;
    },
    get edition() {
      return props.edition ?? "2021";
    },
    get crateType() {
      return props.crateType ?? "lib";
    },
    get srcDir() {
      return resolvedSrcDir.value;
    },
  };

  return (
    <SourceDirectory path={props.path ?? "."}>
      <Scope value={scope}>
        <CrateContext.Provider value={context}>
          <Wrap
            when={resolvedSrcDir.value !== undefined}
            with={SourceDirectory}
            props={{ path: resolvedSrcDir.value ?? "src" }}
          >
            {props.children}
          </Wrap>
          <Show when={props.includeCargoToml ?? true}>
            <CargoTomlFile dependencies={props.dependencies} />
          </Show>
        </CrateContext.Provider>
      </Scope>
    </SourceDirectory>
  );
}
