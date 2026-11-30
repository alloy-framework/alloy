import { refkey, type Children } from "@alloy-js/core";
import {
  Reflection,
  type ParameterReflection,
  type SomeType,
  type TypeParameterReflection,
} from "typedoc";

import { isOptionalParam, mdxEscape } from "../utils.js";

export interface ExcerptProps {
  type?: SomeType;
}

export function Excerpt(props: ExcerptProps): Children {
  if (!props.type) return "";
  return renderType(props.type);
}

function renderType(type: SomeType): Children {
  switch (type.type) {
    case "reference": {
      const out: Children = [];
      if (
        !type.refersToTypeParameter &&
        type.reflection instanceof Reflection
      ) {
        out.push(refkey(type.reflection));
      } else {
        out.push(mdxEscape(type.name));
      }
      if (type.typeArguments && type.typeArguments.length > 0) {
        out.push("&lt;");
        type.typeArguments.forEach((ta, i) => {
          if (i > 0) out.push(", ");
          out.push(renderType(ta));
        });
        out.push("&gt;");
      }
      return out;
    }

    case "union":
      return joinTypes(type.types, " | ");

    case "intersection":
      return joinTypes(type.types, " & ");

    case "array": {
      const el = type.elementType;
      const needsParens =
        el.type === "union" ||
        el.type === "intersection" ||
        (el.type === "reflection" &&
          Boolean(el.declaration.signatures?.length));
      return needsParens
        ? ["(", renderType(el), ")[]"]
        : [renderType(el), "[]"];
    }

    case "tuple":
      return ["[", joinTypes(type.elements ?? [], ", "), "]"];

    case "reflection": {
      const decl = type.declaration;
      if (decl.signatures && decl.signatures.length > 0) {
        const sig = decl.signatures[0];
        return [
          renderTypeParams(sig.typeParameters),
          "(",
          renderParams(sig.parameters),
          ") =&gt; ",
          sig.type ? renderType(sig.type) : "void",
        ];
      }
      if (
        (decl.children && decl.children.length > 0) ||
        (decl.indexSignatures && decl.indexSignatures.length > 0)
      ) {
        const parts: Children = ["&#123; "];
        let count = 0;
        for (const indexSig of decl.indexSignatures ?? []) {
          if (count++ > 0) parts.push("; ");
          parts.push(
            "[",
            renderParams(indexSig.parameters),
            "]: ",
            indexSig.type ? renderType(indexSig.type) : "any",
          );
        }
        for (const child of decl.children ?? []) {
          if (count++ > 0) parts.push("; ");
          parts.push(
            mdxEscape(`${child.name}${child.flags.isOptional ? "?" : ""}`),
          );
          if (child.signatures && child.signatures.length > 0) {
            const sig = child.signatures[0];
            parts.push(
              renderTypeParams(sig.typeParameters),
              "(",
              renderParams(sig.parameters),
              "): ",
              sig.type ? renderType(sig.type) : "void",
            );
          } else {
            parts.push(": ", child.type ? renderType(child.type) : "any");
          }
        }
        parts.push(" &#125;");
        return parts;
      }
      return "&#123;&#125;";
    }

    case "indexedAccess":
      return [
        renderType(type.objectType),
        "[",
        renderType(type.indexType),
        "]",
      ];

    case "conditional":
      return [
        renderType(type.checkType),
        " extends ",
        renderType(type.extendsType),
        " ? ",
        renderType(type.trueType),
        " : ",
        renderType(type.falseType),
      ];

    case "mapped": {
      const out: Children = ["&#123; "];
      if (type.readonlyModifier === "+") out.push("readonly ");
      else if (type.readonlyModifier === "-") out.push("-readonly ");
      out.push(
        `[${mdxEscape(type.parameter)} in `,
        renderType(type.parameterType),
      );
      if (type.nameType) out.push(" as ", renderType(type.nameType));
      out.push("]");
      if (type.optionalModifier === "+") out.push("?");
      else if (type.optionalModifier === "-") out.push("-?");
      out.push(": ", renderType(type.templateType), " &#125;");
      return out;
    }

    case "typeOperator":
      return [`${type.operator} `, renderType(type.target)];

    case "query":
      return ["typeof ", renderType(type.queryType)];

    case "predicate": {
      const out: Children = [];
      if (type.asserts) out.push("asserts ");
      out.push(mdxEscape(type.name));
      if (type.targetType) out.push(" is ", renderType(type.targetType));
      return out;
    }

    case "templateLiteral": {
      const out: Children = ["`", mdxEscape(type.head)];
      for (const [tailType, tailText] of type.tail) {
        out.push(
          "$&#123;",
          renderType(tailType),
          "&#125;",
          mdxEscape(tailText),
        );
      }
      out.push("`");
      return out;
    }

    case "rest":
      return ["...", renderType(type.elementType)];

    case "optional":
      return [renderType(type.elementType), "?"];

    case "namedTupleMember":
      return [
        mdxEscape(`${type.name}${type.isOptional ? "?" : ""}: `),
        renderType(type.element),
      ];

    case "inferred":
      return type.constraint
        ? [
            `infer ${mdxEscape(type.name)} extends `,
            renderType(type.constraint),
          ]
        : `infer ${mdxEscape(type.name)}`;

    default:
      return mdxEscape(type.toString());
  }
}

function joinTypes(types: SomeType[], separator: string): Children {
  const out: Children = [];
  types.forEach((t, i) => {
    if (i > 0) out.push(separator);
    out.push(renderType(t));
  });
  return out;
}

function renderTypeParams(
  typeParameters: TypeParameterReflection[] | undefined,
): Children {
  if (!typeParameters || typeParameters.length === 0) return "";
  const out: Children = ["&lt;"];
  typeParameters.forEach((tp, i) => {
    if (i > 0) out.push(", ");
    out.push(mdxEscape(tp.name));
    if (tp.type) out.push(" extends ", renderType(tp.type));
    if (tp.default) out.push(" = ", renderType(tp.default));
  });
  out.push("&gt;");
  return out;
}

function renderParams(parameters: ParameterReflection[] | undefined): Children {
  const out: Children = [];
  (parameters ?? []).forEach((p, i) => {
    if (i > 0) out.push(", ");
    const prefix = `${p.flags.isRest ? "..." : ""}${p.name}${isOptionalParam(p) ? "?" : ""}: `;
    out.push(mdxEscape(prefix), p.type ? renderType(p.type) : "any");
  });
  return out;
}
