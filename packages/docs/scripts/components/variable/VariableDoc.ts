import type { VariableApi } from "../../build-json.js";
import { cleanExcerpt, formatVariableDeclaration } from "../../utils.js";
import {
  Code,
  DocSourceFile,
  Examples,
  MdxParagraph,
  Remarks,
  SeeAlso,
  Summary,
} from "../stc/index.js";

export interface VariableDocProps {
  variable: VariableApi;
}

export function VariableDoc(props: VariableDocProps) {
  const apiVariable = props.variable.variable;
  const title = apiVariable.name;
  const excerptText = cleanExcerpt(formatVariableDeclaration(apiVariable));

  return DocSourceFile({ title, declares: apiVariable }).children(
    Summary({ type: apiVariable }),
    excerptText
      ? MdxParagraph().children(Code({ language: "ts" }).children(excerptText))
      : "",
    Remarks({ type: apiVariable }),
    Examples({ type: apiVariable }),
    SeeAlso({ type: apiVariable }),
  );
}
