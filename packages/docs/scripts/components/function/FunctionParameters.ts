import { code, mapJoin, type Children } from "@alloy-js/core";
import type { SignatureReflection } from "typedoc";

import { formatType, isOptionalParam, mdxEscape } from "../../utils.js";
import { MdxSection, TsDoc } from "../stc/index.js";

export interface FunctionParametersProps {
  sig: SignatureReflection;
}

export function FunctionParameters(props: FunctionParametersProps) {
  const params = mapJoin(
    () => props.sig.parameters ?? [],
    (param) => {
      const summary: Children = param.comment?.summary.length
        ? TsDoc({
            parts: param.comment.summary,
            context: props.sig,
            inline: true,
          })
        : "";
      return code`
        <tr>
          <td class="api-name">${param.flags.isRest ? "..." : ""}${param.name}</td>
          <td class="api-type">${isOptionalParam(param) ? `<Badge text="optional" variant="note" size="small" /> ` : ""}${mdxEscape(formatType(param.type))}</td>
          <td>${summary}</td>
        </tr>
      `;
    },
  );

  return MdxSection({ title: "Parameters" }).code`
    <table class="api-members">
      ${params}
    </table>
  `;
}
