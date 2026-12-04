import { code, List, Output, ref, refkey } from "@alloy-js/core";
import { d } from "@alloy-js/core/testing";
import { expect, it } from "vitest";

import * as stc from "../src/components/stc/index.js";
import {
  AwaitExpression,
  ClosureExpression,
  CrateDirectory,
  createRustNamePolicy,
  Field,
  FieldInit,
  FunctionCallExpression,
  FunctionDeclaration,
  ImplBlock,
  LetBinding,
  MacroCall,
  MethodChainCall,
  MethodChainExpression,
  SourceFile,
  StructDeclaration,
  StructExpression,
  TryExpression,
  Value,
} from "../src/index.js";
import { createRustTestWrapper } from "../testing/index.js";

it("renders ClosureExpression with move, async, symbol-backed parameters, and inline or block bodies", () => {
  const { Wrapper } = createRustTestWrapper({
    namePolicy: createRustNamePolicy(),
  });
  const xRef = refkey();
  const yRef = refkey();
  const itemRef = refkey();
  const doubledRef = refkey();

  expect(
    <Wrapper>
      <FunctionDeclaration name="closures">
        <List>
          <LetBinding name="add">
            <ClosureExpression
              parameters={[
                { name: "x", refkey: xRef },
                { name: "y", type: "i32", refkey: yRef },
              ]}
            >
              {code`${xRef} + ${yRef}`}
            </ClosureExpression>
          </LetBinding>
          <LetBinding name="typed">
            <ClosureExpression
              move
              parameters={[{ name: "item", type: "i32", refkey: itemRef }]}
              returnType="i32"
            >
              {code`${itemRef} * 2`}
            </ClosureExpression>
          </LetBinding>
          <LetBinding name="multi">
            <ClosureExpression async move parameters={["input"]}>
              <List>
                <LetBinding name="doubled" refkey={doubledRef}>
                  input * 2
                </LetBinding>
                <AwaitExpression>{code`send(${doubledRef})`}</AwaitExpression>
              </List>
            </ClosureExpression>
          </LetBinding>
          <LetBinding name="empty">
            <ClosureExpression />
          </LetBinding>
        </List>
      </FunctionDeclaration>
    </Wrapper>,
  ).toRenderTo(d`
    fn closures() {
        let add = |x, y: i32| x + y;
        let typed = move |item: i32| -> i32 {
            item * 2
        };
        let multi = async move |input| {
            let doubled = input * 2;
            send(doubled).await
        };
        let empty = || {};
    }
  `);
});

it("renders StructExpression with cross-module type refkey, FieldInit shorthand, spread, and empty literals", () => {
  const userRef = refkey();

  expect(
    <Output namePolicy={createRustNamePolicy()}>
      <CrateDirectory name="demo">
        <SourceFile path="models.rs" pub>
          <StructDeclaration name="user" pub refkey={userRef}>
            <List>
              <Field name="name" type="String" pub />
              <Field name="age" type="u32" pub />
            </List>
          </StructDeclaration>
        </SourceFile>
        <SourceFile path="lib.rs">
          <FunctionDeclaration name="build">
            <List>
              <LetBinding name="a">
                <StructExpression type={userRef} spread="default_user">
                  <FieldInit name="name">"Alice".into()</FieldInit>
                  <FieldInit name="age" />
                </StructExpression>
              </LetBinding>
              <LetBinding name="b">
                <StructExpression type={userRef} spread="Default::default()" />
              </LetBinding>
              <LetBinding name="c">
                <StructExpression type="Empty" />
              </LetBinding>
            </List>
          </FunctionDeclaration>
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "models.rs": expect.any(String),
    "lib.rs": d`
      pub mod models;

      use crate::models::User;

      fn build() {
          let a = User {
              name: "Alice".into(),
              age,
              ..default_user
          };
          let b = User {
              ..Default::default()
          };
          let c = Empty {};
      }
    `,
  });
});

it("renders FunctionCallExpression single-line and wraps turbofish and multi-arg calls under narrow printWidth", () => {
  expect(
    <Output>
      <SourceFile path="wide.rs" printWidth={100}>
        <FunctionCallExpression target="noop" />
        <hbr />
        <FunctionCallExpression
          target="transform"
          typeArgs={["Alpha", "Beta"]}
          args={["first_arg", "second_arg"]}
        />
      </SourceFile>
      <SourceFile path="narrow.rs" printWidth={30}>
        <FunctionCallExpression
          target="transform"
          typeArgs={["Alpha", "Beta"]}
          args={["first_argument", "second_argument"]}
        />
        <hbr />
        <FunctionCallExpression
          target="convert"
          typeArgs={["VeryLongInputType", "VeryLongOutputType"]}
          args={["x"]}
        />
      </SourceFile>
    </Output>,
  ).toRenderTo({
    "wide.rs": d`
      noop()
      transform::<Alpha, Beta>(first_arg, second_arg)
    `,
    "narrow.rs": d`
      transform::<Alpha, Beta>(
          first_argument,
          second_argument,
      )
      convert::<
          VeryLongInputType,
          VeryLongOutputType,
      >(x)
    `,
  });
});

it("renders MethodChainExpression with await, try, turbofish, method refkey, and narrow printWidth wrapping", () => {
  const clientRef = refkey();
  const sendRef = refkey();

  expect(
    <Output namePolicy={createRustNamePolicy()}>
      <SourceFile path="wide.rs" printWidth={120}>
        <StructDeclaration name="client" refkey={clientRef} unit />
        <hbr />
        <ImplBlock type={clientRef}>
          <FunctionDeclaration name="send" async refkey={sendRef} />
        </ImplBlock>
        <hbr />
        <FunctionDeclaration name="run" async>
          <MethodChainExpression receiver="client">
            <MethodChainExpression.Call name="get" args={['"/users"']} />
            <MethodChainCall refkey={sendRef} await try />
            <MethodChainExpression.Call
              name="json"
              typeArgs={["Vec<User>"]}
              await
              try
            />
          </MethodChainExpression>
        </FunctionDeclaration>
      </SourceFile>
      <SourceFile path="narrow.rs" printWidth={35}>
        <FunctionDeclaration name="run" async>
          <MethodChainExpression receiver="client">
            <MethodChainExpression.Call name="get" args={['"/users"']} />
            <MethodChainExpression.Call
              name="header"
              args={['"Accept"', '"application/json"']}
            />
            <MethodChainExpression.Call name="send" await try />
            <MethodChainExpression.Call
              name="json"
              typeArgs={["Vec<User>"]}
              await
              try
            />
          </MethodChainExpression>
        </FunctionDeclaration>
      </SourceFile>
    </Output>,
  ).toRenderTo({
    "wide.rs": d`
      struct Client;
      impl Client {
          async fn send(&self) {}
      }
      async fn run() {
          client.get("/users").send().await?.json::<Vec<User>>().await?
      }
    `,
    "narrow.rs": d`
      async fn run() {
          client
              .get("/users")
              .header(
                  "Accept",
                  "application/json",
              )
              .send().await?
              .json::<Vec<User>>().await?
      }
    `,
  });
});

it("renders MacroCall, AwaitExpression, TryExpression, Value, and stc wrappers", () => {
  const dynamic = ref("computed_expr");

  expect(
    <Output>
      <SourceFile path="wide.rs" printWidth={100}>
        <List>
          <MacroCall name="println" args={['"Hello, {}!"', "name"]} />
          <MacroCall name="vec" bracket="bracket" args={["1", "2", "3"]} />
          <MacroCall name="json" bracket="brace">
            {'"ok": true'}
          </MacroCall>
          <AwaitExpression>fetch()</AwaitExpression>
          <AwaitExpression try>fetch()</AwaitExpression>
          <TryExpression>parse_value()</TryExpression>
          <Value value={null} />
          <Value value={undefined} />
          <Value value={42} />
          <Value value={true} />
          <Value value={'hi "rust"\n'} />
          <Value value={[]} />
          <Value value={[1, "two", [false, null]]} />
          <Value value={() => dynamic.value} />
          {stc.FunctionCallExpression({
            target: "compute",
            typeArgs: ["u32"],
            args: ["1", "2"],
          })}
        </List>
      </SourceFile>
      <SourceFile path="narrow.rs" printWidth={24}>
        <MacroCall name="println" args={['"Hello, {}!"', "very_long_name"]} />
        <hbr />
        <Value value={["alpha", "beta", "gamma"]} />
      </SourceFile>
    </Output>,
  ).toRenderTo({
    "wide.rs": d`
      println!("Hello, {}!", name)
      vec![1, 2, 3]
      json!{"ok": true}
      fetch().await
      fetch().await?
      parse_value()?
      None
      None
      42
      true
      "hi \\"rust\\"\\n"
      vec![]
      vec![1, "two", vec![false, None]]
      computed_expr
      compute::<u32>(1, 2)
    `,
    "narrow.rs": d`
      println!(
          "Hello, {}!",
          very_long_name,
      )
      vec![
          "alpha",
          "beta",
          "gamma",
      ]
    `,
  });
});
