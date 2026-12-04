import { code, type Children } from "@alloy-js/core";
import {
  CrateDirectory,
  DocComment,
  FunctionCallExpression,
  FunctionDeclaration,
  InnerDocComment,
  SourceFile,
  Value,
} from "@alloy-js/rust";

import {
  createServiceContext,
  ServiceContext,
  useService,
} from "../context/service-context.js";
import type { ServiceSpec } from "../schema.js";
import { ClientModule } from "./client-module.jsx";
import { ErrorModule } from "./error-module.jsx";
import { ModelsModule } from "./models-module.jsx";

export interface ServiceCrateProps {
  spec: ServiceSpec;
}

function CrateRootFile(): Children {
  const { spec, refs } = useService();

  return (
    <SourceFile
      path="lib.rs"
      header={
        <InnerDocComment>
          {spec.doc ?? `Generated Rust client crate for ${spec.name}.`}
        </InnerDocComment>
      }
    >
      <DocComment>
        {`Creates a default ${spec.name} client backed by an in-memory transport.`}
      </DocComment>
      <hbr />
      <FunctionDeclaration
        name="create_in_memory_client"
        pub
        returnType={code`${refs.clientStruct}<${refs.inMemoryTransportStruct}>`}
      >
        <FunctionCallExpression
          target={code`${refs.clientStruct}::new`}
          args={[
            <FunctionCallExpression
              target={code`${refs.inMemoryTransportStruct}::new`}
              args={[<Value value={200} />]}
            />,
          ]}
        />
      </FunctionDeclaration>
    </SourceFile>
  );
}

export function ServiceCrate(props: ServiceCrateProps): Children {
  const context = createServiceContext(props.spec);

  return (
    <ServiceContext.Provider value={context}>
      <CrateDirectory
        name={props.spec.crateName}
        version={props.spec.version}
        srcDir="src"
        edition="2021"
        includeCargoToml
      >
        <CrateRootFile />
        <ErrorModule />
        <ModelsModule />
        <ClientModule />
      </CrateDirectory>
    </ServiceContext.Provider>
  );
}
