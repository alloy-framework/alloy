import type { FunctionApi } from "../../build-json.js";
import { getSignatures } from "../../utils.js";
import { DocSourceFile, FunctionOverloadDoc } from "../stc/index.js";

export interface FunctionDocProps {
  fn: FunctionApi;
}

export function FunctionDoc(props: FunctionDocProps) {
  const fn = props.fn.fn;
  const signatures = getSignatures(fn);

  return DocSourceFile({ title: fn.name, declares: [fn] }).children(
    signatures.map((sig, i) =>
      FunctionOverloadDoc({
        fn,
        sig,
        overloadIndex: i + 1,
        omitOverloadIndex: signatures.length === 1,
      }),
    ),
  );
}
