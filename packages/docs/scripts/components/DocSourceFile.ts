import { type Children } from "@alloy-js/core";
import { SourceFile } from "@alloy-js/core/stc";
import { DeclarationReflection } from "typedoc";

import { Reference } from "./Reference.js";
import { DocDeclaration, Frontmatter } from "./stc/index.js";

export type DeclarationDescriptor =
  | DeclarationReflection
  | { name: string; apiItem: DeclarationReflection };

export interface DocSourceFileProps {
  children?: Children;
  title: string;
  declares?: DeclarationDescriptor | DeclarationDescriptor[];
}

export function DocSourceFile(props: DocSourceFileProps) {
  const descriptors =
    props.declares === undefined
      ? []
      : Array.isArray(props.declares)
        ? props.declares
        : [props.declares];

  const declarations = descriptors.map((descriptor) => {
    if (descriptor instanceof DeclarationReflection) {
      return DocDeclaration({
        name: descriptor.name,
        apiItem: descriptor,
      });
    } else {
      return DocDeclaration({
        name: descriptor.name,
        apiItem: descriptor.apiItem,
      });
    }
  });

  return SourceFile({
    path: props.title.replaceAll(" ", "-") + ".mdx",
    reference: Reference,
    filetype: "mdx",
  }).children(
    declarations,
    Frontmatter({ title: props.title }),
    props.children,
  );
}
