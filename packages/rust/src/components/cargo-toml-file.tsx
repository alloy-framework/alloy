import {
  code,
  For,
  memo,
  Show,
  SourceFile,
  type Children,
} from "@alloy-js/core";

import { useCrateContext } from "../context/crate-context.jsx";
import type { CrateDependency } from "../scopes/rust-crate-scope.js";

export type { CrateDependency };

/**
 * Props for {@link CargoTomlFile}.
 */
export interface CargoTomlFileProps {
  /**
   * Package name written to `[package].name`.
   */
  name: string;

  /**
   * Package version written to `[package].version`. Defaults to `"0.1.0"`.
   */
  version?: string;

  /**
   * Rust edition written to `[package].edition`. Defaults to `"2021"`.
   */
  edition?: string;

  /**
   * Override crate target kind (`"lib"` or `"bin"`). Falls back to the
   * enclosing {@link CrateContext}'s `crateType` or `"lib"`.
   */
  crateType?: "lib" | "bin";

  /**
   * Override source directory prefix (e.g., `"src"`). Falls back to the
   * enclosing {@link CrateContext}'s `srcDir`.
   */
  srcDir?: string;

  /**
   * Explicit Cargo dependencies merged on top of dependencies automatically
   * discovered through cross-crate references.
   */
  dependencies?: Record<string, CrateDependency>;
}

function renderDependency(dependency: CrateDependency): string {
  if (typeof dependency === "string") {
    return `"${dependency}"`;
  }

  if (!dependency.features || dependency.features.length === 0) {
    return `{ version = "${dependency.version}" }`;
  }

  const sortedFeatures = [...dependency.features].sort((left, right) =>
    left.localeCompare(right),
  );
  return `{ version = "${dependency.version}", features = ["${sortedFeatures.join('", "')}"] }`;
}

/**
 * Emits a `Cargo.toml` manifest file for a Rust crate, automatically merging
 * external crate dependencies referenced anywhere in the enclosing
 * {@link CrateDirectory} with explicitly declared `dependencies`.
 *
 * @example
 * ```tsx
 * <CrateDirectory name="my_crate" version="0.2.0" edition="2024">
 *   <CargoTomlFile name="my_crate" version="0.2.0" edition="2024" />
 * </CrateDirectory>
 * ```
 */
export function CargoTomlFile(props: CargoTomlFileProps): Children {
  const crate = useCrateContext();
  const content = memo(() => {
    const mergedDependencies = new Map<string, CrateDependency>();

    if (crate) {
      for (const [name, dependency] of crate.scope.dependencies) {
        mergedDependencies.set(name, dependency);
      }
    }

    for (const [name, dependency] of Object.entries(props.dependencies ?? {})) {
      mergedDependencies.set(name, dependency);
    }

    const sortedDependencies = [...mergedDependencies.entries()].sort(
      ([left], [right]) => left.localeCompare(right),
    );
    const crateType = props.crateType ?? crate?.crateType ?? "lib";
    const crateName = crate?.name ?? props.name;
    const rawSrcDir = props.srcDir ?? crate?.srcDir;
    const srcPrefix =
      rawSrcDir && rawSrcDir.replace(/\/+$/, "").length > 0
        ? `${rawSrcDir.replace(/\/+$/, "")}/`
        : "";

    return (
      <>
        {code`
          [package]
          name = "${props.name}"
          version = "${props.version ?? "0.1.0"}"
          edition = "${props.edition ?? "2021"}"
        `}
        <hbr />
        <hbr />
        <Show when={crateType === "bin"}>
          {code`
            [[bin]]
            name = "${crateName}"
            path = "${srcPrefix}main.rs"
          `}
        </Show>
        <Show when={crateType !== "bin"}>
          {code`
            [lib]
            path = "${srcPrefix}lib.rs"
          `}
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
