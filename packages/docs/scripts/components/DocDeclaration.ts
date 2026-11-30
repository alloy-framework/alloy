import {
  BasicScope,
  refkey,
  SourceFileContext,
  useContext,
  useScope,
} from "@alloy-js/core";
import { Declaration } from "@alloy-js/core/stc";
import type { DeclarationReflection } from "typedoc";

import { DocSymbol } from "../symbols/doc-symbol.js";

export interface DocDeclarationProps {
  name: string;
  apiItem: DeclarationReflection;
}

export function DocDeclaration(props: DocDeclarationProps) {
  const sfContext = useContext(SourceFileContext);
  const scope = useScope() as BasicScope;
  const sym = new DocSymbol(props.name, scope.symbols, sfContext!.path, {
    refkeys: refkey(props.apiItem),
  });
  return Declaration({ symbol: sym });
}
