import type { DeclarationReflection, SignatureReflection } from "typedoc";

import {
  Examples,
  FunctionOptions,
  FunctionParameters,
  FunctionReturn,
  FunctionSignature,
  MdxParagraph,
  MdxSection,
  Remarks,
  SeeAlso,
  Summary,
} from "../stc/index.js";

export interface FunctionOverloadDocProps {
  fn: DeclarationReflection;
  sig: SignatureReflection;
  overloadIndex: number;
  omitOverloadIndex?: boolean;
}

export function FunctionOverloadDoc(props: FunctionOverloadDocProps) {
  const root = props.omitOverloadIndex
    ? MdxParagraph()
    : MdxSection({ title: `Overload ${props.overloadIndex}` });

  return root.children(
    Summary({ type: props.sig }),
    FunctionSignature({ fn: props.fn, sig: props.sig }),
    FunctionParameters({ sig: props.sig }),
    FunctionOptions({ sig: props.sig }),
    FunctionReturn({ sig: props.sig }),
    Remarks({ type: props.sig }),
    Examples({ type: props.sig }),
    SeeAlso({ type: props.sig }),
  );
}
