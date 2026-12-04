import { code, For, refkey, type Children } from "@alloy-js/core";
import {
  DeriveAttribute,
  EnumDeclaration,
  EnumVariant,
  Field,
  FunctionDeclaration,
  ImplBlock,
  InnerDocComment,
  MacroCall,
  MatchArm,
  MatchExpression,
  SourceFile,
  useRustNamePolicy,
  Value,
} from "@alloy-js/rust";
import { std } from "@alloy-js/rust/builtins";

import { useService } from "../context/service-context.js";
import type { ErrorVariantSpec } from "../schema.js";
import { TypeExpression } from "./type-ref.jsx";

export function ErrorModule(): Children {
  const { spec, refs } = useService();
  const namePolicy = useRustNamePolicy();

  const renderVariant = (variant: ErrorVariantSpec): Children => {
    if (variant.kind === "tuple") {
      return (
        <EnumVariant
          name={variant.name}
          refkey={refkey(variant)}
          doc={variant.doc}
          fields={[<TypeExpression type={variant.payload ?? "string"} />]}
        />
      );
    }

    if (variant.kind === "struct") {
      return (
        <EnumVariant
          name={variant.name}
          refkey={refkey(variant)}
          kind="struct"
          doc={variant.doc}
        >
          <For each={variant.fields ?? []} hardline>
            {(field) => (
              <Field
                name={field.name}
                refkey={refkey(field)}
                type={<TypeExpression type={field.type} />}
              />
            )}
          </For>
        </EnumVariant>
      );
    }

    return (
      <EnumVariant
        name={variant.name}
        refkey={refkey(variant)}
        doc={variant.doc}
      />
    );
  };

  const renderDisplayArm = (variant: ErrorVariantSpec): Children => {
    const variantName = namePolicy.getName(variant.name, "enum-variant");

    if (variant.kind === "tuple") {
      return (
        <MatchArm pattern={code`Self::${variantName}(detail)`}>
          <MacroCall
            name="write"
            args={["f", <Value value={`${variant.message}: {}`} />, "detail"]}
          />
        </MatchArm>
      );
    }

    if (variant.kind === "struct") {
      const fieldNames = (variant.fields ?? []).map((field) =>
        namePolicy.getName(field.name, "field"),
      );
      const formatPattern =
        fieldNames.length > 0
          ? `${variant.message}: ${fieldNames.map((name) => `${name}={}`).join(", ")}`
          : variant.message;
      return (
        <MatchArm
          pattern={code`Self::${variantName} { ${fieldNames.join(", ")} }`}
        >
          <MacroCall
            name="write"
            args={["f", <Value value={formatPattern} />, ...fieldNames]}
          />
        </MatchArm>
      );
    }

    return (
      <MatchArm pattern={code`Self::${variantName}`}>
        <MacroCall
          name="write"
          args={["f", <Value value={variant.message} />]}
        />
      </MatchArm>
    );
  };

  return (
    <SourceFile
      path="error.rs"
      pub
      header={
        <InnerDocComment>
          {`Error types returned by the ${spec.name} client.`}
        </InnerDocComment>
      }
    >
      <EnumDeclaration
        name={`${spec.name}Error`}
        refkey={refs.errorType}
        pub
        attributes={[
          <DeriveAttribute traits={["Debug", "Clone", "PartialEq", "Eq"]} />,
        ]}
        doc={`Errors produced when calling the ${spec.name} service.`}
      >
        <For each={spec.errors} hardline>
          {renderVariant}
        </For>
      </EnumDeclaration>
      <hbr />
      <hbr />
      <ImplBlock trait={std.fmt.Display} type={refs.errorType}>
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
          <MatchExpression expression="self">
            <For each={spec.errors} hardline>
              {renderDisplayArm}
            </For>
          </MatchExpression>
        </FunctionDeclaration>
      </ImplBlock>
      <hbr />
      <hbr />
      <ImplBlock trait={std.error.Error} type={refs.errorType} />
    </SourceFile>
  );
}
