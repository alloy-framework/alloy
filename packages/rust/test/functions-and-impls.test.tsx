import { code, List, memberRefkey, Output, refkey } from "@alloy-js/core";
import { expect, it } from "vitest";

import {
  AssociatedType,
  ConstDeclaration,
  CrateDirectory,
  createRustNamePolicy,
  Field,
  FunctionDeclaration,
  ImplBlock,
  SourceFile,
  StructDeclaration,
  TraitDeclaration,
} from "../src/index.js";
import { createRustTestWrapper } from "../testing/index.js";

it("resolves function parameters and type parameters as bare identifiers (never fn_name::param)", () => {
  const { Wrapper } = createRustTestWrapper({
    namePolicy: createRustNamePolicy(),
  });
  const tRef = refkey();
  const inputRef = refkey();
  const bufRef = refkey();

  expect(
    <Wrapper>
      <FunctionDeclaration
        name="transform_value"
        pub
        const
        async
        unsafe
        typeParameters={[{ name: "T", constraint: "Clone", refkey: tRef }]}
        parameters={[
          { name: "input", type: tRef, refType: "&", refkey: inputRef },
          {
            name: "buffer",
            type: "String",
            mutable: true,
            refType: "&mut",
            refkey: bufRef,
          },
        ]}
        returnType={tRef}
      >
        {code`let _ = ${bufRef};`}
        <hbr />
        {code`${inputRef}.clone()`}
      </FunctionDeclaration>
      <hbr />
      <FunctionDeclaration name="noop" />
    </Wrapper>,
  ).toRenderTo(`
    pub const async unsafe fn transform_value<T: Clone>(input: &T, mut buffer: &mut String) -> T {
        let _ = buffer;
        input.clone()
    }
    fn noop() {}
  `);
});

it("resolves forward-referenced inherent ImplBlock with self.field, Type::assoc, and external memberRefkey()", () => {
  const { Wrapper } = createRustTestWrapper({
    namePolicy: createRustNamePolicy(),
  });
  const userRef = refkey();
  const nameFieldRef = refkey();
  const newFnRef = refkey();
  const greetRef = refkey();
  const defaultAgeRef = refkey();

  expect(
    <Wrapper>
      <ImplBlock type={userRef}>
        <List>
          <ConstDeclaration
            name="default_age"
            pub
            type="u32"
            refkey={defaultAgeRef}
          >
            18
          </ConstDeclaration>
          <FunctionDeclaration
            name="new"
            pub
            receiver="none"
            refkey={newFnRef}
            parameters={[{ name: "name", type: "String" }]}
            returnType="Self"
          >
            Self {"{ name }"}
          </FunctionDeclaration>
          <FunctionDeclaration
            name="greet"
            pub
            refkey={greetRef}
            returnType="&str"
          >
            {code`let _ = ${defaultAgeRef};`}
            <hbr />
            {code`&${nameFieldRef}`}
          </FunctionDeclaration>
        </List>
      </ImplBlock>
      <hbr />
      <StructDeclaration name="user" pub refkey={userRef}>
        <Field name="name" type="String" pub refkey={nameFieldRef} />
      </StructDeclaration>
      <hbr />
      <FunctionDeclaration name="demo">
        {code`let _ = ${memberRefkey(userRef, newFnRef)}(String::new());`}
        <hbr />
        {code`let _ = ${memberRefkey(userRef, defaultAgeRef)};`}
      </FunctionDeclaration>
    </Wrapper>,
  ).toRenderTo(`
    impl User {
        pub const DEFAULT_AGE: u32 = 18;
        pub fn new(name: String) -> Self {
            Self { name }
        }
        pub fn greet(&self) -> &str {
            let _ = User::DEFAULT_AGE;
            &self.name
        }
    }
    pub struct User {
        pub name: String,
    }
    fn demo() {
        let _ = User::new(String::new());
        let _ = User::DEFAULT_AGE;
    }
  `);
});

it("emits use imports for cross-module ImplBlock type and trait refkeys and attaches members", () => {
  const modelRef = refkey();
  const traitRef = refkey();
  const describeRef = refkey();

  expect(
    <Output namePolicy={createRustNamePolicy()}>
      <CrateDirectory name="demo">
        <SourceFile path="models.rs" pub>
          <StructDeclaration name="account" pub refkey={modelRef}>
            <Field name="id" type="u64" pub />
          </StructDeclaration>
        </SourceFile>
        <SourceFile path="traits.rs" pub>
          <TraitDeclaration name="describable" pub refkey={traitRef}>
            <List>
              <AssociatedType name="output" />
              <FunctionDeclaration name="describe" returnType="Self::Output" />
            </List>
          </TraitDeclaration>
        </SourceFile>
        <SourceFile path="impls.rs" pub>
          <List>
            <ImplBlock type={modelRef}>
              <FunctionDeclaration
                name="create"
                pub
                receiver="none"
                refkey={describeRef}
                returnType="Self"
              >
                Self {"{ id: 1 }"}
              </FunctionDeclaration>
            </ImplBlock>
            <ImplBlock type={modelRef} trait={traitRef} unsafe>
              <List>
                <AssociatedType name="output">String</AssociatedType>
                <FunctionDeclaration name="describe" returnType="Self::Output">
                  self.id.to_string()
                </FunctionDeclaration>
              </List>
            </ImplBlock>
          </List>
        </SourceFile>
        <SourceFile path="lib.rs">
          <FunctionDeclaration name="check">
            {code`let _ = ${memberRefkey(modelRef, describeRef)}();`}
          </FunctionDeclaration>
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "models.rs": `
      pub struct Account {
          pub id: u64,
      }
    `,
    "traits.rs": `
      pub trait Describable {
          type Output;
          fn describe(&self) -> Self::Output;
      }
    `,
    "impls.rs": `
      use crate::models::Account;
      use crate::traits::Describable;

      impl Account {
          pub fn create() -> Self {
              Self { id: 1 }
          }
      }
      unsafe impl Describable for Account {
          type Output = String;
          fn describe(&self) -> Self::Output {
              self.id.to_string()
          }
      }
    `,
    "lib.rs": `
      pub mod impls;
      pub mod models;
      pub mod traits;

      use crate::models::Account;

      fn check() {
          let _ = Account::create();
      }
    `,
  });
});

it("reactively forwards generic type parameters on forward-referenced ImplBlock without polluting target type", () => {
  const { Wrapper } = createRustTestWrapper({
    namePolicy: createRustNamePolicy(),
  });
  const boxRef = refkey();
  const aRef = refkey();
  const tRef = refkey();
  const implTRef = refkey();

  expect(
    <Wrapper>
      <ImplBlock type={boxRef}>
        <FunctionDeclaration name="get" pub returnType={code`&${aRef} ${tRef}`}>
          self.value
        </FunctionDeclaration>
      </ImplBlock>
      <hbr />
      <ImplBlock
        type={boxRef}
        typeParameters={[
          { lifetime: "'a" },
          { name: "T", constraint: "Clone", refkey: implTRef },
        ]}
      >
        <FunctionDeclaration name="cloned" pub returnType={implTRef}>
          self.value.clone()
        </FunctionDeclaration>
      </ImplBlock>
      <hbr />
      <ImplBlock type={code`${boxRef}<'static, String>`}>
        <FunctionDeclaration name="as_str" pub returnType="&str">
          self.value.as_str()
        </FunctionDeclaration>
      </ImplBlock>
      <hbr />
      <StructDeclaration
        name="ref_box"
        pub
        refkey={boxRef}
        typeParameters={[
          { lifetime: "'a", refkey: aRef },
          { name: "T", refkey: tRef },
        ]}
      >
        <Field name="value" type={code`&${aRef} ${tRef}`} />
      </StructDeclaration>
    </Wrapper>,
  ).toRenderTo(`
    impl<'a, T> RefBox<'a, T> {
        pub fn get(&self) -> &'a T {
            self.value
        }
    }
    impl<'a, T: Clone> RefBox<'a, T> {
        pub fn cloned(&self) -> T {
            self.value.clone()
        }
    }
    impl RefBox<'static, String> {
        pub fn as_str(&self) -> &str {
            self.value.as_str()
        }
    }
    pub struct RefBox<'a, T> {
        value: &'a T,
    }
  `);
});

it("wraps long type parameters, function parameters, and where clauses under narrow printWidth", () => {
  expect(
    <Output namePolicy={createRustNamePolicy()}>
      <SourceFile path="lib.rs" printWidth={40}>
        <StructDeclaration
          name="service"
          pub
          typeParameters={[
            { lifetime: "'a" },
            { name: "Client", constraint: "Send + Sync" },
            { name: "Store", constraint: "Clone" },
          ]}
          whereClause="Client: Debug + Clone, Store: Default + Send"
        />
        <hbr />
        <ImplBlock type="Service">
          <FunctionDeclaration
            name="execute_request"
            pub
            receiver="&mut self"
            parameters={[
              { name: "request_id", type: "String" },
              { name: "payload", type: "Vec<u8>" },
            ]}
            returnType="Result<(), Error>"
          >
            Ok(())
          </FunctionDeclaration>
        </ImplBlock>
      </SourceFile>
    </Output>,
  ).toRenderTo(`
    pub struct Service<
        'a,
        Client: Send + Sync,
        Store: Clone,
    >
    where
        Client: Debug + Clone, Store: Default + Send
    {}
    impl Service {
        pub fn execute_request(
            &mut self,
            request_id: String,
            payload: Vec<u8>,
        ) -> Result<(), Error> {
            Ok(())
        }
    }
  `);
});
