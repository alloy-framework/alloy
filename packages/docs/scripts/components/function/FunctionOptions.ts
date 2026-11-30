import {
  DeclarationReflection,
  ReflectionKind,
  type SignatureReflection,
} from "typedoc";

import { InterfaceMembers, MdxSection } from "../stc/index.js";

export interface FunctionOptionsProps {
  sig: SignatureReflection;
}

export function FunctionOptions(props: FunctionOptionsProps) {
  const lastParam = props.sig.parameters?.at(-1);
  if (!lastParam || lastParam.name !== "options") return "";
  if (lastParam.type?.type !== "reference") return "";

  const optionsType = lastParam.type.reflection;
  if (
    !(optionsType instanceof DeclarationReflection) ||
    optionsType.kind !== ReflectionKind.Interface
  ) {
    return "";
  }

  return MdxSection({ title: "Options" }).children(
    InterfaceMembers({ iface: optionsType, flatten: true }),
  );
}
