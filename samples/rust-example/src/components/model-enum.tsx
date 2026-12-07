import { code, For, memberRefkey, refkey, type Children } from "@alloy-js/core";
import {
  EnumDeclaration,
  EnumVariant,
  FunctionDeclaration,
  ImplBlock,
  MacroCall,
  MatchArm,
  MatchExpression,
  ReferenceType,
  ValueExpression,
} from "@alloy-js/rust";
import { std } from "@alloy-js/rust/builtins";

import type { EnumSpec } from "../schema.js";

export interface ModelEnumProps {
  enumSpec: EnumSpec;
}

export function ModelEnum(props: ModelEnumProps): Children {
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
        <For each={props.enumSpec.variants} comma hardline enderPunctuation>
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
                <MatchArm pattern={memberRefkey(enumRef, refkey(variant))}>
                  <ValueExpression value={variant.wireValue} />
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
              type: (
                <ReferenceType mutable type={code`${std.fmt.Formatter}<'_>`} />
              ),
            },
          ]}
          returnType={std.fmt.Result}
        >
          <MacroCall
            name={std.macros.write}
            args={["f", '"{}"', "self.as_str()"]}
          />
        </FunctionDeclaration>
      </ImplBlock>
    </>
  );
}
