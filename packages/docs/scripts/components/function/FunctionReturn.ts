import type { SignatureReflection } from "typedoc";

import { Excerpt, MdxSection, TsDoc } from "../stc/index.js";

export interface FunctionReturnProps {
  sig: SignatureReflection;
}

export function FunctionReturn(props: FunctionReturnProps) {
  const returnsTag = props.sig.comment?.getTag("@returns");

  return MdxSection({ title: "Returns" }).children(
    Excerpt({ type: props.sig.type }),
    returnsTag && TsDoc({ parts: returnsTag.content, context: props.sig }),
  );
}
