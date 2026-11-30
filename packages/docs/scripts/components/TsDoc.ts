import { join, refkey, useContext, type Children } from "@alloy-js/core";
import { Reflection, type CommentDisplayPart } from "typedoc";

import { ApiModelContext } from "../contexts/api-model.js";
import { getPackageName, mdxEscape, resolveTsDocLink } from "../utils.js";
import * as stc from "./stc/index.js";

export interface TsDocProps {
  parts: CommentDisplayPart[];
  context?: Reflection;
  inline?: boolean;
}

export function TsDoc(props: TsDocProps): Children {
  const project = useContext(ApiModelContext)!;
  const currentPkgName = props.context
    ? getPackageName(props.context)
    : undefined;

  const blocks: Children[] = [];
  let currentParagraph: Children[] = [];

  const flushParagraph = () => {
    if (currentParagraph.length > 0) {
      blocks.push(currentParagraph);
      currentParagraph = [];
    }
  };

  for (const part of props.parts) {
    switch (part.kind) {
      case "text": {
        const segments = part.text.split(/\n\n/);
        segments.forEach((seg, i) => {
          if (i > 0) {
            flushParagraph();
          }
          const normalized = props.inline ? seg.replace(/\n/g, " ") : seg;
          if (normalized) {
            currentParagraph.push(mdxEscape(normalized));
          }
        });
        break;
      }

      case "code": {
        const text = part.text;
        if (text.startsWith("```")) {
          const match = text.match(/^```([^\n]*)\n([\s\S]*?)```$/);
          if (match) {
            flushParagraph();
            const lang = match[1].trim() || "ts";
            const codeContent = match[2]
              .replace(/\\/g, "\\\\")
              .replace(/"/g, '\\"')
              .replace(/\n/g, "\\n");
            blocks.push(
              ` <pre><code class="language-${lang}">{"${codeContent}"}</code></pre>`,
            );
            break;
          }
        }
        const rawCode =
          text.startsWith("```") && text.endsWith("```")
            ? text.slice(3, -3)
            : text.startsWith("`") && text.endsWith("`")
              ? text.slice(1, -1)
              : text;
        const escaped = rawCode.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
        currentParagraph.push(`<code>{"${escaped}"}</code>`);
        break;
      }

      case "inline-tag": {
        if (part.tag === "@link") {
          if (part.target instanceof Reflection) {
            currentParagraph.push(
              stc.Reference({
                refkey: refkey(part.target),
                linkText: part.tsLinkText,
                fallbackText: mdxEscape(part.text),
              }),
            );
          } else if (typeof part.target === "string") {
            currentParagraph.push(
              `<a href="${part.target}">${part.tsLinkText || part.text}</a>`,
            );
          } else {
            const resolved = resolveTsDocLink(
              part.text,
              currentPkgName,
              project,
            );
            if (resolved) {
              currentParagraph.push(
                stc.Reference({
                  refkey: refkey(resolved),
                  linkText: part.tsLinkText,
                  fallbackText: mdxEscape(part.text),
                }),
              );
            } else {
              currentParagraph.push(mdxEscape(part.tsLinkText || part.text));
            }
          }
        }
        break;
      }
    }
  }

  flushParagraph();

  if (blocks.length === 0) return "";
  if (props.inline) {
    return join(blocks, { joiner: " " });
  }
  return join(blocks, { joiner: "\n\n" });
}
