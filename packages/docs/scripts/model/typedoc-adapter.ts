/**
 * Adapter that converts TypeDoc JSON reflection data into our documentation model types.
 */
import { ReflectionKind, type JSONOutput } from "typedoc";

import type {
  ApiCallSignature,
  ApiClass,
  ApiConstructor,
  ApiFunction,
  ApiIndexSignature,
  ApiInterface,
  ApiItem,
  ApiMethod,
  ApiModel,
  ApiPackage,
  ApiPropertySignature,
  ApiTypeAlias,
  ApiVariable,
  DocBlock,
  DocCodeSpan,
  DocComment,
  DocFencedCode,
  DocLinkTag,
  DocNode,
  DocParagraph,
  DocPlainText,
  DocSection,
  Excerpt,
  ExcerptToken,
  Parameter,
} from "./types.js";
import { ExcerptTokenKind, ApiItemKind as Kind } from "./types.js";

/**
 * Convert a serialized TypeDoc ProjectReflection into our ApiModel.
 */
export function createApiModelFromTypedoc(
  project: JSONOutput.ProjectReflection,
): ApiModel {
  const itemMap = new Map<number, ApiItem>();
  const packages = new Map<string, ApiPackage>();
  const unresolvedLinks: {
    link: DocLinkTag;
    rawText: string;
    pkgName: string;
  }[] = [];

  for (const pkgReflection of project.children ?? []) {
    if (pkgReflection.kind !== ReflectionKind.Module) continue;
    const pkg = createPackage(pkgReflection, itemMap, unresolvedLinks);
    const shortName = pkgReflection.name.replace(/^@alloy-js\//, "");
    packages.set(shortName, pkg);
  }

  // Resolve TSDoc-style declaration references that TypeDoc left unresolved
  // (e.g. "@alloy-js/core#(MemberDeclarationContext:variable)" or "(JsonFileContext:variable)").
  resolveTsDocLinks(unresolvedLinks, packages);

  return {
    packages,
    resolveReference(id: number | undefined): ApiItem | undefined {
      if (id === undefined) return undefined;
      return itemMap.get(id);
    },
  };
}

interface UnresolvedLink {
  link: DocLinkTag;
  rawText: string;
  pkgName: string;
}

function createPackage(
  pkgReflection: JSONOutput.DeclarationReflection,
  itemMap: Map<number, ApiItem>,
  unresolvedLinks: UnresolvedLink[],
): ApiPackage {
  const pkg: ApiPackage = {
    name: pkgReflection.name,
    displayName: pkgReflection.name,
    members: [],
    entryPoints: new Map(),
  };

  const children = pkgReflection.children ?? [];
  const subModules = children.filter((c) => c.kind === ReflectionKind.Module);

  if (subModules.length > 0) {
    // Multi-entrypoint package: main entry point has name "".
    const mainModule = subModules.find((m) => m.name === "");
    for (const member of mainModule?.children ?? []) {
      const item = createApiItem(member, pkg, itemMap, unresolvedLinks);
      if (item) {
        pkg.members.push(item);
      }
    }

    // Also expose the "@alloy-js/core/testing" entry point.
    if (pkgReflection.name === "@alloy-js/core") {
      const testingModule = subModules.find((m) => m.name === "testing");
      if (testingModule) {
        const testingItems: ApiItem[] = [];
        for (const member of testingModule.children ?? []) {
          const item = createApiItem(member, pkg, itemMap, unresolvedLinks);
          if (item) {
            testingItems.push(item);
          }
        }
        pkg.entryPoints.set("testing", testingItems);
      }
    }
  } else {
    // Single-entrypoint package (e.g. @alloy-js/python): exports are direct children.
    for (const member of children) {
      const item = createApiItem(member, pkg, itemMap, unresolvedLinks);
      if (item) {
        pkg.members.push(item);
      }
    }
  }

  return pkg;
}

function createApiItem(
  reflection: JSONOutput.DeclarationReflection,
  pkg: ApiPackage,
  itemMap: Map<number, ApiItem>,
  unresolvedLinks: UnresolvedLink[],
): ApiItem | undefined {
  let item: ApiItem | undefined;

  switch (reflection.kind) {
    case ReflectionKind.Function:
      item = createFunction(reflection, pkg, unresolvedLinks);
      break;
    case ReflectionKind.Variable:
      if (
        reflection.type?.type === "reflection" &&
        reflection.type.declaration.signatures &&
        reflection.type.declaration.signatures.length > 0
      ) {
        item = createFunctionFromSignatures(
          reflection,
          reflection.type.declaration.signatures,
          pkg,
          unresolvedLinks,
        );
      } else {
        item = createVariable(reflection, pkg, unresolvedLinks);
      }
      break;
    case ReflectionKind.Interface:
      item = createInterface(reflection, pkg, itemMap, unresolvedLinks);
      break;
    case ReflectionKind.TypeAlias:
      item = createTypeAlias(reflection, pkg, unresolvedLinks);
      break;
    case ReflectionKind.Class:
      item = createClass(reflection, pkg, itemMap, unresolvedLinks);
      break;
    case ReflectionKind.Enum:
      item = createEnum(reflection, pkg, unresolvedLinks);
      break;
  }

  if (item) {
    itemMap.set(reflection.id, item);
  }

  return item;
}

function createFunction(
  reflection: JSONOutput.DeclarationReflection,
  pkg: ApiPackage,
  unresolvedLinks: UnresolvedLink[],
): ApiFunction {
  return createFunctionFromSignatures(
    reflection,
    reflection.signatures ?? [],
    pkg,
    unresolvedLinks,
  );
}

function createFunctionFromSignatures(
  reflection: JSONOutput.DeclarationReflection,
  signatures: JSONOutput.SignatureReflection[],
  pkg: ApiPackage,
  unresolvedLinks: UnresolvedLink[],
): ApiFunction {
  const firstSig = signatures[0];
  const comment = firstSig?.comment ?? reflection.comment;

  const fn: ApiFunction = {
    kind: Kind.Function,
    id: reflection.id,
    displayName: reflection.name,
    name: reflection.name,
    tsdocComment: comment
      ? convertComment(comment, pkg.name, unresolvedLinks)
      : undefined,
    fileUrlPath: getFileUrlPath(reflection),
    excerpt: firstSig
      ? createSignatureExcerpt(reflection.name, firstSig)
      : emptyExcerpt(),
    parameters:
      firstSig?.parameters?.map((p) =>
        createParameter(p, pkg.name, unresolvedLinks),
      ) ?? [],
    overloadIndex: 1,
    returnTypeExcerpt: firstSig?.type
      ? typeToExcerpt(firstSig.type)
      : emptyExcerpt(),
    getAssociatedPackage: () => pkg,
    getMergedSiblings: () => overloads,
  };

  const overloads: ApiFunction[] = signatures.map((sig, i) =>
    i === 0
      ? fn
      : createOverloadFunction(reflection, sig, i + 1, pkg, unresolvedLinks),
  );
  if (overloads.length === 0) {
    overloads.push(fn);
  }

  return fn;
}

function createOverloadFunction(
  reflection: JSONOutput.DeclarationReflection,
  sig: JSONOutput.SignatureReflection,
  index: number,
  pkg: ApiPackage,
  unresolvedLinks: UnresolvedLink[],
): ApiFunction {
  const overload: ApiFunction = {
    kind: Kind.Function,
    id: sig.id,
    displayName: reflection.name,
    name: reflection.name,
    tsdocComment: sig.comment
      ? convertComment(sig.comment, pkg.name, unresolvedLinks)
      : undefined,
    fileUrlPath: getFileUrlPath(reflection),
    excerpt: createSignatureExcerpt(reflection.name, sig),
    parameters:
      sig.parameters?.map((p) =>
        createParameter(p, pkg.name, unresolvedLinks),
      ) ?? [],
    overloadIndex: index,
    returnTypeExcerpt: sig.type ? typeToExcerpt(sig.type) : emptyExcerpt(),
    getAssociatedPackage: () => pkg,
    getMergedSiblings: () => [overload],
  };
  return overload;
}

function createVariable(
  reflection: JSONOutput.DeclarationReflection,
  pkg: ApiPackage,
  unresolvedLinks: UnresolvedLink[],
): ApiVariable {
  return {
    kind: Kind.Variable,
    id: reflection.id,
    displayName: reflection.name,
    name: reflection.name,
    tsdocComment: reflection.comment
      ? convertComment(reflection.comment, pkg.name, unresolvedLinks)
      : undefined,
    fileUrlPath: getFileUrlPath(reflection),
    excerpt: createVariableExcerpt(reflection),
    variableTypeExcerpt: reflection.type
      ? typeToExcerpt(reflection.type)
      : emptyExcerpt(),
    getAssociatedPackage: () => pkg,
    getMergedSiblings: () => [],
  };
}

function createInterface(
  reflection: JSONOutput.DeclarationReflection,
  pkg: ApiPackage,
  itemMap: Map<number, ApiItem>,
  unresolvedLinks: UnresolvedLink[],
): ApiInterface {
  const iface: ApiInterface = {
    kind: Kind.Interface,
    id: reflection.id,
    displayName: reflection.name,
    name: reflection.name,
    tsdocComment: reflection.comment
      ? convertComment(reflection.comment, pkg.name, unresolvedLinks)
      : undefined,
    fileUrlPath: getFileUrlPath(reflection),
    excerpt: emptyExcerpt(),
    members: [],
    extendsTypes: (reflection.extendedTypes ?? []).map((t) => ({
      excerpt: typeToExcerpt(t),
    })),
    getAssociatedPackage: () => pkg,
    getMergedSiblings: () => [iface],
  };

  itemMap.set(reflection.id, iface);
  populateMembers(reflection, iface.members, pkg, itemMap, unresolvedLinks);
  return iface;
}

function createTypeAlias(
  reflection: JSONOutput.DeclarationReflection,
  pkg: ApiPackage,
  unresolvedLinks: UnresolvedLink[],
): ApiTypeAlias {
  return {
    kind: Kind.TypeAlias,
    id: reflection.id,
    displayName: reflection.name,
    name: reflection.name,
    tsdocComment: reflection.comment
      ? convertComment(reflection.comment, pkg.name, unresolvedLinks)
      : undefined,
    fileUrlPath: getFileUrlPath(reflection),
    excerpt: createTypeAliasExcerpt(reflection),
    typeExcerpt: reflection.type
      ? typeToExcerpt(reflection.type)
      : emptyExcerpt(),
    getAssociatedPackage: () => pkg,
    getMergedSiblings: () => [],
  };
}

function createClass(
  reflection: JSONOutput.DeclarationReflection,
  pkg: ApiPackage,
  itemMap: Map<number, ApiItem>,
  unresolvedLinks: UnresolvedLink[],
): ApiClass {
  const cls: ApiClass = {
    kind: Kind.Class,
    id: reflection.id,
    displayName: reflection.name,
    name: reflection.name,
    tsdocComment: reflection.comment
      ? convertComment(reflection.comment, pkg.name, unresolvedLinks)
      : undefined,
    fileUrlPath: getFileUrlPath(reflection),
    excerpt: emptyExcerpt(),
    members: [],
    extendsType: reflection.extendedTypes?.[0]
      ? { excerpt: typeToExcerpt(reflection.extendedTypes[0]) }
      : undefined,
    getAssociatedPackage: () => pkg,
    getMergedSiblings: () => [cls],
  };

  itemMap.set(reflection.id, cls);
  populateMembers(reflection, cls.members, pkg, itemMap, unresolvedLinks);
  return cls;
}

function createEnum(
  reflection: JSONOutput.DeclarationReflection,
  pkg: ApiPackage,
  unresolvedLinks: UnresolvedLink[],
): ApiVariable {
  const members = (reflection.children ?? []).map((c) => c.name);
  const enumText = `enum ${reflection.name} {\n  ${members.join(",\n  ")}\n}`;
  const enumExcerpt: Excerpt = {
    text: enumText,
    spannedTokens: [{ kind: ExcerptTokenKind.Content, text: enumText }],
    tokens: [{ kind: ExcerptTokenKind.Content, text: enumText }],
  };

  return {
    kind: Kind.Variable,
    id: reflection.id,
    displayName: reflection.name,
    name: reflection.name,
    tsdocComment: reflection.comment
      ? convertComment(reflection.comment, pkg.name, unresolvedLinks)
      : undefined,
    fileUrlPath: getFileUrlPath(reflection),
    excerpt: enumExcerpt,
    variableTypeExcerpt: emptyExcerpt(),
    getAssociatedPackage: () => pkg,
    getMergedSiblings: () => [],
  };
}

function populateMembers(
  reflection: JSONOutput.DeclarationReflection,
  target: ApiItem[],
  pkg: ApiPackage,
  itemMap: Map<number, ApiItem>,
  unresolvedLinks: UnresolvedLink[],
): void {
  for (const child of reflection.children ?? []) {
    const member = createMember(child, pkg, itemMap, unresolvedLinks);
    if (member) {
      target.push(member);
    }
  }

  for (const sig of reflection.signatures ?? []) {
    if (sig.kind === ReflectionKind.CallSignature) {
      const item = createCallSignatureMember(sig, pkg, unresolvedLinks);
      itemMap.set(sig.id, item);
      target.push(item);
    }
  }

  for (const indexSig of reflection.indexSignatures ?? []) {
    const item = createIndexSignatureMember(indexSig, pkg, unresolvedLinks);
    itemMap.set(indexSig.id, item);
    target.push(item);
  }
}

function createMember(
  reflection: JSONOutput.DeclarationReflection,
  pkg: ApiPackage,
  itemMap: Map<number, ApiItem>,
  unresolvedLinks: UnresolvedLink[],
): ApiItem | undefined {
  let item: ApiItem | undefined;

  switch (reflection.kind) {
    case ReflectionKind.Property:
      item = createPropertyMember(reflection, pkg, unresolvedLinks);
      break;
    case ReflectionKind.Method:
      item = createMethodMember(reflection, pkg, unresolvedLinks);
      break;
    case ReflectionKind.Constructor:
      item = createConstructorMember(reflection, pkg, unresolvedLinks);
      break;
    case ReflectionKind.Accessor:
      item = createAccessorMember(reflection, pkg, unresolvedLinks);
      break;
  }

  if (item) {
    itemMap.set(reflection.id, item);
  }

  return item;
}

function createPropertyMember(
  reflection: JSONOutput.DeclarationReflection,
  pkg: ApiPackage,
  unresolvedLinks: UnresolvedLink[],
): ApiPropertySignature {
  return {
    kind: Kind.PropertySignature,
    id: reflection.id,
    displayName: reflection.name,
    name: reflection.name,
    isOptional: Boolean(reflection.flags.isOptional),
    isProtected: Boolean(reflection.flags.isProtected),
    isInherited: Boolean(reflection.inheritedFrom),
    propertyTypeExcerpt: reflection.type
      ? typeToExcerpt(reflection.type)
      : emptyExcerpt(),
    tsdocComment: reflection.comment
      ? convertComment(reflection.comment, pkg.name, unresolvedLinks)
      : undefined,
    fileUrlPath: getFileUrlPath(reflection),
    excerpt: emptyExcerpt(),
    getAssociatedPackage: () => pkg,
    getMergedSiblings: () => [],
  };
}

function createMethodMember(
  reflection: JSONOutput.DeclarationReflection,
  pkg: ApiPackage,
  unresolvedLinks: UnresolvedLink[],
): ApiMethod {
  const sig = reflection.signatures?.[0];
  const comment = sig?.comment ?? reflection.comment;
  return {
    kind: Kind.Method,
    id: reflection.id,
    displayName: reflection.name,
    name: reflection.name,
    isProtected: Boolean(reflection.flags.isProtected),
    isInherited: Boolean(reflection.inheritedFrom),
    parameters:
      sig?.parameters?.map((p) =>
        createParameter(p, pkg.name, unresolvedLinks),
      ) ?? [],
    returnTypeExcerpt: sig?.type ? typeToExcerpt(sig.type) : emptyExcerpt(),
    tsdocComment: comment
      ? convertComment(comment, pkg.name, unresolvedLinks)
      : undefined,
    fileUrlPath: getFileUrlPath(reflection),
    excerpt: emptyExcerpt(),
    getAssociatedPackage: () => pkg,
    getMergedSiblings: () => [],
  };
}

function createConstructorMember(
  reflection: JSONOutput.DeclarationReflection,
  pkg: ApiPackage,
  unresolvedLinks: UnresolvedLink[],
): ApiConstructor {
  const sig = reflection.signatures?.[0];
  const comment = sig?.comment ?? reflection.comment;
  return {
    kind: Kind.Constructor,
    id: reflection.id,
    displayName: "constructor",
    name: "constructor",
    isInherited: Boolean(reflection.inheritedFrom),
    parameters:
      sig?.parameters?.map((p) =>
        createParameter(p, pkg.name, unresolvedLinks),
      ) ?? [],
    tsdocComment: comment
      ? convertComment(comment, pkg.name, unresolvedLinks)
      : undefined,
    fileUrlPath: getFileUrlPath(reflection),
    excerpt: emptyExcerpt(),
    getAssociatedPackage: () => pkg,
    getMergedSiblings: () => [],
  };
}

function createAccessorMember(
  reflection: JSONOutput.DeclarationReflection,
  pkg: ApiPackage,
  unresolvedLinks: UnresolvedLink[],
): ApiPropertySignature {
  const getSig = reflection.getSignature;
  const setSig = reflection.setSignature;
  const type = getSig?.type ?? setSig?.parameters?.[0]?.type ?? reflection.type;
  const comment = reflection.comment ?? getSig?.comment ?? setSig?.comment;

  return {
    kind: Kind.PropertySignature,
    id: reflection.id,
    displayName: reflection.name,
    name: reflection.name,
    isOptional: Boolean(reflection.flags.isOptional),
    isProtected: Boolean(reflection.flags.isProtected),
    isInherited: Boolean(reflection.inheritedFrom),
    propertyTypeExcerpt: type ? typeToExcerpt(type) : emptyExcerpt(),
    tsdocComment: comment
      ? convertComment(comment, pkg.name, unresolvedLinks)
      : undefined,
    fileUrlPath: getFileUrlPath(reflection),
    excerpt: emptyExcerpt(),
    getAssociatedPackage: () => pkg,
    getMergedSiblings: () => [],
  };
}

function createIndexSignatureMember(
  sig: JSONOutput.SignatureReflection,
  pkg: ApiPackage,
  unresolvedLinks: UnresolvedLink[],
): ApiIndexSignature {
  const tokens: ExcerptToken[] = [];
  pushContent(tokens, "[");
  (sig.parameters ?? []).forEach((p, i) => {
    if (i > 0) pushContent(tokens, ", ");
    pushContent(tokens, `${p.name}: `);
    if (p.type) renderType(p.type, tokens);
    else pushContent(tokens, "any");
  });
  pushContent(tokens, "]: ");
  if (sig.type) renderType(sig.type, tokens);
  else pushContent(tokens, "any");
  const text = tokens.map((t) => t.text).join("");

  return {
    kind: Kind.IndexSignature,
    id: sig.id,
    displayName: sig.name,
    name: sig.name,
    isInherited: Boolean(sig.inheritedFrom),
    tsdocComment: sig.comment
      ? convertComment(sig.comment, pkg.name, unresolvedLinks)
      : undefined,
    fileUrlPath: sig.sources?.[0]?.fileName,
    excerpt: { text, spannedTokens: tokens, tokens },
    getAssociatedPackage: () => pkg,
    getMergedSiblings: () => [],
  };
}

function createCallSignatureMember(
  sig: JSONOutput.SignatureReflection,
  pkg: ApiPackage,
  unresolvedLinks: UnresolvedLink[],
): ApiCallSignature {
  return {
    kind: Kind.CallSignature,
    id: sig.id,
    displayName: sig.name,
    name: sig.name,
    isInherited: Boolean(sig.inheritedFrom),
    parameters:
      sig.parameters?.map((p) =>
        createParameter(p, pkg.name, unresolvedLinks),
      ) ?? [],
    returnTypeExcerpt: sig.type ? typeToExcerpt(sig.type) : emptyExcerpt(),
    tsdocComment: sig.comment
      ? convertComment(sig.comment, pkg.name, unresolvedLinks)
      : undefined,
    fileUrlPath: sig.sources?.[0]?.fileName,
    excerpt: emptyExcerpt(),
    getAssociatedPackage: () => pkg,
    getMergedSiblings: () => [],
  };
}

// --- Parameter ---

function createParameter(
  param: JSONOutput.ParameterReflection,
  pkgName: string,
  unresolvedLinks: UnresolvedLink[],
): Parameter {
  const tsdocParamBlock: DocBlock | undefined = param.comment?.summary
    ? {
        kind: "Block",
        blockTag: { tagName: "@param", tagNameWithUpperCase: "@PARAM" },
        content: {
          kind: "Section",
          nodes: convertCommentParts(
            param.comment.summary,
            pkgName,
            unresolvedLinks,
          ),
        },
      }
    : undefined;

  return {
    name: param.name,
    isOptional:
      Boolean(param.flags.isOptional) || param.defaultValue !== undefined,
    isRest: Boolean(param.flags.isRest),
    parameterTypeExcerpt: param.type
      ? typeToExcerpt(param.type)
      : emptyExcerpt(),
    tsdocParamBlock,
  };
}

// --- Excerpt / Type rendering ---

function emptyExcerpt(): Excerpt {
  return { text: "", spannedTokens: [], tokens: [] };
}

function typeToExcerpt(type: JSONOutput.SomeType): Excerpt {
  const tokens: ExcerptToken[] = [];
  renderType(type, tokens);
  const text = tokens.map((t) => t.text).join("");
  return { text, spannedTokens: tokens, tokens };
}

function renderType(type: JSONOutput.SomeType, tokens: ExcerptToken[]): void {
  switch (type.type) {
    case "intrinsic":
    case "unknown":
      pushContent(tokens, type.name);
      break;

    case "literal":
      if (type.value === null) {
        pushContent(tokens, "null");
      } else if (typeof type.value === "string") {
        pushContent(tokens, JSON.stringify(type.value));
      } else if (typeof type.value === "object") {
        pushContent(
          tokens,
          `${type.value.negative ? "-" : ""}${type.value.value}n`,
        );
      } else {
        pushContent(tokens, String(type.value));
      }
      break;

    case "reference": {
      const targetId =
        typeof type.target === "number" ? type.target : undefined;
      if (type.refersToTypeParameter) {
        pushContent(tokens, type.name);
      } else if (targetId !== undefined) {
        tokens.push({
          kind: ExcerptTokenKind.Reference,
          text: type.name,
          referenceId: targetId,
        });
      } else {
        pushContent(tokens, type.name);
      }
      if (type.typeArguments && type.typeArguments.length > 0) {
        pushContent(tokens, "<");
        type.typeArguments.forEach((ta, i) => {
          if (i > 0) pushContent(tokens, ", ");
          renderType(ta, tokens);
        });
        pushContent(tokens, ">");
      }
      break;
    }

    case "union":
      type.types.forEach((t, i) => {
        if (i > 0) pushContent(tokens, " | ");
        renderType(t, tokens);
      });
      break;

    case "intersection":
      type.types.forEach((t, i) => {
        if (i > 0) pushContent(tokens, " & ");
        renderType(t, tokens);
      });
      break;

    case "array": {
      const el = type.elementType;
      const needsParens =
        el.type === "union" ||
        el.type === "intersection" ||
        (el.type === "reflection" &&
          Boolean(el.declaration.signatures?.length));
      if (needsParens) pushContent(tokens, "(");
      renderType(el, tokens);
      if (needsParens) pushContent(tokens, ")");
      pushContent(tokens, "[]");
      break;
    }

    case "tuple":
      pushContent(tokens, "[");
      (type.elements ?? []).forEach((t, i) => {
        if (i > 0) pushContent(tokens, ", ");
        renderType(t, tokens);
      });
      pushContent(tokens, "]");
      break;

    case "reflection": {
      const decl = type.declaration;
      if (decl.signatures && decl.signatures.length > 0) {
        const sig = decl.signatures[0];
        renderTypeParameters(sig.typeParameters, tokens);
        pushContent(tokens, "(");
        renderParameters(sig.parameters, tokens);
        pushContent(tokens, ") => ");
        if (sig.type) renderType(sig.type, tokens);
        else pushContent(tokens, "void");
      } else if (
        (decl.children && decl.children.length > 0) ||
        (decl.indexSignatures && decl.indexSignatures.length > 0)
      ) {
        pushContent(tokens, "{ ");
        let count = 0;
        for (const indexSig of decl.indexSignatures ?? []) {
          if (count++ > 0) pushContent(tokens, "; ");
          pushContent(tokens, "[");
          renderParameters(indexSig.parameters, tokens);
          pushContent(tokens, "]: ");
          if (indexSig.type) renderType(indexSig.type, tokens);
          else pushContent(tokens, "any");
        }
        for (const child of decl.children ?? []) {
          if (count++ > 0) pushContent(tokens, "; ");
          pushContent(
            tokens,
            `${child.name}${child.flags.isOptional ? "?" : ""}`,
          );
          if (child.signatures && child.signatures.length > 0) {
            const sig = child.signatures[0];
            renderTypeParameters(sig.typeParameters, tokens);
            pushContent(tokens, "(");
            renderParameters(sig.parameters, tokens);
            pushContent(tokens, "): ");
            if (sig.type) renderType(sig.type, tokens);
            else pushContent(tokens, "void");
          } else {
            pushContent(tokens, ": ");
            if (child.type) renderType(child.type, tokens);
            else pushContent(tokens, "any");
          }
        }
        pushContent(tokens, " }");
      } else {
        pushContent(tokens, "{}");
      }
      break;
    }

    case "indexedAccess":
      renderType(type.objectType, tokens);
      pushContent(tokens, "[");
      renderType(type.indexType, tokens);
      pushContent(tokens, "]");
      break;

    case "conditional":
      renderType(type.checkType, tokens);
      pushContent(tokens, " extends ");
      renderType(type.extendsType, tokens);
      pushContent(tokens, " ? ");
      renderType(type.trueType, tokens);
      pushContent(tokens, " : ");
      renderType(type.falseType, tokens);
      break;

    case "mapped":
      pushContent(tokens, "{ ");
      if (type.readonlyModifier === "+") pushContent(tokens, "readonly ");
      else if (type.readonlyModifier === "-") pushContent(tokens, "-readonly ");
      pushContent(tokens, `[${type.parameter} in `);
      renderType(type.parameterType, tokens);
      if (type.nameType) {
        pushContent(tokens, " as ");
        renderType(type.nameType, tokens);
      }
      pushContent(tokens, "]");
      if (type.optionalModifier === "+") pushContent(tokens, "?");
      else if (type.optionalModifier === "-") pushContent(tokens, "-?");
      pushContent(tokens, ": ");
      renderType(type.templateType, tokens);
      pushContent(tokens, " }");
      break;

    case "typeOperator":
      pushContent(tokens, `${type.operator} `);
      renderType(type.target, tokens);
      break;

    case "query":
      pushContent(tokens, "typeof ");
      renderType(type.queryType, tokens);
      break;

    case "predicate":
      if (type.asserts) pushContent(tokens, "asserts ");
      pushContent(tokens, type.name);
      if (type.targetType) {
        pushContent(tokens, " is ");
        renderType(type.targetType, tokens);
      }
      break;

    case "templateLiteral":
      pushContent(tokens, "`");
      pushContent(tokens, type.head);
      for (const [tailType, tailText] of type.tail) {
        pushContent(tokens, "${");
        renderType(tailType, tokens);
        pushContent(tokens, "}");
        pushContent(tokens, tailText);
      }
      pushContent(tokens, "`");
      break;

    case "rest":
      pushContent(tokens, "...");
      renderType(type.elementType, tokens);
      break;

    case "optional":
      renderType(type.elementType, tokens);
      pushContent(tokens, "?");
      break;

    case "namedTupleMember":
      pushContent(tokens, `${type.name}${type.isOptional ? "?" : ""}: `);
      renderType(type.element, tokens);
      break;

    case "inferred":
      pushContent(tokens, `infer ${type.name}`);
      if (type.constraint) {
        pushContent(tokens, " extends ");
        renderType(type.constraint, tokens);
      }
      break;
  }
}

function renderTypeParameters(
  typeParameters: JSONOutput.TypeParameterReflection[] | undefined,
  tokens: ExcerptToken[],
): void {
  if (!typeParameters || typeParameters.length === 0) return;
  pushContent(tokens, "<");
  typeParameters.forEach((tp, i) => {
    if (i > 0) pushContent(tokens, ", ");
    pushContent(tokens, tp.name);
    if (tp.type) {
      pushContent(tokens, " extends ");
      renderType(tp.type, tokens);
    }
    if (tp.default) {
      pushContent(tokens, " = ");
      renderType(tp.default, tokens);
    }
  });
  pushContent(tokens, ">");
}

function renderParameters(
  parameters: JSONOutput.ParameterReflection[] | undefined,
  tokens: ExcerptToken[],
): void {
  (parameters ?? []).forEach((p, i) => {
    if (i > 0) pushContent(tokens, ", ");
    if (p.flags.isRest) pushContent(tokens, "...");
    pushContent(tokens, p.name);
    if (p.flags.isOptional || p.defaultValue !== undefined) {
      pushContent(tokens, "?");
    }
    pushContent(tokens, ": ");
    if (p.type) renderType(p.type, tokens);
    else pushContent(tokens, "any");
  });
}

function pushContent(tokens: ExcerptToken[], text: string) {
  const last = tokens[tokens.length - 1];
  if (last && last.kind === ExcerptTokenKind.Content) {
    last.text += text;
  } else {
    tokens.push({ kind: ExcerptTokenKind.Content, text });
  }
}

// --- Declaration excerpts ---

function createSignatureExcerpt(
  name: string,
  sig: JSONOutput.SignatureReflection,
): Excerpt {
  const tokens: ExcerptToken[] = [];
  pushContent(tokens, `function ${name}`);
  renderTypeParameters(sig.typeParameters, tokens);
  pushContent(tokens, "(");
  renderParameters(sig.parameters, tokens);
  pushContent(tokens, "): ");
  if (sig.type) renderType(sig.type, tokens);
  else pushContent(tokens, "void");
  pushContent(tokens, ";");

  const text = tokens.map((t) => t.text).join("");
  return { text, spannedTokens: tokens, tokens };
}

function createVariableExcerpt(
  reflection: JSONOutput.DeclarationReflection,
): Excerpt {
  const tokens: ExcerptToken[] = [];
  pushContent(tokens, `const ${reflection.name}: `);
  if (reflection.type) renderType(reflection.type, tokens);
  else pushContent(tokens, "unknown");
  pushContent(tokens, ";");
  const text = tokens.map((t) => t.text).join("");
  return { text, spannedTokens: tokens, tokens };
}

function createTypeAliasExcerpt(
  reflection: JSONOutput.DeclarationReflection,
): Excerpt {
  const tokens: ExcerptToken[] = [];
  pushContent(tokens, `type ${reflection.name}`);
  renderTypeParameters(reflection.typeParameters, tokens);
  pushContent(tokens, " = ");
  if (reflection.type) renderType(reflection.type, tokens);
  else pushContent(tokens, "unknown");
  pushContent(tokens, ";");
  const text = tokens.map((t) => t.text).join("");
  return { text, spannedTokens: tokens, tokens };
}

// --- Comment conversion ---

function convertComment(
  comment: JSONOutput.Comment,
  pkgName: string,
  unresolvedLinks: UnresolvedLink[],
): DocComment {
  const summarySection: DocSection | undefined = comment.summary
    ? {
        kind: "Section",
        nodes: convertCommentParts(comment.summary, pkgName, unresolvedLinks),
      }
    : undefined;

  let remarksBlock: DocBlock | undefined;
  let returnsBlock: DocBlock | undefined;
  const seeBlocks: DocBlock[] = [];
  const customBlocks: DocBlock[] = [];

  for (const tag of comment.blockTags ?? []) {
    if (tag.tag === "@see") {
      // TypeDoc merges consecutive @see tags into one block separated by " - " bullets.
      for (const itemParts of splitSeeParts(tag.content)) {
        seeBlocks.push({
          kind: "Block",
          blockTag: { tagName: "@see", tagNameWithUpperCase: "@SEE" },
          content: {
            kind: "Section",
            nodes: convertCommentParts(itemParts, pkgName, unresolvedLinks),
          },
        });
      }
      continue;
    }

    const content: DocSection = {
      kind: "Section",
      nodes: convertCommentParts(tag.content, pkgName, unresolvedLinks),
    };
    const block: DocBlock = {
      kind: "Block",
      blockTag: {
        tagName: tag.tag,
        tagNameWithUpperCase: tag.tag.toUpperCase(),
      },
      content,
    };

    switch (tag.tag) {
      case "@remarks":
        remarksBlock = block;
        break;
      case "@returns":
        returnsBlock = block;
        break;
      default:
        customBlocks.push(block);
        break;
    }
  }

  return {
    summarySection,
    remarksBlock,
    returnsBlock,
    seeBlocks,
    customBlocks,
    params: new Map(),
  };
}

/**
 * TypeDoc merges multiple `@see` tags into a single block with ` - ` bullet prefixes.
 * Split them back into individual `@see` entries.
 */
function splitSeeParts(
  parts: JSONOutput.CommentDisplayPart[],
): JSONOutput.CommentDisplayPart[][] {
  const isMerged =
    parts.length > 0 &&
    parts[0].kind === "text" &&
    /^\s*-\s+/.test(parts[0].text);
  if (!isMerged) {
    return [parts];
  }

  const items: JSONOutput.CommentDisplayPart[][] = [];
  let current: JSONOutput.CommentDisplayPart[] = [];

  for (const part of parts) {
    if (part.kind === "text") {
      const segments = part.text.split(/(?:^|\n)\s*-\s+/);
      segments.forEach((seg, i) => {
        if (i > 0) {
          if (current.length > 0) {
            items.push(current);
            current = [];
          }
        }
        if (seg.trim() !== "") {
          current.push({ kind: "text", text: seg });
        }
      });
    } else {
      current.push(part);
    }
  }

  if (current.length > 0) {
    items.push(current);
  }

  return items.length > 0 ? items : [parts];
}

function convertCommentParts(
  parts: JSONOutput.CommentDisplayPart[],
  pkgName: string,
  unresolvedLinks: UnresolvedLink[],
): DocNode[] {
  const nodes: DocNode[] = [];
  let currentParagraph: DocNode[] = [];

  const flushParagraph = () => {
    if (currentParagraph.length > 0) {
      nodes.push({
        kind: "Paragraph",
        nodes: currentParagraph,
      } as DocParagraph);
      currentParagraph = [];
    }
  };

  for (const part of parts) {
    switch (part.kind) {
      case "text": {
        const segments = part.text.split(/\n\n/);
        segments.forEach((seg, i) => {
          if (i > 0) {
            flushParagraph();
          }
          if (seg.includes("\n")) {
            const lines = seg.split("\n");
            lines.forEach((line, j) => {
              if (j > 0) {
                currentParagraph.push({ kind: "SoftBreak" });
              }
              if (line) {
                currentParagraph.push({
                  kind: "PlainText",
                  text: line,
                } as DocPlainText);
              }
            });
          } else if (seg) {
            currentParagraph.push({
              kind: "PlainText",
              text: seg,
            } as DocPlainText);
          }
        });
        break;
      }

      case "code": {
        const text = part.text;
        if (text.startsWith("```")) {
          const match = text.match(/^```([^\n]*)\n([\s\S]*?)```$/);
          if (match) {
            flushParagraph();
            nodes.push({
              kind: "FencedCode",
              language: match[1].trim() || "ts",
              code: match[2],
            } as DocFencedCode);
          } else {
            currentParagraph.push({
              kind: "CodeSpan",
              code: text.slice(3, -3),
            } as DocCodeSpan);
          }
        } else if (text.startsWith("`") && text.endsWith("`")) {
          currentParagraph.push({
            kind: "CodeSpan",
            code: text.slice(1, -1),
          } as DocCodeSpan);
        } else {
          currentParagraph.push({
            kind: "CodeSpan",
            code: text,
          } as DocCodeSpan);
        }
        break;
      }

      case "inline-tag": {
        if (part.tag === "@link") {
          const linkTag: DocLinkTag = { kind: "LinkTag" };
          if (typeof part.target === "number") {
            linkTag.referenceId = part.target;
            if (part.tsLinkText) {
              linkTag.linkText = part.tsLinkText;
            }
          } else if (typeof part.target === "string") {
            linkTag.urlDestination = part.target;
            linkTag.linkText = part.tsLinkText || part.text;
          } else {
            linkTag.linkText = part.tsLinkText || part.text;
            unresolvedLinks.push({
              link: linkTag,
              rawText: part.text,
              pkgName,
            });
          }
          currentParagraph.push(linkTag);
        }
        break;
      }
    }
  }

  flushParagraph();
  return nodes;
}

const TSDOC_MEANING_TO_KIND: Record<string, Kind> = {
  variable: Kind.Variable,
  function: Kind.Function,
  interface: Kind.Interface,
  type: Kind.TypeAlias,
  class: Kind.Class,
};

function resolveTsDocLinks(
  unresolvedLinks: UnresolvedLink[],
  packages: Map<string, ApiPackage>,
): void {
  for (const { link, rawText, pkgName } of unresolvedLinks) {
    // Parse TSDoc declaration references:
    //   @alloy-js/core#(MemberDeclarationContext:variable)
    //   (JsonFileContext:variable)
    //   @alloy-js/core#OutputSymbol
    const match = rawText.match(
      /^(?:(@[\w-]+\/[\w-]+)#)?\(?([A-Za-z_$][\w$]*)(?::(\w+))?\)?$/,
    );
    if (!match) continue;

    const targetPkgName = (match[1] ?? pkgName).replace(/^@alloy-js\//, "");
    const symbolName = match[2];
    const meaning = match[3];
    const preferredKind = meaning ? TSDOC_MEANING_TO_KIND[meaning] : undefined;

    const targetPkg = packages.get(targetPkgName);
    if (!targetPkg) continue;

    const candidates = targetPkg.members.filter((m) => m.name === symbolName);
    const resolved =
      (preferredKind && candidates.find((c) => c.kind === preferredKind)) ??
      candidates[0];
    if (resolved) {
      link.referenceId = resolved.id;
      if (link.linkText === rawText) {
        link.linkText = undefined;
      }
    }
  }
}

function getFileUrlPath(
  reflection: JSONOutput.DeclarationReflection,
): string | undefined {
  return reflection.sources?.[0]?.fileName;
}
