import { text, useContext, type Children } from "@alloy-js/core";
import {
  br,
  group,
  hbr,
  ifBreak,
  indent,
  List,
  sbr,
  Show,
} from "@alloy-js/core/stc";
import type { DeclarationReflection } from "typedoc";

import type { ComponentApi } from "../../build-json.js";
import { ImportPathContext } from "../../contexts/import-path.js";
import {
  flattenedMembers,
  formatType,
  getPackageName,
  getPropertyType,
} from "../../utils.js";
import { Code, MdxParagraph } from "../stc/index.js";

export interface ComponentSignatureProps {
  component: ComponentApi;
  propsType?: DeclarationReflection;
}

export function ComponentSignature(props: ComponentSignatureProps) {
  let paramHelp: Children = "";
  let stcParamHelp: Children = "";
  const hasChildren =
    props.propsType &&
    (props.propsType.children ?? []).some((prop) => prop.name === "children");
  // construct the code snippet for the component signature
  if (props.propsType) {
    const members = flattenedMembers(props.propsType).filter(
      (prop) => prop.name !== "children",
    );
    paramHelp = List({ line: true }).children(...members.map(propHelp));

    stcParamHelp = List({
      comma: true,
      line: true,
      ender: ifBreak({ flatContents: "", children: "," }),
    }).children(...members.map(stcPropHelp));
  }

  const name = props.component.componentFunction.name;
  const packageSrc =
    useContext(ImportPathContext) ??
    getPackageName(props.component.componentFunction);

  const jsxCode = text`
    import { ${name} } from "${packageSrc}";${hbr()}${hbr()}

    ${group().text`<${name}${indent().children(
      paramHelp === "" ? "" : br(),
      paramHelp,
    )}${sbr()}${hasChildren ? ">" : " />"}`}
    ${Show({ when: hasChildren }).text`
      ${indent().children(hbr(), "{children}")}
      ${hbr()}
      </${name}> 
    `}

  `;

  const stcCode = text`
    import { ${name} } from "${packageSrc}/stc";${hbr()}${hbr()}

    ${group().text`
      ${name}({${indent().children(
        stcParamHelp === "" ? "" : br(),
        stcParamHelp,
      )}${br()}}).children(children)
    `}
  `;

  return MdxParagraph().code`
    <Tabs syncKey="component-style">
      <TabItem label="jsx">
        ${Code({ language: "tsx" }).children(jsxCode)}
      </TabItem>
      <TabItem label="stc">
        ${Code({ language: "ts" }).children(stcCode)}
      </TabItem>
    </Tabs>
  `;
}

function propHelp(prop: DeclarationReflection) {
  const propType = getPropertyType(prop);
  if (!propType) {
    return undefined;
  }
  const typeText = formatType(propType);
  if (typeText === "boolean") {
    return `${prop.name}`;
  } else if (typeText === "string") {
    return `${prop.name}="string"`;
  } else if (typeText === "number") {
    return `${prop.name}={number}`;
  } else {
    return `${prop.name}={${escapeForTemplateLiteral(typeText)}}`;
  }
}

function stcPropHelp(prop: DeclarationReflection) {
  const propType = getPropertyType(prop);
  return `${prop.name}: ${propType ? escapeForTemplateLiteral(formatType(propType)) : ""}`;
}

function escapeForTemplateLiteral(text: string) {
  return text.replaceAll("`", "\\`").replaceAll("${", "\\${");
}
