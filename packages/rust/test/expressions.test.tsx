import {
  code,
  List,
  namekey,
  Output,
  printTree,
  ref,
  refkey,
  render,
  renderTree,
  Show,
} from "@alloy-js/core";
import { d } from "@alloy-js/core/testing";
import { expect, it } from "vitest";

import * as stc from "../src/components/stc/index.js";
import {
  AccessExpression,
  ArrayExpression,
  BlockExpression,
  BlockScope,
  ClosureExpression,
  CrateDirectory,
  createFieldSymbol,
  createFunctionSymbol,
  createMethodSymbol,
  createRustNamePolicy,
  createVariableSymbol,
  Declaration,
  Field,
  FieldInit,
  FunctionCallExpression,
  FunctionDeclaration,
  ImplBlock,
  LetStatement,
  MacroCall,
  MemberDeclaration,
  rustNameConflictResolver,
  SourceFile,
  StructDeclaration,
  StructExpression,
  TraitDeclaration,
  ValueExpression,
  type RustOutputSymbol,
} from "../src/index.js";
import { createRustTestWrapper } from "../testing/index.js";

it("renders ClosureExpression with move, async, patterns, multiline code, BlockScope, and empty non-block closures", () => {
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
          <LetStatement name="add">
            <ClosureExpression
              parameters={[
                { name: "x", refkey: xRef },
                { name: "y", type: "i32", refkey: yRef },
              ]}
            >
              {code`${xRef} + ${yRef}`}
            </ClosureExpression>
          </LetStatement>
          <LetStatement name="pair_sum">
            <ClosureExpression parameters={[{ pattern: "(mut a, mut b)" }]}>
              a + b
            </ClosureExpression>
          </LetStatement>
          <LetStatement name="typed_unsafe">
            <ClosureExpression returnType="i32">
              <BlockExpression unsafe>*ptr</BlockExpression>
            </ClosureExpression>
          </LetStatement>
          <LetStatement name="untyped_unsafe">
            <ClosureExpression>
              <BlockExpression unsafe>*ptr</BlockExpression>
            </ClosureExpression>
          </LetStatement>
          <LetStatement name="typed_plain">
            <ClosureExpression returnType="i32">
              <BlockExpression>42</BlockExpression>
            </ClosureExpression>
          </LetStatement>
          <LetStatement name="typed">
            <ClosureExpression
              move
              parameters={[{ name: "item", type: "i32", refkey: itemRef }]}
              returnType="i32"
            >
              {code`${itemRef} * 2`}
            </ClosureExpression>
          </LetStatement>
          <LetStatement name="multi">
            <ClosureExpression async move parameters={["input"]}>
              <List>
                <LetStatement name="doubled" refkey={doubledRef}>
                  input * 2
                </LetStatement>
                {code`send(${doubledRef}).await`}
              </List>
            </ClosureExpression>
          </LetStatement>
          <LetStatement name="multiline_code">
            <ClosureExpression parameters={["x"]}>
              {code`
                let y = x + 1;
                y * 2
              `}
            </ClosureExpression>
          </LetStatement>
          <LetStatement name="explicit_block">
            <ClosureExpression parameters={["x"]}>
              <BlockScope>x + 1</BlockScope>
            </ClosureExpression>
          </LetStatement>
          <LetStatement name="empty">
            <ClosureExpression />
          </LetStatement>
          <LetStatement name="bool_empty">
            <ClosureExpression>{true}</ClosureExpression>
          </LetStatement>
          <LetStatement name="bare_empty">
            <ClosureExpression block={false} />
          </LetStatement>
        </List>
      </FunctionDeclaration>
    </Wrapper>,
  ).toRenderTo(d`
    fn closures() {
        let add = |x, y: i32| x + y;
        let pair_sum = |(mut a, mut b)| a + b;
        let typed_unsafe = || -> i32 {
            unsafe {
                *ptr
            }
        };
        let untyped_unsafe = || unsafe {
            *ptr
        };
        let typed_plain = || -> i32 {
            42
        };
        let typed = move |item: i32| -> i32 {
            item * 2
        };
        let multi = async move |input| {
            let doubled = input * 2;
            send(doubled).await
        };
        let multiline_code = |x| {
            let y = x + 1;
            y * 2
        };
        let explicit_block = |x| {
            x + 1
        };
        let empty = || {};
        let bool_empty = || {};
        let bare_empty = ||;
    }
  `);

  expect(() =>
    render(
      <Wrapper>
        <ClosureExpression
          parameters={[{ pattern: "(a, b)", mutable: true } as any]}
        >
          a + b
        </ClosureExpression>
      </Wrapper>,
    ),
  ).toThrow(/pattern parameters cannot specify `mutable`/);
});

it("renders StructExpression with cross-module type refkey, FieldInit refkey/namekey/visibility/shorthand, singleton+spread, and empty literals", () => {
  const userRef = refkey();
  const displayNameRef = refkey();
  const ageRef = refkey();
  const secondItemNamekey = namekey("item");
  const unregisteredNamekey = namekey("extraCount");

  expect(
    <Output
      namePolicy={createRustNamePolicy()}
      nameConflictResolver={rustNameConflictResolver}
    >
      <CrateDirectory name="demo">
        <SourceFile path="models.rs" pub>
          <StructDeclaration name="user" pub refkey={userRef}>
            <List comma hardline enderPunctuation>
              <Field
                name="displayName"
                type="String"
                pub
                refkey={displayNameRef}
              />
              <Field name="age" type="u32" pub refkey={ageRef} />
              <Field name="type" type="u8" pub />
              <Field name="item" type="i32" pub />
              <Field name={secondItemNamekey} type="i32" pub />
            </List>
          </StructDeclaration>
        </SourceFile>
        <SourceFile path="lib.rs">
          <FunctionDeclaration name="build">
            <List>
              <LetStatement name="a">
                <StructExpression type={userRef} spread="default_user">
                  <List comma hardline enderPunctuation>
                    <FieldInit refkey={displayNameRef}>
                      "Alice".into()
                    </FieldInit>
                    <FieldInit refkey={ageRef} />
                    <FieldInit name="type">1</FieldInit>
                    <FieldInit name={secondItemNamekey}>2</FieldInit>
                    <FieldInit name={unregisteredNamekey}>3</FieldInit>
                  </List>
                </StructExpression>
              </LetStatement>
              <LetStatement name="single">
                <StructExpression type={userRef} spread="base">
                  <FieldInit refkey={ageRef}>1</FieldInit>
                </StructExpression>
              </LetStatement>
              <LetStatement name="b">
                <StructExpression type={userRef} spread="Default::default()" />
              </LetStatement>
              <LetStatement name="c">
                <StructExpression type="Empty" />
              </LetStatement>
            </List>
          </FunctionDeclaration>
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "Cargo.toml": expect.any(String),
    "src/models.rs": expect.any(String),
    "src/lib.rs": d`
      pub mod models;

      use crate::models::User;

      fn build() {
          let a = User {
              display_name: "Alice".into(),
              age,
              r#type: 1,
              item_2: 2,
              extra_count: 3,
              ..default_user
          };
          let single = User {
              age: 1,
              ..base
          };
          let b = User {
              ..Default::default()
          };
          let c = Empty {};
      }
    `,
  });

  // Cross-module private field initialization via refkey throws.
  const privateFieldRef = refkey();
  expect(() =>
    render(
      <Output namePolicy={createRustNamePolicy()}>
        <CrateDirectory name="demo" includeCargoToml={false} srcDir={null}>
          <SourceFile path="models.rs" pub>
            <StructDeclaration name="user" pub refkey={userRef}>
              <Field name="secret" type="String" refkey={privateFieldRef} />
            </StructDeclaration>
          </SourceFile>
          <SourceFile path="lib.rs">
            <FunctionDeclaration name="bad_init">
              <StructExpression type={userRef}>
                <FieldInit refkey={privateFieldRef}>"x".into()</FieldInit>
              </StructExpression>
            </FunctionDeclaration>
          </SourceFile>
        </CrateDirectory>
      </Output>,
    ),
  ).toThrow(
    /Cannot access private or restricted member 'secret' of 'User' from module/,
  );
});

it("renders FunctionCallExpression single-line, wraps multi-arg/turbofish calls, and avoids double-indenting single-arg closures", () => {
  expect(
    <Output>
      <SourceFile path="wide.rs" printWidth={100}>
        <List>
          <FunctionCallExpression target="noop" />
          <FunctionCallExpression
            target="transform"
            typeArgs={["Alpha", "Beta"]}
            args={["first_arg", "second_arg"]}
          />
          <FunctionCallExpression
            target="apply"
            args={[
              <ClosureExpression parameters={["x"]}>
                <List>
                  <LetStatement name="y">x + 1</LetStatement>y
                </List>
              </ClosureExpression>,
            ]}
          />
        </List>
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
      apply(|x| {
          let y = x + 1;
          y
      })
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

it("renders AccessExpression for fields, tuple/slice indexing, nested flattening, trait-method imports, and rustfmt .await? breaks", () => {
  const describableMethodRef = refkey();
  const userRef = refkey();
  const sendRef = refkey();

  expect(
    <Output namePolicy={createRustNamePolicy()}>
      <CrateDirectory name="demo" includeCargoToml={false} srcDir={null}>
        <SourceFile path="traits.rs" pub>
          <TraitDeclaration name="describable" pub>
            <FunctionDeclaration
              name="describe"
              receiver="&self"
              returnType="String"
              refkey={describableMethodRef}
            />
          </TraitDeclaration>
        </SourceFile>
        <SourceFile path="lib.rs" printWidth={120}>
          <StructDeclaration name="client" refkey={userRef} kind="unit" />
          <hbr />
          <ImplBlock type={userRef}>
            <FunctionDeclaration
              name="send"
              receiver="&self"
              async
              refkey={sendRef}
            />
          </ImplBlock>
          <hbr />
          <FunctionDeclaration name="run" async>
            <List>
              <AccessExpression>
                <AccessExpression.Part id="user" />
                <AccessExpression.Part id="items" />
                <AccessExpression.Part index="0" />
                <AccessExpression.Part id={1} />
                <AccessExpression.Part refkey={describableMethodRef} args />
              </AccessExpression>
              <AccessExpression>
                <AccessExpression>
                  <AccessExpression.Part id="client" />
                  <AccessExpression.Part id="get" args={['"/users"']} />
                </AccessExpression>
                <AccessExpression.Part refkey={sendRef} args await try />
                <AccessExpression.Part
                  id="json"
                  typeArgs={["Vec<User>"]}
                  args
                  await
                  try
                />
              </AccessExpression>
            </List>
          </FunctionDeclaration>
        </SourceFile>
        <SourceFile path="narrow.rs" printWidth={35}>
          <FunctionDeclaration name="run" async>
            <List>
              <AccessExpression>
                <AccessExpression.Part id="client" />
                <AccessExpression.Part id="get" args={['"/users"']} />
                <AccessExpression.Part
                  id="header"
                  args={['"Accept"', '"application/json"']}
                />
                <AccessExpression.Part id="send" args await try />
                <AccessExpression.Part
                  id="json"
                  typeArgs={["Vec<User>"]}
                  args
                  await
                  try
                />
              </AccessExpression>
              <AccessExpression>
                <AccessExpression.Part id="items" />
                <AccessExpression.Part id="iter" />
                <AccessExpression.Part args />
                <AccessExpression.Part id="map" />
                <AccessExpression.Part
                  args={[
                    <ClosureExpression parameters={["x"]}>
                      <List>
                        <LetStatement name="y">x + 1</LetStatement>y
                      </List>
                    </ClosureExpression>,
                  ]}
                />
                <AccessExpression.Part id="collect" typeArgs={["Vec<_>"]} />
                <AccessExpression.Part args />
              </AccessExpression>
            </List>
          </FunctionDeclaration>
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "traits.rs": expect.any(String),
    "lib.rs": d`
      mod narrow;
      pub mod traits;

      use crate::traits::Describable;

      struct Client;
      impl Client {
          async fn send(&self) {}
      }
      async fn run() {
          user.items[0].1.describe()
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
              .send()
              .await?
              .json::<Vec<User>>()
              .await?
          items
              .iter()
              .map(|x| {
                  let y = x + 1;
                  y
              })
              .collect::<Vec<_>>()
      }
    `,
  });
});

it("renders ValueExpression with Rust string escapes, floats, special numbers, arrays, and rejects unsupported objects", () => {
  const dynamic = ref("computed_expr");

  expect(
    <Output>
      <SourceFile path="wide.rs" printWidth={100}>
        <List>
          <ValueExpression value={null} />
          <ValueExpression value={undefined} />
          <ValueExpression value={42} />
          <ValueExpression value={0} asFloat />
          <ValueExpression value={1} asFloat />
          <ValueExpression value={-0} asFloat />
          <ValueExpression value={1.5} asFloat />
          <ValueExpression value={Number.NaN} />
          <ValueExpression value={Infinity} />
          <ValueExpression value={-Infinity} />
          <ValueExpression value={true} />
          <ValueExpression value={'a\\b"c\n\r\t\0\b\f\x1b'} />
          <ValueExpression value={[]} />
          <ValueExpression value={[0, 1]} asFloat />
          <ValueExpression value={[1, "two", [false, null]]} />
          <ValueExpression value={() => dynamic.value} />
        </List>
      </SourceFile>
      <SourceFile path="narrow.rs" printWidth={24}>
        <ValueExpression value={["alpha", "beta", "gamma"]} />
      </SourceFile>
    </Output>,
  ).toRenderTo({
    "wide.rs": d`
      None
      None
      42
      0.0
      1.0
      -0.0
      1.5
      f64::NAN
      f64::INFINITY
      f64::NEG_INFINITY
      true
      ${String.raw`"a\\b\"c\n\r\t\0\u{8}\u{c}\u{1b}"`}
      vec![]
      vec![0.0, 1.0]
      vec![1, "two", vec![false, None]]
      computed_expr
    `,
    "narrow.rs": d`
      vec![
          "alpha",
          "beta",
          "gamma",
      ]
    `,
  });

  expect(() =>
    render(
      <Output>
        <SourceFile path="bad.rs">
          <ValueExpression value={{ a: 1 }} />
        </SourceFile>
      </Output>,
    ),
  ).toThrow(/Unsupported Rust ValueExpression/);
});

it("renders MacroCall delimiters (with brace spacing), stc wrappers, and reactive updates via renderTree()", () => {
  const delimiter = ref<"paren" | "bracket" | "brace">("paren");
  const params = ref<readonly string[]>(["a"]);
  const callArgs = ref<readonly string[]>(["1"]);

  const tree = renderTree(
    <Output>
      <SourceFile path="wide.rs" printWidth={100}>
        <List>
          <MacroCall
            name="demo"
            delimiter={delimiter.value}
            args={["1", "2"]}
          />
          <MacroCall name="json" delimiter="brace">
            {'"ok": true'}
          </MacroCall>
          <ClosureExpression parameters={params.value}>a</ClosureExpression>
          <FunctionCallExpression target="run" args={callArgs.value} />
          {stc.FunctionCallExpression({
            target: "compute",
            typeArgs: ["u32"],
            args: ["1", "2"],
          })}
        </List>
      </SourceFile>
    </Output>,
  );

  expect(printTree(tree, { tabWidth: 4 })).toBe(d`
    demo!(1, 2)
    json! {"ok": true}
    |a| a
    run(1)
    compute::<u32>(1, 2)
  `);

  delimiter.value = "brace";
  params.value = ["a", "b"];
  callArgs.value = ["1", "2"];

  expect(printTree(tree, { tabWidth: 4 })).toBe(d`
    demo! {1, 2}
    json! {"ok": true}
    |a, b| a
    run(1, 2)
    compute::<u32>(1, 2)
  `);

  expect(
    <Output>
      <SourceFile path="narrow.rs" printWidth={24}>
        <List>
          <MacroCall name="pair" args={["first_argument", "second_argument"]} />
          <MacroCall
            name="println"
            args={['"Hello, {}!"', "very_long_name"]}
            trailingComma
          />
        </List>
      </SourceFile>
    </Output>,
  ).toRenderTo(d`
    pair!(
        first_argument,
        second_argument
    )
    println!(
        "Hello, {}!",
        very_long_name,
    )
  `);
});

it("resolves local conflict aliases for AccessExpression first-part symbols and refkeys, and supports stc.AccessExpression.Part", () => {
  const remoteLoadRef = refkey();
  let capturedRemoteLoad: RustOutputSymbol | undefined;

  function CaptureRemoteLoad() {
    capturedRemoteLoad = createFunctionSymbol("load", {
      pub: true,
      refkeys: remoteLoadRef,
    });
    return (
      <Declaration symbol={capturedRemoteLoad}>fn load() {"{}"}</Declaration>
    );
  }

  expect(
    <Output
      namePolicy={createRustNamePolicy()}
      nameConflictResolver={rustNameConflictResolver}
    >
      <CrateDirectory name="demo" includeCargoToml={false} srcDir={null}>
        <SourceFile path="remote.rs" pub>
          <CaptureRemoteLoad />
        </SourceFile>
        <SourceFile path="lib.rs">
          <List>
            <FunctionDeclaration name="load" />
            <FunctionDeclaration name="run">
              <List>
                <AccessExpression>
                  <AccessExpression.Part symbol={capturedRemoteLoad} args />
                </AccessExpression>
                <AccessExpression>
                  <AccessExpression.Part refkey={remoteLoadRef} args />
                </AccessExpression>
                {stc
                  .AccessExpression()
                  .children(
                    stc.AccessExpression.Part({ id: "client" }),
                    stc.AccessExpression.Part({ id: "send", args: true }),
                  )}
              </List>
            </FunctionDeclaration>
          </List>
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "remote.rs": expect.any(String),
    "lib.rs": d`
      pub mod remote;

      use crate::remote::load as load_2;

      fn load() {}
      fn run() {
          load_2()
          load_2()
          client.send()
      }
    `,
  });
});

it("does not fall back to MacroCall children when args is explicitly empty (including reactively)", () => {
  const dynamicArgs = ref<readonly string[] | undefined>(["a", "b"]);

  const tree = renderTree(
    <Output>
      <SourceFile path="lib.rs">
        <List>
          <MacroCall name="explicit_empty" args={[]}>
            tokens
          </MacroCall>
          <MacroCall name="reactive_call" args={dynamicArgs.value}>
            fallback_tokens
          </MacroCall>
        </List>
      </SourceFile>
    </Output>,
  );

  expect(printTree(tree, { tabWidth: 4 })).toBe(d`
    explicit_empty!()
    reactive_call!(a, b)
  `);

  dynamicArgs.value = [];
  expect(printTree(tree, { tabWidth: 4 })).toBe(d`
    explicit_empty!()
    reactive_call!()
  `);

  dynamicArgs.value = undefined;
  expect(printTree(tree, { tabWidth: 4 })).toBe(d`
    explicit_empty!()
    reactive_call!(fallback_tokens)
  `);
});

it("enforces Rust member visibility on non-first AccessExpression.Part refkey and symbol entries", () => {
  const userRef = refkey();
  const publicFieldRef = refkey();
  const privateFieldRef = refkey();

  // Cross-module public field access succeeds.
  expect(
    <Output namePolicy={createRustNamePolicy()}>
      <CrateDirectory name="demo" includeCargoToml={false} srcDir={null}>
        <SourceFile path="models.rs" pub>
          <StructDeclaration name="user" pub refkey={userRef}>
            <List comma hardline enderPunctuation>
              <Field name="name" type="String" pub refkey={publicFieldRef} />
              <Field name="secret" type="String" refkey={privateFieldRef} />
            </List>
          </StructDeclaration>
        </SourceFile>
        <SourceFile path="lib.rs">
          <FunctionDeclaration name="read_public">
            <AccessExpression>
              <AccessExpression.Part id="user" />
              <AccessExpression.Part refkey={publicFieldRef} />
            </AccessExpression>
          </FunctionDeclaration>
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "models.rs": expect.any(String),
    "lib.rs": d`
      pub mod models;

      fn read_public() {
          user.name
      }
    `,
  });

  // Cross-module private field access via refkey throws.
  expect(() =>
    render(
      <Output namePolicy={createRustNamePolicy()}>
        <CrateDirectory name="demo" includeCargoToml={false} srcDir={null}>
          <SourceFile path="models.rs" pub>
            <StructDeclaration name="user" pub refkey={userRef}>
              <Field name="secret" type="String" refkey={privateFieldRef} />
            </StructDeclaration>
          </SourceFile>
          <SourceFile path="lib.rs">
            <FunctionDeclaration name="read_private">
              <AccessExpression>
                <AccessExpression.Part id="user" />
                <AccessExpression.Part refkey={privateFieldRef} />
              </AccessExpression>
            </FunctionDeclaration>
          </SourceFile>
        </CrateDirectory>
      </Output>,
    ),
  ).toThrow(
    /Cannot access private or restricted member 'secret' of 'User' from module/,
  );

  // Cross-module private field access via direct symbol throws.
  let capturedSecretField: RustOutputSymbol | undefined;
  function CapturePrivateField() {
    capturedSecretField = createFieldSymbol("secret");
    return (
      <MemberDeclaration symbol={capturedSecretField}>
        secret: String
      </MemberDeclaration>
    );
  }

  expect(() =>
    render(
      <Output namePolicy={createRustNamePolicy()}>
        <CrateDirectory name="demo" includeCargoToml={false} srcDir={null}>
          <SourceFile path="models.rs" pub>
            <StructDeclaration name="user" pub>
              <CapturePrivateField />
            </StructDeclaration>
          </SourceFile>
          <SourceFile path="lib.rs">
            <FunctionDeclaration name="read_private_sym">
              <AccessExpression>
                <AccessExpression.Part id="user" />
                <AccessExpression.Part symbol={capturedSecretField} />
              </AccessExpression>
            </FunctionDeclaration>
          </SourceFile>
        </CrateDirectory>
      </Output>,
    ),
  ).toThrow(
    /Cannot access private or restricted member 'secret' of 'User' from module/,
  );
});

it("imports owning trait for AccessExpression trait-method calls even when shadowed by a generic parameter", () => {
  const describeRef = refkey();

  expect(
    <Output
      namePolicy={createRustNamePolicy()}
      nameConflictResolver={rustNameConflictResolver}
    >
      <CrateDirectory name="demo" includeCargoToml={false} srcDir={null}>
        <SourceFile path="traits.rs" pub>
          <TraitDeclaration name="describable" pub>
            <FunctionDeclaration
              name="describe"
              receiver="&self"
              returnType="String"
              refkey={describeRef}
            />
          </TraitDeclaration>
        </SourceFile>
        <SourceFile path="lib.rs">
          <FunctionDeclaration
            name="run"
            typeParameters={["Describable"]}
            parameters={[
              { name: "item", type: "&Foo" },
              { name: "_t", type: "Describable" },
            ]}
            returnType="String"
          >
            <AccessExpression>
              <AccessExpression.Part id="item" />
              <AccessExpression.Part refkey={describeRef} args />
            </AccessExpression>
          </FunctionDeclaration>
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "traits.rs": expect.any(String),
    "lib.rs": d`
      pub mod traits;

      use crate::traits::Describable;

      fn run<Describable>(item: &Foo, _t: Describable) -> String {
          item.describe()
      }
    `,
  });
});

it("preserves self. and Self:: qualification for fields/methods and rejects out-of-scope block-local direct symbols", () => {
  const serviceRef = refkey();
  const nameFieldRef = refkey();
  const helperRef = refkey();
  const buildRef = refkey();
  let capturedNameField: RustOutputSymbol | undefined;
  let capturedHelper: RustOutputSymbol | undefined;
  let capturedBuild: RustOutputSymbol | undefined;

  function CaptureField() {
    capturedNameField = createFieldSymbol("name", { refkeys: nameFieldRef });
    return (
      <MemberDeclaration symbol={capturedNameField}>
        name: String
      </MemberDeclaration>
    );
  }

  function CaptureMembers() {
    capturedHelper = createMethodSymbol("helper", {
      receiverType: "&self",
      refkeys: helperRef,
    });
    capturedBuild = createMethodSymbol("build", {
      refkeys: buildRef,
    });
    return (
      <List>
        <MemberDeclaration symbol={capturedHelper}>
          fn helper(&self) {"{}"}
        </MemberDeclaration>
        <MemberDeclaration symbol={capturedBuild}>
          fn build() {"{}"}
        </MemberDeclaration>
      </List>
    );
  }

  const { Wrapper } = createRustTestWrapper({
    namePolicy: createRustNamePolicy(),
  });

  expect(
    <Wrapper>
      <StructDeclaration name="service" refkey={serviceRef}>
        <List comma hardline enderPunctuation>
          <CaptureField />
        </List>
      </StructDeclaration>
      <hbr />
      <ImplBlock type={serviceRef}>
        <List>
          <CaptureMembers />
          <FunctionDeclaration name="run" receiver="&self">
            <List>
              <AccessExpression>
                <AccessExpression.Part symbol={capturedNameField} />
              </AccessExpression>
              <AccessExpression>
                <AccessExpression.Part refkey={nameFieldRef} />
              </AccessExpression>
              <AccessExpression>
                <AccessExpression.Part symbol={capturedHelper} args />
              </AccessExpression>
              <AccessExpression>
                <AccessExpression.Part refkey={helperRef} args />
              </AccessExpression>
              <AccessExpression>
                <AccessExpression.Part symbol={capturedBuild} args />
              </AccessExpression>
              <AccessExpression>
                <AccessExpression.Part refkey={buildRef} args />
              </AccessExpression>
            </List>
          </FunctionDeclaration>
        </List>
      </ImplBlock>
    </Wrapper>,
  ).toRenderTo(d`
    struct Service {
        name: String,
    }
    impl Service {
        fn helper(&self) {}
        fn build() {}
        fn run(&self) {
            self.name
            self.name
            self.helper()
            self.helper()
            Self::build()
            Self::build()
        }
    }
  `);

  let capturedLocal: RustOutputSymbol | undefined;
  function CaptureLocal() {
    capturedLocal = createVariableSymbol("secret");
    return <Declaration symbol={capturedLocal}>let secret = 1;</Declaration>;
  }

  expect(() =>
    render(
      <Wrapper>
        <FunctionDeclaration name="leak_symbol">
          <BlockExpression>
            <CaptureLocal />
          </BlockExpression>
          <hbr />
          <AccessExpression>
            <AccessExpression.Part symbol={capturedLocal} />
          </AccessExpression>
        </FunctionDeclaration>
      </Wrapper>,
    ),
  ).toThrow(
    /Cannot reference local symbol 'secret' outside its enclosing lexical scope/,
  );
});

it("enforces rustfmt 60-col fnCallWidth/arrayWidth caps on calls, macros, and ArrayExpression", () => {
  // 5 items whose interior `"a"*10, "b"*10, "c"*10, "d"*10, "e"*12` is exactly 60 chars
  // and `"e"*13` is 61 chars (excluding enclosing delimiters).
  const items60 = [
    "aaaaaaaaaa",
    "bbbbbbbbbb",
    "cccccccccc",
    "dddddddddd",
    "eeeeeeeeeeee",
  ];
  const items61 = [
    "aaaaaaaaaa",
    "bbbbbbbbbb",
    "cccccccccc",
    "dddddddddd",
    "eeeeeeeeeeeee",
  ];
  const single65 = `"${"x".repeat(63)}"`;

  expect(
    <Output>
      <SourceFile path="lib.rs" printWidth={100}>
        <FunctionDeclaration name="caps">
          <List>
            <FunctionCallExpression target="foo" args={items60} />
            <FunctionCallExpression target="foo" args={items61} />
            <FunctionCallExpression target="single" args={[single65]} />
            <MacroCall name="bar" args={items60} />
            <MacroCall name="bar" args={items61} />
            <MacroCall
              name="vec"
              delimiter="bracket"
              args={items60}
              trailingComma
            />
            <MacroCall
              name="vec"
              delimiter="bracket"
              args={items61}
              trailingComma
            />
            <MacroCall name="brace" delimiter="brace" args={items61} />
            <ArrayExpression />
            <ArrayExpression items={[]}>ignored</ArrayExpression>
            <ArrayExpression items={[single65]} />
            <ArrayExpression items={items60} />
            <ArrayExpression items={items61} />
            <ArrayExpression>0; 16</ArrayExpression>
            {stc.ArrayExpression({ items: ["1", "2", "3"] })}
          </List>
        </FunctionDeclaration>
      </SourceFile>
      <SourceFile
        path="custom.rs"
        printWidth={100}
        fnCallWidth={10}
        arrayWidth={10}
      >
        <List>
          <FunctionCallExpression target="foo" args={["alpha", "beta"]} />
          <ArrayExpression items={["alpha", "beta"]} />
        </List>
      </SourceFile>
      <SourceFile
        path="uncapped.rs"
        printWidth={100}
        fnCallWidth={Number.POSITIVE_INFINITY}
        arrayWidth={Number.POSITIVE_INFINITY}
      >
        <List>
          <FunctionCallExpression target="foo" args={items61} />
          <ArrayExpression items={items61} />
        </List>
      </SourceFile>
    </Output>,
  ).toRenderTo({
    "lib.rs": d`
      fn caps() {
          foo(aaaaaaaaaa, bbbbbbbbbb, cccccccccc, dddddddddd, eeeeeeeeeeee)
          foo(
              aaaaaaaaaa,
              bbbbbbbbbb,
              cccccccccc,
              dddddddddd,
              eeeeeeeeeeeee,
          )
          single("xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx")
          bar!(aaaaaaaaaa, bbbbbbbbbb, cccccccccc, dddddddddd, eeeeeeeeeeee)
          bar!(
              aaaaaaaaaa,
              bbbbbbbbbb,
              cccccccccc,
              dddddddddd,
              eeeeeeeeeeeee
          )
          vec![aaaaaaaaaa, bbbbbbbbbb, cccccccccc, dddddddddd, eeeeeeeeeeee]
          vec![
              aaaaaaaaaa,
              bbbbbbbbbb,
              cccccccccc,
              dddddddddd,
              eeeeeeeeeeeee,
          ]
          brace! {aaaaaaaaaa, bbbbbbbbbb, cccccccccc, dddddddddd, eeeeeeeeeeeee}
          []
          []
          ["xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"]
          [aaaaaaaaaa, bbbbbbbbbb, cccccccccc, dddddddddd, eeeeeeeeeeee]
          [
              aaaaaaaaaa,
              bbbbbbbbbb,
              cccccccccc,
              dddddddddd,
              eeeeeeeeeeeee,
          ]
          [0; 16]
          [1, 2, 3]
      }
    `,
    "custom.rs": d`
      foo(
          alpha,
          beta,
      )
      [
          alpha,
          beta,
      ]
    `,
    "uncapped.rs": d`
      foo(aaaaaaaaaa, bbbbbbbbbb, cccccccccc, dddddddddd, eeeeeeeeeeeee)
      [aaaaaaaaaa, bbbbbbbbbb, cccccccccc, dddddddddd, eeeeeeeeeeeee]
    `,
  });
});

it("breaks standalone 1-arg calls at printWidth, nested paren MacroCalls at fnCallWidth, and hugs block-like single items without remounting", () => {
  // S::Error::custom("...") interior length: 16 + 1 + (n+2) + 1 = n + 20
  const str40 = `"${"x".repeat(40)}"`; // interior = 60
  const str41 = `"${"x".repeat(41)}"`; // interior = 61
  // anyhow!("...") interior length: 7 + 1 + (n+2) + 1 = n + 11
  const anyhow49 = `"${"x".repeat(49)}"`; // interior = 60
  const anyhow50 = `"${"x".repeat(50)}"`; // interior = 61

  function WrappedDenyStruct() {
    return (
      <StructExpression type="DenyVerdict" spread="DenyVerdict::default()">
        <FieldInit name="reason">Some(reason.into())</FieldInit>
      </StructExpression>
    );
  }

  expect(
    <Output>
      <SourceFile path="lib.rs" printWidth={100}>
        <FunctionDeclaration name="nested_calls">
          <List>
            <FunctionCallExpression
              target="very_long_function_name_that_pushes_this_call_past_one_hundred_columns"
              args={[`"${"x".repeat(40)}"`]}
            />
            <FunctionCallExpression
              target="very_long_function_name_that_pushes_this_call_past_one_hundred_columns"
              args={[<WrappedDenyStruct />]}
            />
            <FunctionCallExpression
              target="Err"
              args={[
                <FunctionCallExpression
                  target="S::Error::custom"
                  args={[str40]}
                />,
              ]}
            />
            <FunctionCallExpression
              target="Err"
              args={[
                <FunctionCallExpression
                  target="S::Error::custom"
                  args={[str41]}
                />,
              ]}
            />
            <>
              return{" "}
              <FunctionCallExpression
                target="Err"
                args={[
                  <FunctionCallExpression
                    target="S::Error::custom"
                    args={['"property name does not match required pattern"']}
                  />,
                ]}
              />
              ;
            </>
            <FunctionCallExpression
              target="NonTransformVerdict::Deny"
              args={[
                <FunctionCallExpression
                  target="Box::new"
                  args={[<WrappedDenyStruct />]}
                />,
              ]}
            />
            <FunctionCallExpression
              target="a"
              args={[
                <FunctionCallExpression
                  target="b"
                  args={[
                    <FunctionCallExpression
                      target="c"
                      args={[`"${"x".repeat(57)}"`]}
                    />,
                  ]}
                />,
              ]}
            />
            <FunctionCallExpression
              target="Err"
              args={[
                <FunctionCallExpression
                  target="VeryLongNamespace::inner_call"
                  args={[
                    "aaaaaaaaaaaaaaaaaaaaaaaaaaa",
                    "bbbbbbbbbbbbbbbbbbbbbbbb",
                  ]}
                />,
              ]}
            />
            <FunctionCallExpression
              target="outer"
              args={[
                <FunctionCallExpression
                  target="inner"
                  args={[
                    <ClosureExpression parameters={["x"]}>
                      <List>
                        <LetStatement name="y">x + 1</LetStatement>y
                      </List>
                    </ClosureExpression>,
                  ]}
                />,
              ]}
            />
            <FunctionCallExpression
              target="Some"
              args={[
                <FunctionCallExpression
                  target="Wrapper::new"
                  args={[
                    <StructExpression type="MyStruct">
                      <List comma hardline enderPunctuation>
                        <FieldInit name="very_long_field_one">1</FieldInit>
                        <FieldInit name="very_long_field_two">2</FieldInit>
                      </List>
                    </StructExpression>,
                  ]}
                />,
              ]}
            />
            <FunctionCallExpression
              target="Err"
              args={[<MacroCall name="anyhow" args={[anyhow49]} />]}
            />
            <FunctionCallExpression
              target="Err"
              args={[<MacroCall name="anyhow" args={[anyhow50]} />]}
            />
            <FunctionCallExpression
              target="Err"
              args={[
                <MacroCall name="anyhow" args={[anyhow50]} trailingComma />,
              ]}
            />
            <FunctionCallExpression
              target="Err"
              args={[
                <MacroCall name="anyhow" args={[<WrappedDenyStruct />]} />,
              ]}
            />
            <FunctionCallExpression
              target="Some"
              args={[
                <MacroCall
                  name="format"
                  args={[
                    '"this is a moderately long string {}"',
                    "very_long_val_name",
                  ]}
                />,
              ]}
            />
            <FunctionCallExpression
              target="Err"
              args={[
                <FunctionCallExpression
                  target="S::Error::custom"
                  args={[
                    <MacroCall
                      name="format"
                      args={[
                        '"invalid value for field {}: {}"',
                        "very_long_field_name",
                        "actual_value",
                      ]}
                    />,
                  ]}
                />,
              ]}
            />
            <ArrayExpression items={[<WrappedDenyStruct />]} />
          </List>
        </FunctionDeclaration>
      </SourceFile>
    </Output>,
  ).toRenderTo(d`
    fn nested_calls() {
        very_long_function_name_that_pushes_this_call_past_one_hundred_columns(
            "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
        )
        very_long_function_name_that_pushes_this_call_past_one_hundred_columns(DenyVerdict {
            reason: Some(reason.into()),
            ..DenyVerdict::default()
        })
        Err(S::Error::custom("xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"))
        Err(S::Error::custom(
            "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
        ))
        return Err(S::Error::custom(
            "property name does not match required pattern",
        ));
        NonTransformVerdict::Deny(Box::new(DenyVerdict {
            reason: Some(reason.into()),
            ..DenyVerdict::default()
        }))
        a(b(c(
            "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
        )))
        Err(VeryLongNamespace::inner_call(
            aaaaaaaaaaaaaaaaaaaaaaaaaaa,
            bbbbbbbbbbbbbbbbbbbbbbbb,
        ))
        outer(inner(|x| {
            let y = x + 1;
            y
        }))
        Some(Wrapper::new(MyStruct {
            very_long_field_one: 1,
            very_long_field_two: 2,
        }))
        Err(anyhow!("xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"))
        Err(anyhow!(
            "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
        ))
        Err(anyhow!(
            "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
        ))
        Err(anyhow!(DenyVerdict {
            reason: Some(reason.into()),
            ..DenyVerdict::default()
        }))
        Some(format!(
            "this is a moderately long string {}",
            very_long_val_name
        ))
        Err(S::Error::custom(format!(
            "invalid value for field {}: {}",
            very_long_field_name,
            actual_value
        )))
        [DenyVerdict {
            reason: Some(reason.into()),
            ..DenyVerdict::default()
        }]
    }
  `);

  // Verify ConditionalIndentIfBreak toggles reactively without remounting children.
  const useStruct = ref(false);
  let mountCount = 0;
  function ToggleableArg() {
    mountCount++;
    return (
      <>
        <Show when={useStruct.value}>
          <StructExpression type="MyStruct">
            <FieldInit name="a">1</FieldInit>
          </StructExpression>
        </Show>
        <Show when={!useStruct.value}>{str41}</Show>
      </>
    );
  }

  const tree = renderTree(
    <Output>
      <SourceFile path="lib.rs" printWidth={100}>
        <FunctionCallExpression
          target="Err"
          args={[
            <FunctionCallExpression
              target="S::Error::custom"
              args={[<ToggleableArg />]}
            />,
          ]}
        />
      </SourceFile>
    </Output>,
  );

  expect(mountCount).toBe(1);
  expect(printTree(tree, { tabWidth: 4, printWidth: 100 })).toBe(d`
    Err(S::Error::custom(
        "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
    ))
  `);

  useStruct.value = true;
  expect(mountCount).toBe(1);
  expect(printTree(tree, { tabWidth: 4, printWidth: 100 })).toBe(d`
    Err(S::Error::custom(MyStruct {
        a: 1
    }))
  `);

  useStruct.value = false;
  expect(mountCount).toBe(1);
  expect(printTree(tree, { tabWidth: 4, printWidth: 100 })).toBe(d`
    Err(S::Error::custom(
        "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
    ))
  `);
});
