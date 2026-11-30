import { code } from "@alloy-js/core";

import type { ContextApi } from "../../build-json.js";
import { cleanExcerpt, formatVariableDeclaration } from "../../utils.js";
import { Code, MdxParagraph } from "../stc/index.js";

export interface ContextSignatureProps {
  context: ContextApi;
}

export function ContextSignature(props: ContextSignatureProps) {
  const c = code`${cleanExcerpt(formatVariableDeclaration(props.context.contextVariable))}`;
  return MdxParagraph().children(Code({ language: "ts" }).children(c));
}
