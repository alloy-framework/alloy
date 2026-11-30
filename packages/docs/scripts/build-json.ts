import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

import {
  render,
  stc,
  type ContentOutputFile,
  type OutputDirectory,
} from "@alloy-js/core";
import { Output, SourceDirectory } from "@alloy-js/core/stc";
import {
  Application,
  DeclarationReflection,
  ReflectionKind,
  type ProjectReflection,
  type SomeType,
} from "typedoc";

import {
  ComponentDoc,
  ContextDoc,
  FunctionDoc,
  PackageDocs,
  TypeDoc,
  VariableDoc,
} from "./components/stc/index.js";
import { ApiModelContext } from "./contexts/api-model.js";
import { ContentRootDir } from "./contexts/content-root-dir.js";
import { ImportPathContext } from "./contexts/import-path.js";
import { getSignatures } from "./utils.js";

const rootDir = resolve(import.meta.dirname, "../src/content/docs");
const docPath = resolve(rootDir, "reference");
const repoRoot = resolve(import.meta.dirname, "../../..");

// Step 1: Run TypeDoc programmatically to extract live reflection data
console.time("typedoc");
const app = await Application.bootstrapWithPlugins({
  options: resolve(repoRoot, "typedoc.json"),
  logLevel: "Error",
});
const project = await app.convert();
if (!project) {
  throw new Error("TypeDoc failed to convert the project.");
}
console.timeEnd("typedoc");

export type DocumentationApi =
  | FunctionApi
  | VariableApi
  | ComponentApi
  | ContextApi
  | TypeApi;

export interface FunctionApi {
  kind: "function";
  fn: DeclarationReflection;
}

export interface VariableApi {
  kind: "variable";
  variable: DeclarationReflection;
}

export interface ComponentApi {
  kind: "component";
  componentFunction: DeclarationReflection;
  componentProps: DeclarationReflection[];
}

export interface ContextApi {
  kind: "context";
  name: string;
  contextVariable: DeclarationReflection;
  contextInterface: DeclarationReflection | string;
  contextAccessor?: DeclarationReflection;
  contextFactory?: DeclarationReflection;
}

export interface TypeApi {
  kind: "type";
  type: DeclarationReflection;
}

interface PackageStructure {
  contexts: ContextApi[];
  functions: FunctionApi[];
  variables: VariableApi[];
  components: ComponentApi[];
  types: TypeApi[];
}

interface EntryPoint {
  parentPackage: string;
  importPath: string;
  subdirectory: string;
  record: PackageStructure;
}

// Step 2: Classify reflections into doc categories
console.time("queryApis");
const { packages, entryPoints } = queryProject(project);
console.timeEnd("queryApis");

function renderPackageRecord(record: PackageStructure) {
  return [
    SourceDirectory({ path: "components" }).children(
      record.components.map((component) => ComponentDoc({ component })),
    ),
    SourceDirectory({ path: "functions" }).children(
      record.functions.map((fn) => FunctionDoc({ fn })),
    ),
    SourceDirectory({ path: "contexts" }).children(
      record.contexts.map((context) => ContextDoc({ context })),
    ),
    SourceDirectory({ path: "types" }).children(
      record.types.map((type) => TypeDoc({ type })),
    ),
    SourceDirectory({ path: "variables" }).children(
      record.variables.map((variable) => VariableDoc({ variable })),
    ),
  ];
}

// Step 3: Render MDX with Alloy and write to disk
console.time("render");
const sfs = render(
  Output({ basePath: docPath }).children(
    stc(ApiModelContext.Provider)({ value: project }).children(
      stc(ContentRootDir.Provider)({ value: rootDir }).children(
        Object.entries(packages).map(([name, record]) => {
          const pkgEntryPoints = entryPoints.filter(
            (ep) => ep.parentPackage === name,
          );

          return PackageDocs({ name }).children(
            renderPackageRecord(record),
            pkgEntryPoints.map((ep) =>
              SourceDirectory({ path: ep.subdirectory }).children(
                stc(ImportPathContext.Provider)({
                  value: ep.importPath,
                }).children(renderPackageRecord(ep.record)),
              ),
            ),
          );
        }),
      ),
    ),
  ),
);
console.timeEnd("render");

console.time("writeFiles");
rmSync(docPath, { recursive: true, force: true });
writeSourceFiles(sfs);
console.timeEnd("writeFiles");

function writeSourceFiles(sfs: OutputDirectory) {
  for (const item of sfs.contents) {
    switch (item.kind) {
      case "directory":
        mkdirSync(item.path, { recursive: true });
        writeSourceFiles(item);
        break;
      case "file":
        writeFileSync(item.path, (item as ContentOutputFile).contents);
        break;
    }
  }
}

// --- Query logic ---

function queryProject(project: ProjectReflection): {
  packages: Record<string, PackageStructure>;
  entryPoints: EntryPoint[];
} {
  const packages: Record<string, PackageStructure> = {};
  const entryPoints: EntryPoint[] = [];

  for (const pkgReflection of project.children ?? []) {
    if (pkgReflection.kind !== ReflectionKind.Module) continue;
    const shortName = pkgReflection.name.replace(/^@alloy-js\//, "");

    const children = pkgReflection.children ?? [];
    const subModules = children.filter((c) => c.kind === ReflectionKind.Module);

    if (subModules.length > 0) {
      // Multi-entrypoint package: main entry point has name "".
      const mainModule = subModules.find((m) => m.name === "");
      packages[shortName] = queryMembers(mainModule?.children ?? []);

      if (pkgReflection.name === "@alloy-js/core") {
        const testingModule = subModules.find((m) => m.name === "testing");
        if (testingModule?.children?.length) {
          entryPoints.push({
            parentPackage: "core",
            importPath: "@alloy-js/core/testing",
            subdirectory: "testing",
            record: queryMembers(testingModule.children),
          });
        }
      }
    } else {
      // Single-entrypoint package (e.g. @alloy-js/python): exports are direct children.
      packages[shortName] = queryMembers(children);
    }
  }

  return { packages, entryPoints };
}

function queryMembers(rawMembers: DeclarationReflection[]): PackageStructure {
  // Exclude symbols re-exported directly from external packages (e.g. @vue/reactivity).
  const members = rawMembers.filter(
    (m) => !m.sources?.[0]?.fileName?.includes("node_modules"),
  );
  const packageRecord: PackageStructure = {
    contexts: [],
    functions: [],
    variables: [],
    components: [],
    types: [],
  };

  // Phase 1: discover contexts
  const contextsByName = new Map<string, ContextApi>();
  const contextApis = new Set<DeclarationReflection>();
  const propTypes = new Set<DeclarationReflection>();

  for (const member of members) {
    if (member.kind !== ReflectionKind.Variable) continue;
    const nameMatch = member.name.match(/(\w+)Context/);
    if (!nameMatch) continue;

    if (
      member.type?.type !== "reference" ||
      member.type.name !== "ComponentContext"
    ) {
      continue;
    }

    const contextName = nameMatch[1];
    const typeArg = member.type.typeArguments?.[0];
    let contextInterface: DeclarationReflection | string;
    if (
      typeArg?.type === "reference" &&
      typeArg.reflection instanceof DeclarationReflection
    ) {
      contextInterface = typeArg.reflection;
    } else {
      contextInterface = typeArg ? typeArg.toString() : "unknown";
    }

    const record: ContextApi = {
      kind: "context",
      name: contextName,
      contextVariable: member,
      contextInterface,
    };

    packageRecord.contexts.push(record);
    contextsByName.set(contextName, record);
    contextApis.add(member);
    if (
      typeof contextInterface !== "string" &&
      contextInterface.name === member.name
    ) {
      contextApis.add(contextInterface);
    }
  }

  // Phase 2: collect functions, components, variables, and enums
  for (const member of members) {
    if (contextApis.has(member)) continue;

    const isCallable =
      member.kind === ReflectionKind.Function ||
      (member.kind === ReflectionKind.Variable &&
        getSignatures(member).length > 0);

    if (isCallable) {
      if (member.name.startsWith("use")) {
        const contextRecord = contextsByName.get(member.name.slice(3));
        if (contextRecord) {
          contextRecord.contextAccessor = member;
          continue;
        }
      }

      const contextFactoryMatch = member.name.match(/^create(\w+)Context$/);
      if (contextFactoryMatch) {
        const contextRecord = contextsByName.get(contextFactoryMatch[1]);
        if (contextRecord) {
          contextRecord.contextFactory = member;
          continue;
        }
      }

      if (isComponent(member)) {
        const componentPropTypes = findComponentPropTypes(member);
        for (const pt of componentPropTypes) {
          propTypes.add(pt);
        }
        packageRecord.components.push({
          kind: "component",
          componentFunction: member,
          componentProps: componentPropTypes,
        });
      } else {
        packageRecord.functions.push({
          kind: "function",
          fn: member,
        });
      }
    } else if (
      member.kind === ReflectionKind.Variable ||
      member.kind === ReflectionKind.Enum
    ) {
      packageRecord.variables.push({
        kind: "variable",
        variable: member,
      });
    }
  }

  // Phase 3: collect interfaces, type aliases, and classes
  for (const member of members) {
    if (contextApis.has(member) || propTypes.has(member)) continue;
    switch (member.kind) {
      case ReflectionKind.Interface:
      case ReflectionKind.TypeAlias:
      case ReflectionKind.Class:
        packageRecord.types.push({
          kind: "type",
          type: member,
        });
        break;
    }
  }

  return packageRecord;
}

function isComponent(fn: DeclarationReflection): boolean {
  const fileName = fn.sources?.[0]?.fileName;
  return Boolean(fileName && fileName.includes("components"));
}

function findComponentPropTypes(
  fn: DeclarationReflection,
): DeclarationReflection[] {
  const firstParam = getSignatures(fn)[0]?.parameters?.[0];
  if (!firstParam?.type || firstParam.type.type !== "reference") return [];

  const resolved = firstParam.type.reflection;
  if (!(resolved instanceof DeclarationReflection)) return [];

  if (resolved.kind === ReflectionKind.Interface) {
    return [resolved];
  }
  if (resolved.kind === ReflectionKind.TypeAlias && resolved.type) {
    const interfaces: DeclarationReflection[] = [];
    collectReferencedInterfaces(resolved.type, interfaces);
    return interfaces;
  }

  return [];
}

function collectReferencedInterfaces(
  type: SomeType,
  out: DeclarationReflection[],
): void {
  switch (type.type) {
    case "reference":
      if (
        type.reflection instanceof DeclarationReflection &&
        type.reflection.kind === ReflectionKind.Interface &&
        !out.includes(type.reflection)
      ) {
        out.push(type.reflection);
      }
      break;
    case "union":
    case "intersection":
      for (const t of type.types) {
        collectReferencedInterfaces(t, out);
      }
      break;
  }
}
