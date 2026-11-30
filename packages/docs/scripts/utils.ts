import {
  DeclarationReflection,
  ReflectionKind,
  SignatureReflection,
  type Comment,
  type CommentDisplayPart,
  type ParameterReflection,
  type ProjectReflection,
  type Reflection,
  type SomeType,
  type TypeParameterReflection,
} from "typedoc";

export function cleanExcerpt(excerpt: string) {
  return excerpt
    .replace(/^(export |declare )*/, "")
    .replace(/`/g, "\\`")
    .replace(/\$\{/g, "\\${");
}

export function mdxEscape(text: string): string {
  return text
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\{/g, "&#123;")
    .replace(/\}/g, "&#125;");
}

export function getComment(
  item: DeclarationReflection | SignatureReflection,
): Comment | undefined {
  if (item instanceof SignatureReflection) {
    return item.comment;
  }
  if (item.kind === ReflectionKind.Accessor) {
    return (
      item.comment ?? item.getSignature?.comment ?? item.setSignature?.comment
    );
  }
  const sigs = getSignatures(item);
  return sigs[0]?.comment ?? item.comment;
}

export function getSignatures(
  reflection: DeclarationReflection,
): SignatureReflection[] {
  if (reflection.signatures && reflection.signatures.length > 0) {
    return reflection.signatures;
  }
  if (
    reflection.type?.type === "reflection" &&
    reflection.type.declaration.signatures &&
    reflection.type.declaration.signatures.length > 0
  ) {
    return reflection.type.declaration.signatures;
  }
  return [];
}

export function getPackageName(reflection: Reflection): string | undefined {
  let current: Reflection | undefined = reflection;
  while (current?.parent && current.parent.kind !== ReflectionKind.Project) {
    current = current.parent;
  }
  return current?.kind === ReflectionKind.Module ? current.name : undefined;
}

export function getPropertyType(
  member: DeclarationReflection,
): SomeType | undefined {
  if (member.kind === ReflectionKind.Accessor) {
    return (
      member.getSignature?.type ??
      member.setSignature?.parameters?.[0]?.type ??
      member.type
    );
  }
  return member.type;
}

export function isOptionalParam(param: ParameterReflection): boolean {
  return Boolean(param.flags.isOptional) || param.defaultValue !== undefined;
}

export function formatType(type: SomeType | undefined): string {
  return type ? type.toString() : "unknown";
}

function formatTypeParams(
  typeParameters: TypeParameterReflection[] | undefined,
): string {
  if (!typeParameters || typeParameters.length === 0) return "";
  return `<${typeParameters
    .map((tp) => {
      let str = tp.name;
      if (tp.type) str += ` extends ${tp.type.toString()}`;
      if (tp.default) str += ` = ${tp.default.toString()}`;
      return str;
    })
    .join(", ")}>`;
}

export function formatParameters(
  parameters: ParameterReflection[] | undefined,
): string {
  return (parameters ?? [])
    .map((p) => {
      const rest = p.flags.isRest ? "..." : "";
      const opt = isOptionalParam(p) ? "?" : "";
      return `${rest}${p.name}${opt}: ${p.type ? p.type.toString() : "any"}`;
    })
    .join(", ");
}

export function formatSignature(
  name: string,
  sig: SignatureReflection,
): string {
  const ret = sig.type ? sig.type.toString() : "void";
  return `function ${name}${formatTypeParams(sig.typeParameters)}(${formatParameters(sig.parameters)}): ${ret};`;
}

export function formatVariableDeclaration(
  reflection: DeclarationReflection,
): string {
  if (reflection.kind === ReflectionKind.Enum) {
    const members = [...(reflection.children ?? [])].sort(
      (a, b) =>
        (a.sources?.[0]?.line ?? Number.MAX_SAFE_INTEGER) -
        (b.sources?.[0]?.line ?? Number.MAX_SAFE_INTEGER),
    );
    const lines = members.map((c) =>
      c.type ? `${c.name} = ${c.type.toString()}` : c.name,
    );
    return `enum ${reflection.name} {\n  ${lines.join(",\n  ")}\n}`;
  }
  return `const ${reflection.name}: ${formatType(reflection.type)};`;
}

export function formatTypeAliasDeclaration(
  reflection: DeclarationReflection,
): string {
  return `type ${reflection.name}${formatTypeParams(reflection.typeParameters)} = ${formatType(reflection.type)};`;
}

export function flattenedMembers(
  iface: DeclarationReflection,
): DeclarationReflection[] {
  const seen = new Set<string>();
  const members: DeclarationReflection[] = [];

  for (const member of iface.children ?? []) {
    if (!seen.has(member.name)) {
      seen.add(member.name);
      members.push(member);
    }
  }

  for (const extendsType of iface.extendedTypes ?? []) {
    if (
      extendsType.type === "reference" &&
      extendsType.reflection instanceof DeclarationReflection &&
      extendsType.reflection.kind === ReflectionKind.Interface
    ) {
      for (const member of extendsType.reflection.children ?? []) {
        if (!seen.has(member.name)) {
          seen.add(member.name);
          members.push(member);
        }
      }
    }
  }

  return members.sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
  );
}

/**
 * TypeDoc merges multiple `@see` tags into one block prefixed with ` - `.
 * Split them back into individual `@see` entries.
 */
export function splitSeeParts(
  parts: CommentDisplayPart[],
): CommentDisplayPart[][] {
  const isMerged =
    parts.length > 0 &&
    parts[0].kind === "text" &&
    /^\s*-\s+/.test(parts[0].text);
  if (!isMerged) {
    return [parts];
  }

  const items: CommentDisplayPart[][] = [];
  let current: CommentDisplayPart[] = [];

  for (const part of parts) {
    if (part.kind === "text") {
      const segments = part.text.split(/(?:^|\n)\s*-\s+/);
      segments.forEach((seg, i) => {
        if (i > 0 && current.length > 0) {
          items.push(current);
          current = [];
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

const TSDOC_MEANING_TO_KIND: Record<string, ReflectionKind> = {
  variable: ReflectionKind.Variable,
  function: ReflectionKind.Function,
  interface: ReflectionKind.Interface,
  type: ReflectionKind.TypeAlias,
  class: ReflectionKind.Class,
};

/**
 * Resolve TSDoc-style declaration references that TypeDoc leaves unresolved
 * (e.g. `@alloy-js/core#(MemberDeclarationContext:variable)` or `(JsonFileContext:variable)`).
 */
export function resolveTsDocLink(
  rawText: string,
  currentPkgName: string | undefined,
  project: ProjectReflection,
): DeclarationReflection | undefined {
  const match = rawText.match(
    /^(?:(@[\w-]+\/[\w-]+)#)?\(?([A-Za-z_$][\w$]*)(?::(\w+))?\)?$/,
  );
  if (!match) return undefined;

  const targetPkgName = match[1] ?? currentPkgName;
  const symbolName = match[2];
  const preferredKind = match[3] ? TSDOC_MEANING_TO_KIND[match[3]] : undefined;

  const pkg = project.children?.find((c) => c.name === targetPkgName);
  if (!pkg) return undefined;

  const mainModule =
    pkg.children?.find(
      (c) => c.kind === ReflectionKind.Module && c.name === "",
    ) ?? pkg;
  const candidates = (mainModule.children ?? []).filter(
    (m) => m.name === symbolName,
  );
  return (
    (preferredKind && candidates.find((c) => c.kind === preferredKind)) ??
    candidates[0]
  );
}
