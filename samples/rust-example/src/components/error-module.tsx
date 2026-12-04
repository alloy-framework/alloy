import {
  code,
  computed,
  For,
  memberRefkey,
  refkey,
  useBinder,
  type Children,
} from "@alloy-js/core";
import {
  EnumDeclaration,
  EnumVariant,
  Field,
  FunctionDeclaration,
  ImplBlock,
  MacroCall,
  MatchArm,
  MatchExpression,
  ReferenceType,
  SourceFile,
  ValueExpression,
} from "@alloy-js/rust";
import { std } from "@alloy-js/rust/builtins";

import { useService } from "../context/service-context.js";
import type { ErrorVariantSpec, TypeRef } from "../schema.js";
import { TypeExpression } from "./type-ref.jsx";

function escapeFormatLiteral(text: string): string {
  return text.replaceAll("{", "{{").replaceAll("}", "}}");
}

function usesDebugFormat(typeRef: TypeRef): boolean {
  if (typeof typeRef === "string") {
    return false;
  }
  return !("enum" in typeRef);
}

function canTypeDeriveEq(typeRef: TypeRef): boolean {
  if (typeof typeRef === "string") {
    return typeRef !== "f64";
  }
  if ("enum" in typeRef) {
    return true;
  }
  if ("list" in typeRef) {
    return canTypeDeriveEq(typeRef.list);
  }
  if ("map" in typeRef) {
    return canTypeDeriveEq(typeRef.map);
  }
  return false;
}

function canVariantDeriveEq(variant: ErrorVariantSpec): boolean {
  if (variant.kind === "tuple") {
    return canTypeDeriveEq(variant.payload ?? "string");
  }
  if (variant.kind === "struct") {
    return (variant.fields ?? []).every((field) => canTypeDeriveEq(field.type));
  }
  return true;
}

interface StructErrorDisplayArmProps {
  variant: ErrorVariantSpec;
  variantPattern: Children;
}

function StructErrorDisplayArm(props: StructErrorDisplayArmProps): Children {
  const binder = useBinder();
  const fields = props.variant.fields ?? [];

  const resolvedFields = computed(() => {
    const rawItems = fields.map((field) => {
      const sym = binder?.getSymbolForRefkey(refkey(field)).value;
      return {
        fieldName: sym ? sym.name : field.name,
        debug: usesDebugFormat(field.type),
      };
    });

    const usedBindings = new Set(
      rawItems
        .map((item) => item.fieldName)
        .filter((name) => !name.startsWith("r#")),
    );

    return rawItems.map((item) => {
      if (!item.fieldName.startsWith("r#")) {
        return {
          ...item,
          bindingName: item.fieldName,
        };
      }

      const base = item.fieldName.slice(2);
      let bindingName = `${base}_val`;
      let suffix = 2;
      while (usedBindings.has(bindingName)) {
        bindingName = `${base}_val_${suffix++}`;
      }
      usedBindings.add(bindingName);
      return {
        ...item,
        bindingName,
      };
    });
  });

  const patternBindings = computed(() =>
    resolvedFields.value
      .map((field) =>
        field.bindingName === field.fieldName
          ? field.fieldName
          : `${field.fieldName}: ${field.bindingName}`,
      )
      .join(", "),
  );

  const writeCall = computed(() => {
    const escapedMessage = escapeFormatLiteral(props.variant.message);
    const items = resolvedFields.value;
    if (items.length === 0) {
      return (
        <MacroCall
          name={std.macros.write}
          args={["f", <ValueExpression value={escapedMessage} />]}
        />
      );
    }

    const segments = items.map((item) => {
      const displayLabel = escapeFormatLiteral(
        item.fieldName.startsWith("r#")
          ? item.fieldName.slice(2)
          : item.fieldName,
      );
      return item.debug
        ? `${displayLabel}={${item.bindingName}:?}`
        : `${displayLabel}={${item.bindingName}}`;
    });
    const formatPattern = `${escapedMessage}: ${segments.join(", ")}`;
    return (
      <MacroCall
        name={std.macros.write}
        args={["f", <ValueExpression value={formatPattern} />]}
      />
    );
  });

  return (
    <MatchArm
      pattern={
        fields.length > 0
          ? code`${props.variantPattern} { ${() => patternBindings.value} }`
          : code`${props.variantPattern} {}`
      }
    >
      {() => writeCall.value}
    </MatchArm>
  );
}

export function ErrorModule(): Children {
  const { spec, errors, refs } = useService();
  const canDeriveEq = errors.every(canVariantDeriveEq);

  const renderVariant = (variant: ErrorVariantSpec): Children => {
    if (variant.kind === "tuple") {
      return (
        <EnumVariant
          name={variant.name}
          refkey={refkey(variant)}
          doc={variant.doc}
          tuple={[<TypeExpression type={variant.payload ?? "string"} />]}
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
          <For each={variant.fields ?? []} comma hardline enderPunctuation>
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
    const variantPattern = memberRefkey(refs.errorType, refkey(variant));

    if (variant.kind === "tuple") {
      const payloadType = variant.payload ?? "string";
      const placeholder = usesDebugFormat(payloadType)
        ? "{detail:?}"
        : "{detail}";
      const formatPattern = `${escapeFormatLiteral(variant.message)}: ${placeholder}`;
      return (
        <MatchArm pattern={code`${variantPattern}(detail)`}>
          <MacroCall
            name={std.macros.write}
            args={["f", <ValueExpression value={formatPattern} />]}
          />
        </MatchArm>
      );
    }

    if (variant.kind === "struct") {
      return (
        <StructErrorDisplayArm
          variant={variant}
          variantPattern={variantPattern}
        />
      );
    }

    return (
      <MatchArm pattern={variantPattern}>
        <MacroCall
          name={std.macros.write}
          args={[
            "f",
            <ValueExpression value={escapeFormatLiteral(variant.message)} />,
          ]}
        />
      </MatchArm>
    );
  };

  return (
    <SourceFile
      path="error.rs"
      pub
      doc={`Error types returned by the ${spec.name} client.`}
    >
      <EnumDeclaration
        name={`${spec.name}Error`}
        refkey={refs.errorType}
        pub
        derives={
          canDeriveEq
            ? ["Debug", "Clone", "PartialEq", "Eq"]
            : ["Debug", "Clone", "PartialEq"]
        }
        doc={`Errors produced when calling the ${spec.name} service.`}
      >
        <For each={errors} comma hardline enderPunctuation>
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
              type: (
                <ReferenceType mutable type={code`${std.fmt.Formatter}<'_>`} />
              ),
            },
          ]}
          returnType={std.fmt.Result}
        >
          <MatchExpression expression="self">
            <For each={errors} hardline>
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
