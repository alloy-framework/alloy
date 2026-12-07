import {
  code,
  For,
  memo,
  Show,
  SourceFile,
  type Children,
} from "@alloy-js/core";

import { useCrateContext } from "../context/crate-context.jsx";
import {
  mergeCrateDependencies,
  type CrateDependency,
} from "../scopes/rust-crate-scope.js";

export type { CrateDependency };

/**
 * Props for {@link CargoTomlFile}.
 */
export interface CargoTomlFileProps {
  /**
   * Package name written to `[package].name`. When omitted, inherited from the
   * enclosing {@link CrateContext}.
   */
  name?: string;

  /**
   * Package version written to `[package].version`. Falls back to the
   * enclosing {@link CrateContext}'s `version` or `"0.1.0"`.
   */
  version?: string;

  /**
   * Rust edition written to `[package].edition`. Falls back to the enclosing
   * {@link CrateContext}'s `edition` or `"2021"`.
   */
  edition?: string;

  /**
   * Override crate target kind (`"lib"` or `"bin"`). Falls back to the
   * enclosing {@link CrateContext}'s `crateType` or `"lib"`.
   */
  crateType?: "lib" | "bin";

  /**
   * Override source directory prefix (e.g., `"src"` or `null` for flat layout).
   * Falls back to the enclosing {@link CrateContext}'s `srcDir`.
   */
  srcDir?: string | null;

  /**
   * Explicit Cargo dependencies merged with dependencies automatically
   * discovered through cross-crate references (including unioning `features`).
   */
  dependencies?: Record<string, CrateDependency>;
}

function renderDependency(dependency: CrateDependency): string {
  if (typeof dependency === "string") {
    return `"${dependency}"`;
  }

  const fields: string[] = [];

  if (dependency.workspace) {
    fields.push("workspace = true");
  }
  if (dependency.version !== undefined) {
    fields.push(`version = "${dependency.version}"`);
  }
  if (dependency.package !== undefined) {
    fields.push(`package = "${dependency.package}"`);
  }
  if (dependency.path !== undefined) {
    fields.push(`path = "${dependency.path}"`);
  }
  if (dependency.defaultFeatures !== undefined) {
    fields.push(`default-features = ${dependency.defaultFeatures}`);
  }
  if (dependency.features && dependency.features.length > 0) {
    const sortedFeatures = [...dependency.features].sort((left, right) =>
      left.localeCompare(right),
    );
    fields.push(`features = ["${sortedFeatures.join('", "')}"]`);
  }
  if (dependency.optional !== undefined) {
    fields.push(`optional = ${dependency.optional}`);
  }

  return `{ ${fields.join(", ")} }`;
}

/**
 * Emits a `Cargo.toml` manifest file for a Rust crate, inheriting metadata
 * from the enclosing {@link CrateContext} when omitted and merging external
 * crate dependencies (including feature lists) with explicit `dependencies`.
 *
 * Omits redundant `[lib]` / `[[bin]]` sections when using Cargo's standard
 * `src/lib.rs` or `src/main.rs` layout.
 *
 * @example
 * ```tsx
 * <CrateDirectory name="my_crate" version="0.2.0" edition="2024" includeCargoToml={false}>
 *   <CargoTomlFile />
 * </CrateDirectory>
 * ```
 */
export function CargoTomlFile(props: CargoTomlFileProps): Children {
  const crate = useCrateContext();
  const content = memo(() => {
    const pkgName = props.name ?? crate?.name;
    if (!pkgName) {
      throw new Error(
        "CargoTomlFile requires a 'name' prop or an enclosing CrateDirectory.",
      );
    }

    const version = props.version ?? crate?.version ?? "0.1.0";
    const edition = props.edition ?? crate?.edition ?? "2021";
    const crateType = props.crateType ?? crate?.crateType ?? "lib";
    const rawSrcDir =
      props.srcDir === null
        ? undefined
        : (props.srcDir ?? (crate ? crate.srcDir : "src"));
    const normalizedSrcDir = rawSrcDir?.replace(/\/+$/, "");

    const mergedDependencies = new Map<string, CrateDependency>();

    if (crate) {
      for (const [name, dependency] of crate.scope.dependencies) {
        mergedDependencies.set(name, dependency);
      }
    }

    for (const [name, dependency] of Object.entries(props.dependencies ?? {})) {
      const existing = mergedDependencies.get(name);
      mergedDependencies.set(
        name,
        existing ? mergeCrateDependencies(existing, dependency) : dependency,
      );
    }

    const sortedDependencies = [...mergedDependencies.entries()].sort(
      ([left], [right]) => left.localeCompare(right),
    );

    const isStandardSrcLayout = normalizedSrcDir === "src";
    const srcPrefix =
      normalizedSrcDir && normalizedSrcDir.length > 0
        ? `${normalizedSrcDir}/`
        : "";

    return (
      <>
        {code`
          [package]
          name = "${pkgName}"
          version = "${version}"
          edition = "${edition}"
        `}
        <Show when={!isStandardSrcLayout}>
          <hbr />
          <hbr />
          <Show when={crateType === "bin"}>
            {code`
              [[bin]]
              name = "${pkgName}"
              path = "${srcPrefix}main.rs"
            `}
          </Show>
          <Show when={crateType !== "bin"}>
            {code`
              [lib]
              path = "${srcPrefix}lib.rs"
            `}
          </Show>
        </Show>
        <Show when={sortedDependencies.length > 0}>
          <hbr />
          <hbr />
          [dependencies]
          <hbr />
          <For each={sortedDependencies} hardline>
            {([name, dependency]) =>
              code`${name} = ${renderDependency(dependency)}`
            }
          </For>
        </Show>
      </>
    );
  });

  return (
    <SourceFile path="Cargo.toml" filetype="toml">
      {content}
    </SourceFile>
  );
}
