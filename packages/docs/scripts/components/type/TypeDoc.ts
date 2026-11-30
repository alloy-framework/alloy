import { ReflectionKind } from "typedoc";

import type { TypeApi } from "../../build-json.js";
import { cleanExcerpt, formatTypeAliasDeclaration } from "../../utils.js";
import {
  Code,
  DocSourceFile,
  Examples,
  MdxParagraph,
  Remarks,
  SeeAlso,
  Summary,
  TypeMembers,
} from "../stc/index.js";

export interface TypeDocProps {
  type: TypeApi;
}

export function TypeDoc(props: TypeDocProps) {
  const apiType = props.type.type;
  const title = apiType.name;

  return DocSourceFile({ title, declares: [apiType] }).children(
    Summary({ type: apiType }),
    apiType.kind === ReflectionKind.TypeAlias
      ? MdxParagraph().children(
          Code({ language: "ts" }).children(
            cleanExcerpt(formatTypeAliasDeclaration(apiType)),
          ),
        )
      : TypeMembers({ type: apiType }),
    Remarks({ type: apiType }),
    Examples({ type: apiType }),
    SeeAlso({ type: apiType }),
  );
}
