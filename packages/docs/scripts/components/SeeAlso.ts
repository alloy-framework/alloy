import { code, mapJoin, useContext } from "@alloy-js/core";
import {
  Reflection,
  type CommentDisplayPart,
  type DeclarationReflection,
  type ProjectReflection,
  type SignatureReflection,
} from "typedoc";

import { ApiModelContext } from "../contexts/api-model.js";
import {
  getComment,
  getPackageName,
  resolveTsDocLink,
  splitSeeParts,
} from "../utils.js";
import { MdxSection, TsDoc } from "./stc/index.js";

export interface SeeAlsoProps {
  type: DeclarationReflection | SignatureReflection;
  splitContexts?: boolean;
}

export function SeeAlso(props: SeeAlsoProps) {
  const seeTags = getComment(props.type)?.getTags("@see") ?? [];
  if (seeTags.length === 0) return "";

  const project = useContext(ApiModelContext)!;
  const currentPkgName = getPackageName(props.type);
  const contextsProvided: CommentDisplayPart[][] = [];
  const seeBlocks: CommentDisplayPart[][] = [];

  for (const seeTag of seeTags) {
    for (const parts of splitSeeParts(seeTag.content)) {
      const target = props.splitContexts
        ? getLeadingLinkTarget(parts, currentPkgName, project)
        : undefined;
      if (target && target.name.includes("Context")) {
        contextsProvided.push(parts);
      } else {
        seeBlocks.push(parts);
      }
    }
  }

  const contextsProvidedList =
    contextsProvided.length > 0 &&
    MdxSection({ title: "Contexts provided" }).children(
      mapJoin(
        () => contextsProvided,
        (parts) => code`
          * ${TsDoc({ parts, context: props.type })}
        `,
      ),
    );

  const seeAlsoList =
    seeBlocks.length > 0 &&
    MdxSection({ title: "See also" }).children(
      mapJoin(
        () => seeBlocks,
        (parts) => code`
          * ${TsDoc({ parts, context: props.type })}
        `,
      ),
    );

  return [contextsProvidedList, seeAlsoList];
}

function getLeadingLinkTarget(
  parts: CommentDisplayPart[],
  currentPkgName: string | undefined,
  project: ProjectReflection,
): Reflection | undefined {
  const first = parts.find((p) => !(p.kind === "text" && p.text.trim() === ""));
  if (!first || first.kind !== "inline-tag" || first.tag !== "@link") {
    return undefined;
  }
  if (first.target instanceof Reflection) {
    return first.target;
  }
  if (typeof first.target !== "string") {
    return resolveTsDocLink(first.text, currentPkgName, project);
  }
  return undefined;
}
