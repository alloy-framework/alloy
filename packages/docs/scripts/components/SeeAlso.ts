import { code, mapJoin, useContext } from "@alloy-js/core";

import { ApiModelContext } from "../contexts/api-model.js";
import type {
  ApiItem,
  DocBlock,
  DocLinkTag,
  DocParagraph,
} from "../model/index.js";
import { MdxSection, TsDoc } from "./stc/index.js";

export interface SeeAlsoProps {
  type: ApiItem;
  splitContexts?: boolean;
}

export function SeeAlso(props: SeeAlsoProps) {
  if (
    !props.type.tsdocComment ||
    props.type.tsdocComment.seeBlocks.length === 0
  ) {
    return "";
  }

  const apiModel = useContext(ApiModelContext)!;
  const contextsProvided: DocBlock[] = [];
  const seeBlocks: DocBlock[] = [];

  for (const seeBlock of props.type.tsdocComment.seeBlocks) {
    const contextLink = props.splitContexts
      ? getSingleLinkTag(seeBlock)
      : undefined;
    if (contextLink?.referenceId !== undefined) {
      const resolvedType = apiModel.resolveReference(contextLink.referenceId);

      if (resolvedType && resolvedType.displayName.indexOf("Context") > -1) {
        contextsProvided.push(seeBlock);
      } else {
        seeBlocks.push(seeBlock);
      }
    } else {
      seeBlocks.push(seeBlock);
    }
  }

  const contextsProvidedList =
    contextsProvided.length > 0 &&
    MdxSection({ title: "Contexts provided" }).children(
      mapJoin(
        () => contextsProvided,
        (seeBlock) => {
          return code`
          * ${TsDoc({ node: seeBlock, context: props.type })}
        `;
        },
      ),
    );

  const seeAlsoList =
    seeBlocks.length > 0 &&
    MdxSection({ title: "See also" }).children(
      mapJoin(
        () => seeBlocks,
        (seeBlock) => {
          return code`
          * ${TsDoc({ node: seeBlock, context: props.type })}
        `;
        },
      ),
    );

  return [contextsProvidedList, seeAlsoList];
}

function getSingleLinkTag(seeBlock: DocBlock): DocLinkTag | undefined {
  if (seeBlock.content.nodes.length !== 1) return undefined;
  const first = seeBlock.content.nodes[0];
  if (first.kind !== "Paragraph") return undefined;
  const significant = (first as DocParagraph).nodes.filter(
    (n) =>
      n.kind !== "SoftBreak" &&
      !(n.kind === "PlainText" && "text" in n && String(n.text).trim() === ""),
  );
  if (significant[0]?.kind === "LinkTag") {
    return significant[0] as DocLinkTag;
  }
  return undefined;
}
