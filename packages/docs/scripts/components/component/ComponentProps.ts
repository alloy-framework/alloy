import type { DeclarationReflection } from "typedoc";

import { InterfaceMembers, MdxSection } from "../stc/index.js";

export interface ComponentPropsProps {
  propType?: DeclarationReflection;
}

export function ComponentProps(props: ComponentPropsProps) {
  if (!props.propType) return "";

  return MdxSection({ title: "Props" }).children(
    InterfaceMembers({ iface: props.propType, flatten: true }),
  );
}
