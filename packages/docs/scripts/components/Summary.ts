import type { DeclarationReflection, SignatureReflection } from "typedoc";

import { getComment } from "../utils.js";
import { MdxParagraph, TsDoc } from "./stc/index.js";

export interface SummaryProps {
  type?: DeclarationReflection | SignatureReflection;
}

export function Summary(props: SummaryProps) {
  if (!props.type) return "";
  const comment = getComment(props.type);
  if (!comment || comment.summary.length === 0) return "";

  return MdxParagraph().children(
    TsDoc({
      parts: comment.summary,
      context: props.type,
    }),
  );
}
