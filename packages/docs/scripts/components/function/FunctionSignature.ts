import { code, useContext } from "@alloy-js/core";
import type { DeclarationReflection, SignatureReflection } from "typedoc";

import { ImportPathContext } from "../../contexts/import-path.js";
import { cleanExcerpt, formatSignature, getPackageName } from "../../utils.js";
import { Code, MdxParagraph } from "../stc/index.js";

export interface FunctionSignatureProps {
  fn: DeclarationReflection;
  sig: SignatureReflection;
}

export function FunctionSignature(props: FunctionSignatureProps) {
  const importPath = useContext(ImportPathContext) ?? getPackageName(props.fn);
  const c = code`
    import { ${props.fn.name} } from "${importPath}";

    ${cleanExcerpt(formatSignature(props.fn.name, props.sig))}
  `;

  return MdxParagraph().children(Code({ language: "ts" }).children(c));
}
