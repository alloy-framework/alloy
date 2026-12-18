import type { Children, ComponentContext, Ref } from "@alloy-js/core";
import {
  createNamedContext,
  createScope,
  Scope,
  shallowRef,
  SourceDirectory,
  SourceDirectoryContext,
  splitProps,
  useContext,
  Wrap,
} from "@alloy-js/core";
import { join } from "pathe";

import { PackageMetadataContext } from "../context/package-metadata.js";
import type { ExternalPackage } from "../create-package.js";
import { getPackageScope } from "../create-package.js";
import { TSPackageScope } from "../symbols/index.js";
import { modulePath } from "../utils.js";
import type { PackageJsonFileProps } from "./PackageJson.js";
import { PackageJsonFile } from "./PackageJson.js";
import { TSConfigJson } from "./TsConfigJson.js";

export interface PackageDirectoryProps extends PackageJsonFileProps {
  tsConfig?: { outDir?: string };
  children?: Children;
  path?: string;

  /**
   * Optional configuration values for referenced external packages.
   * By default, external packages are added as regular dependencies.
   * However you can specify `peerDependencies` or `devDependencies` to change this behavior.
   * Version can also be specified here to override the configured package version.
   */
  packages?: [
    ExternalPackage,
    {
      version?: string;
      kind?: "dependencies" | "peerDependencies" | "devDependencies";
    },
  ][];
}

export const PackageContext: ComponentContext<PackageContext> =
  createNamedContext("@alloy-js/typescript PackageDirectory");

export function usePackage() {
  const ctx = useContext(PackageContext);
  return ctx;
}

export interface PackageContext {
  scope: TSPackageScope;

  /**
   * A ref for a function that maps a ts file to a JS file.
   */
  outFileMapper: Ref<(path: string) => string>;
}

export function PackageDirectory(props: PackageDirectoryProps) {
  const packageContext = createPackageContext(
    props.name,
    props.version,
    props.path ?? ".",
  );

  const devDeps = props.devDependencies ?? {};
  if (!devDeps["typescript"]) {
    devDeps["typescript"] = "^7.1.1-rc";
  }

  const [_, pkgJsonProps] = splitProps(props, [
    "tsConfig",
    "children",
    "path",
    "devDependencies",
  ]);

  let pkgMeta: PackageMetadataContext | undefined = undefined;
  if (props.packages) {
    pkgMeta = {
      versionSpecifiers: new Map(),
      dependencyType: new Map(),
    };
    for (const [pkg, config] of props.packages) {
      if (!config) {
        throw new Error("Package configuration must be provided");
      }
      if (config.version) {
        pkgMeta.versionSpecifiers.set(getPackageScope(pkg), config.version);
      }
      if (config.kind) {
        pkgMeta.dependencyType.set(getPackageScope(pkg), config.kind);
      }
    }
  }

  return (
    <SourceDirectory path={props.path ?? "."}>
      <PackageContext.Provider value={packageContext}>
        <Scope value={packageContext.scope}>
          <Wrap
            when={!!pkgMeta}
            with={PackageMetadataContext.Provider}
            props={{ value: pkgMeta }}
          >
            <PackageJsonFile {...pkgJsonProps} devDependencies={devDeps} />
            <TSConfigJson {...props.tsConfig} />
            {props.children}
          </Wrap>
        </Scope>
      </PackageContext.Provider>
    </SourceDirectory>
  );
}

function createPackageContext(
  name: string,
  version: string,
  path: string,
): PackageContext {
  const parentDir = useContext(SourceDirectoryContext);
  // todo: this can probably just use context.
  const fullPath = parentDir ? join(parentDir.path, path) : path;

  const scope = createScope(TSPackageScope, name, version, fullPath);

  return {
    scope,
    outFileMapper: shallowRef((path: string) => modulePath(path)),
  };
}
