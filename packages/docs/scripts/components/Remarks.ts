import type { DeclarationReflection, SignatureReflection } from "typedoc";

import { getComment } from "../utils.js";
import { MdxSection, TsDoc } from "./stc/index.js";

export interface RemarksProps {
  type: DeclarationReflection | SignatureReflection;
}

export function Remarks(props: RemarksProps) {
  const remarks = getComment(props.type)?.getTag("@remarks");
  if (!remarks) return "";

  return MdxSection({ title: "Remarks" }).children(
    TsDoc({ parts: remarks.content, context: props.type }),
  );
}
