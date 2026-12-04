import { code, For, refkey, type Children } from "@alloy-js/core";
import {
  EnumDeclaration,
  EnumVariant,
  FunctionDeclaration,
  ImplBlock,
  MacroCall,
  MatchArm,
  MatchExpression,
  useRustNamePolicy,
  Value,
} from "@alloy-js/rust";
import { std } from "@alloy-js/rust/builtins";

import type { EnumSpec } from "../schema.js";

export interface ModelEnumProps {
  enumSpec: EnumSpec;
}

export function ModelEnum(props: ModelEnumProps): Children {
  const namePolicy = useRustNamePolicy();
  const enumRef = refkey(props.enumSpec);

  return (
    <>
      <EnumDeclaration
        name={props.enumSpec.name}
        refkey={enumRef}
        pub
        derives={["Debug", "Clone", "Copy", "PartialEq", "Eq"]}
        doc={props.enumSpec.doc}
      >
        <For each={props.enumSpec.variants} hardline>
          {(variant) => (
            <EnumVariant
              name={variant.name}
              refkey={refkey(variant)}
              doc={variant.doc}
            />
          )}
        </For>
      </EnumDeclaration>
      <hbr />
      <hbr />
      <ImplBlock type={enumRef}>
        <FunctionDeclaration
          name="as_str"
          pub
          receiver="&self"
          returnType="&'static str"
          doc="Returns the wire representation for this enum variant."
        >
          <MatchExpression expression="self">
            <For each={props.enumSpec.variants} hardline>
              {(variant) => (
                <MatchArm
                  pattern={code`Self::${namePolicy.getName(variant.name, "enum-variant")}`}
                >
                  <Value value={variant.wireValue} />
                </MatchArm>
              )}
            </For>
          </MatchExpression>
        </FunctionDeclaration>
      </ImplBlock>
      <hbr />
      <hbr />
      <ImplBlock trait={std.fmt.Display} type={enumRef}>
        <FunctionDeclaration
          name="fmt"
          receiver="&self"
          parameters={[
            {
              name: "f",
              type: code`${std.fmt.Formatter}<'_>`,
              refType: "&mut",
            },
          ]}
          returnType={std.fmt.Result}
        >
          <MacroCall name="write" args={["f", '"{}"', "self.as_str()"]} />
        </FunctionDeclaration>
      </ImplBlock>
    </>
  );
}
