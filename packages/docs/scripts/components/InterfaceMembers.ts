import { code, join, type Children } from "@alloy-js/core";
import { ReflectionKind, type DeclarationReflection } from "typedoc";

import {
  flattenedMembers,
  formatParameters,
  formatType,
  getComment,
  getPropertyType,
  mdxEscape,
} from "../utils.js";
import { Excerpt, TsDoc } from "./stc/index.js";

export interface InterfaceMembersProps {
  iface: DeclarationReflection;
  flatten?: boolean;
}
export function InterfaceMembers(props: InterfaceMembersProps) {
  const members = props.flatten
    ? flattenedMembers(props.iface)
    : (props.iface.children ?? []).filter((m) => !m.inheritedFrom);

  const rows: Children[] = [];

  for (const member of members) {
    switch (member.kind) {
      case ReflectionKind.Property:
      case ReflectionKind.Accessor: {
        const isProtected = Boolean(member.flags.isProtected);
        const comment = getComment(member);
        const summary: Children = comment?.summary.length
          ? TsDoc({
              parts: comment.summary,
              context: member,
              inline: true,
            })
          : "";
        const remarksTag = comment?.getTag("@remarks");
        const remarks: Children = remarksTag
          ? TsDoc({
              parts: remarksTag.content,
              context: member,
              inline: true,
            })
          : "";
        const sep: Children = summary && remarks ? " " : "";
        rows.push(code`
          <tr>
            <td class="api-name">${isProtected ? `<Badge text="protected" variant="caution" size="small" /> ` : ""}${member.name}</td>
            <td class="api-type">${member.flags.isOptional ? `<Badge text="optional" variant="note" size="small" /> ` : ""}${Excerpt({ type: getPropertyType(member) })}</td>
            <td>${summary}${sep}${remarks}</td>
          </tr>
        `);
        break;
      }
      case ReflectionKind.Method: {
        const isProtected = Boolean(member.flags.isProtected);
        const signatures = member.signatures ?? [];
        for (const sig of signatures) {
          const sigText = mdxEscape(
            `(${formatParameters(sig.parameters)}) => ${sig.type ? formatType(sig.type) : "void"}`,
          );
          const comment = sig.comment ?? member.comment;
          const summary: Children = comment?.summary.length
            ? TsDoc({
                parts: comment.summary,
                context: sig,
                inline: true,
              })
            : "";
          rows.push(code`
            <tr>
              <td class="api-name">${isProtected ? `<Badge text="protected" variant="caution" size="small" /> ` : ""}${member.name}</td>
              <td class="api-type">${sigText}</td>
              <td>${summary}</td>
            </tr>
          `);
        }
        break;
      }
      case ReflectionKind.Constructor: {
        const signatures = member.signatures ?? [];
        for (const sig of signatures) {
          const sigText = mdxEscape(`(${formatParameters(sig.parameters)})`);
          const comment = sig.comment ?? member.comment;
          const summary: Children = comment?.summary.length
            ? TsDoc({
                parts: comment.summary,
                context: sig,
                inline: true,
              })
            : "";
          rows.push(code`
            <tr>
              <td class="api-name">constructor</td>
              <td class="api-type">${sigText}</td>
              <td>${summary}</td>
            </tr>
          `);
        }
        break;
      }
    }
  }

  for (const callSig of props.iface.signatures ?? []) {
    if (callSig.kind !== ReflectionKind.CallSignature) continue;
    if (!props.flatten && callSig.inheritedFrom) continue;
    const sigText = mdxEscape(
      `(${formatParameters(callSig.parameters)}) => ${callSig.type ? formatType(callSig.type) : "void"}`,
    );
    const summary: Children = callSig.comment?.summary.length
      ? TsDoc({
          parts: callSig.comment.summary,
          context: callSig,
          inline: true,
        })
      : "";
    rows.push(code`
      <tr>
        <td class="api-name">Call signature</td>
        <td class="api-type">${sigText}</td>
        <td>${summary}</td>
      </tr>
    `);
  }

  for (const indexer of props.iface.indexSignatures ?? []) {
    if (!props.flatten && indexer.inheritedFrom) continue;
    const summary: Children = indexer.comment?.summary.length
      ? TsDoc({
          parts: indexer.comment.summary,
          context: indexer,
          inline: true,
        })
      : "";
    rows.push(code`
      <tr>
        <td class="api-name">Indexer</td>
        <td class="api-type">[${mdxEscape(formatParameters(indexer.parameters))}]: ${Excerpt({ type: indexer.type })}</td>
        <td>${summary}</td>
      </tr>
    `);
  }

  return code`
    <table class="api-members">
      ${join(rows)}
    </table>
  `;
}
