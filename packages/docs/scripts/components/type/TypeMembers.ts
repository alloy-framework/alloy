import { code, mapJoin, type Children } from "@alloy-js/core";
import { ReflectionKind, type DeclarationReflection } from "typedoc";

import {
  Excerpt,
  InterfaceMembers,
  MdxParagraph,
  MdxSection,
} from "../stc/index.js";

export interface TypeMembersProps {
  type: DeclarationReflection;
}

export function TypeMembers(props: TypeMembersProps) {
  let extendsInfo: Children = "";

  const extendsTypes =
    props.type.kind === ReflectionKind.Class
      ? (props.type.extendedTypes?.slice(0, 1) ?? [])
      : (props.type.extendedTypes ?? []);

  if (extendsTypes.length > 0) {
    const extendsItems = mapJoin(
      () => extendsTypes,
      (type) => Excerpt({ type }),
      { joiner: "," },
    );

    extendsInfo = code`Extends ${extendsItems}`;
  }
  return MdxSection({ title: "Members" }).children(
    extendsInfo && MdxParagraph().children(extendsInfo),
    InterfaceMembers({ iface: props.type }),
  );
}
