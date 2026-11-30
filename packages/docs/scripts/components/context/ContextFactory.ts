import type { ContextApi } from "../../build-json.js";
import { getSignatures } from "../../utils.js";
import {
  FunctionParameters,
  FunctionSignature,
  MdxSection,
  Remarks,
  Summary,
} from "../stc/index.js";

export interface ContextFactoryProps {
  context: ContextApi;
}

export function ContextFactory(props: ContextFactoryProps) {
  const { contextFactory } = props.context;
  if (!contextFactory) return null;

  const sig = getSignatures(contextFactory)[0];
  if (!sig) return null;

  const section = MdxSection({ title: "Factory" });

  return section.children(
    FunctionSignature({ fn: contextFactory, sig }),
    Summary({ type: sig }),
    FunctionParameters({ sig }),
    Remarks({ type: sig }),
  );
}
