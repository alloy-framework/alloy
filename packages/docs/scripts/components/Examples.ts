import type { DeclarationReflection, SignatureReflection } from "typedoc";

import { getComment } from "../utils.js";
import { MdxParagraph, MdxSection, TsDoc } from "./stc/index.js";

export interface ExamplesProps {
  type: DeclarationReflection | SignatureReflection;
}

export function Examples(props: ExamplesProps) {
  const exampleBlocks = getComment(props.type)?.getTags("@example") ?? [];
  if (exampleBlocks.length === 0) return "";

  const exampleCode = exampleBlocks.map((block) =>
    MdxParagraph().children(
      TsDoc({ parts: block.content, context: props.type }),
    ),
  );

  return MdxSection({
    title: `Example${exampleBlocks.length > 1 ? "s" : ""}`,
  }).children(exampleCode);
}
