import { code, namekey, Show, type Children } from "@alloy-js/core";
import {
  CrateDirectory,
  FunctionCallExpression,
  FunctionDeclaration,
  InlineModule,
  LetStatement,
  MacroCall,
  SourceFile,
  UseStatement,
  ValueExpression,
} from "@alloy-js/rust";
import { std } from "@alloy-js/rust/builtins";

import {
  createServiceContext,
  ServiceContext,
  useService,
} from "../context/service-context.js";
import type { ServiceSpec } from "../schema.js";
import { ClientModule } from "./client-module.jsx";
import { ErrorModule } from "./error-module.jsx";
import { ErrorValueExpression } from "./error-value.jsx";
import { ModelsModule } from "./models-module.jsx";

export interface ServiceCrateProps {
  spec: ServiceSpec;
}

function CrateRootFile(): Children {
  const { spec, errors, hasStringPathParams, refs } = useService();
  const clientVar = namekey("client");
  const urlVar = namekey("url");
  const errVar = namekey("err");
  const firstError = errors[0];

  return (
    <SourceFile
      path="lib.rs"
      doc={spec.doc ?? `Generated Rust client crate for ${spec.name}.`}
    >
      <UseStatement pub refkey={refs.inMemoryTransportStruct} />
      <hbr />
      <UseStatement pub refkey={refs.transportTrait} />
      <hbr />
      <UseStatement pub refkey={refs.clientStruct} />
      <hbr />
      <UseStatement pub refkey={refs.resultAlias} />
      <hbr />
      <UseStatement pub refkey={refs.errorType} />
      <hbr />
      <hbr />
      <FunctionDeclaration
        name="create_in_memory_client"
        refkey={refs.createInMemoryClientFn}
        pub
        doc={`Creates a default ${spec.name} client backed by an in-memory transport.`}
        returnType={code`${refs.clientStruct}<${refs.inMemoryTransportStruct}>`}
      >
        <FunctionCallExpression
          target={code`${refs.clientStruct}::new`}
          args={[
            <FunctionCallExpression
              target={code`${refs.inMemoryTransportStruct}::new`}
              args={[<ValueExpression value={200} />]}
            />,
          ]}
        />
      </FunctionDeclaration>
      <hbr />
      <hbr />
      <InlineModule name="tests" attributes={[{ name: "cfg", args: "test" }]}>
        <FunctionDeclaration
          name="client_uses_default_base_url"
          attributes={["test"]}
        >
          <LetStatement name={clientVar}>
            <FunctionCallExpression target={refs.createInMemoryClientFn} />
          </LetStatement>
          <hbr />
          <MacroCall
            name={std.macros.assert_eq}
            args={[code`${clientVar}.base_url()`, refs.defaultBaseUrlConst]}
          />
          ;
        </FunctionDeclaration>
        <hbr />
        <hbr />
        <FunctionDeclaration
          name="helpers_format_url_and_validate_input"
          attributes={["test"]}
        >
          <LetStatement name={urlVar}>
            <FunctionCallExpression
              target={refs.buildUrlFn}
              args={[
                <ValueExpression value="https://example.test/" />,
                <ValueExpression value="/items" />,
                code`&[(${<ValueExpression value="filter" />}.to_string(), ${<ValueExpression value="available&limit=1" />}.to_string())]`,
              ]}
            />
          </LetStatement>
          <hbr />
          <MacroCall
            name={std.macros.assert_eq}
            args={[
              urlVar,
              <ValueExpression value="https://example.test/items?filter=available%26limit%3D1" />,
            ]}
          />
          ;
          <hbr />
          <MacroCall
            name={std.macros.assert_eq}
            args={[
              <FunctionCallExpression
                target={refs.encodeUriComponentFn}
                args={[<ValueExpression value="A/B" />]}
              />,
              <ValueExpression value="A%2FB" />,
            ]}
          />
          ;
          <Show when={hasStringPathParams}>
            <hbr />
            <MacroCall
              name={std.macros.assert}
              args={[
                code`${<FunctionCallExpression target={refs.validateNonEmptyFn} args={[<ValueExpression value="id" />, <ValueExpression value="   " />]} />}.is_err()`,
              ]}
            />
            ;
          </Show>
        </FunctionDeclaration>
        <Show when={firstError !== undefined}>
          <hbr />
          <hbr />
          <FunctionDeclaration
            name="error_formats_display"
            attributes={["test"]}
          >
            <LetStatement name={errVar}>
              <ErrorValueExpression
                variant={firstError!}
                message={code`${<ValueExpression value="details" />}.to_string()`}
                resource={code`${<ValueExpression value="item" />}.to_string()`}
                id={code`${<ValueExpression value="42" />}.to_string()`}
              />
            </LetStatement>
            <hbr />
            <MacroCall
              name={std.macros.assert}
              args={[
                code`${errVar}.to_string().contains(${<ValueExpression value={firstError!.message} />})`,
              ]}
            />
            ;
          </FunctionDeclaration>
        </Show>
      </InlineModule>
    </SourceFile>
  );
}

export function ServiceCrate(props: ServiceCrateProps): Children {
  const context = createServiceContext(props.spec);

  return (
    <ServiceContext.Provider value={context}>
      <CrateDirectory name={props.spec.crateName} version={props.spec.version}>
        <CrateRootFile />
        <ErrorModule />
        <ModelsModule />
        <ClientModule />
      </CrateDirectory>
    </ServiceContext.Provider>
  );
}
