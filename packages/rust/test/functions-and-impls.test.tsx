import {
  code,
  List,
  memberRefkey,
  Output,
  printTree,
  ref,
  REFKEYABLE,
  refkey,
  renderTree,
} from "@alloy-js/core";
import { d } from "@alloy-js/core/testing";
import { expect, it } from "vitest";

import {
  AssociatedType,
  ConstDeclaration,
  CrateDirectory,
  createRustNamePolicy,
  Field,
  FunctionDeclaration,
  ImplBlock,
  Parameters,
  ReferenceType,
  rustNameConflictResolver,
  SourceFile,
  StructDeclaration,
  TraitDeclaration,
  TypeAlias,
  type FunctionParameterDescriptor,
} from "../src/index.js";
import { createRustTestWrapper } from "../testing/index.js";

it("resolves function parameters and type parameters as bare identifiers, supports extern ABI, and rejects receiver on free functions", () => {
  const { Wrapper } = createRustTestWrapper({
    namePolicy: createRustNamePolicy(),
  });
  const tRef = refkey();
  const inputRef = refkey();
  const bufRef = refkey();

  const params: readonly FunctionParameterDescriptor[] = [
    {
      name: "input",
      type: <ReferenceType type={tRef} />,
      refkey: inputRef,
    },
    {
      name: "buffer",
      type: <ReferenceType type="String" mutable />,
      mutable: true,
      refkey: bufRef,
    },
  ];

  expect(
    <Wrapper>
      <FunctionDeclaration
        name="transform_value"
        pub
        const
        async
        unsafe
        typeParameters={[{ name: "T", bounds: "Clone", refkey: tRef }]}
        parameters={params}
        returnType={tRef}
      >
        {code`let _ = ${bufRef};`}
        <hbr />
        {code`${inputRef}.clone()`}
      </FunctionDeclaration>
      <hbr />
      <FunctionDeclaration
        name="c_callback"
        pub
        unsafe
        extern="C"
        parameters={[{ name: "code", type: "i32" }]}
      />
      <hbr />
      <FunctionDeclaration name="noop" />
    </Wrapper>,
  ).toRenderTo(`
    pub const async unsafe fn transform_value<T: Clone>(input: &T, mut buffer: &mut String) -> T {
        let _ = buffer;
        input.clone()
    }
    pub unsafe extern "C" fn c_callback(code: i32) {}
    fn noop() {}
  `);

  expect(() => {
    expect(
      <Wrapper>
        <FunctionDeclaration name="bad" receiver="&self" />
      </Wrapper>,
    ).toRenderTo("");
  }).toThrow(/receiver/i);
});

it("resolves forward-referenced inherent ImplBlock with opt-in receiver, self.field, Self::assoc, and external memberRefkey()", () => {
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
            refkey={newFnRef}
            parameters={[{ name: "name", type: "String" }]}
            returnType="Self"
          >
            Self {"{ name }"}
          </FunctionDeclaration>
          <FunctionDeclaration
            name="greet"
            pub
            receiver="&self"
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
        <List comma hardline enderPunctuation>
          <Field name="name" type="String" pub refkey={nameFieldRef} />
        </List>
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
            let _ = Self::DEFAULT_AGE;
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

it("isolates multiple trait ImplBlocks on the same struct without collisions while resolving self.field and Self::Output", () => {
  const { Wrapper } = createRustTestWrapper({
    namePolicy: createRustNamePolicy(),
    nameConflictResolver: rustNameConflictResolver,
  });
  const numRef = refkey();
  const valueFieldRef = refkey();
  const addOutRef = refkey();
  const subOutRef = refkey();

  expect(
    <Wrapper>
      <StructDeclaration name="counter" pub refkey={numRef}>
        <List comma hardline enderPunctuation>
          <Field name="value" type="i64" refkey={valueFieldRef} />
        </List>
      </StructDeclaration>
      <hbr />
      <ImplBlock type={numRef} trait="From<i64>">
        <FunctionDeclaration
          name="from"
          parameters={[{ name: "v", type: "i64" }]}
          returnType="Self"
        >
          Self {"{ value: v }"}
        </FunctionDeclaration>
      </ImplBlock>
      <hbr />
      <ImplBlock type={numRef} trait="From<i32>">
        <FunctionDeclaration
          name="from"
          parameters={[{ name: "v", type: "i32" }]}
          returnType="Self"
        >
          Self {"{ value: v as i64 }"}
        </FunctionDeclaration>
      </ImplBlock>
      <hbr />
      <ImplBlock type={numRef} trait="Add">
        <List>
          <AssociatedType name="output" refkey={addOutRef}>
            Self
          </AssociatedType>
          <FunctionDeclaration
            name="add"
            receiver="self"
            parameters={[{ name: "rhs", type: "Self" }]}
            returnType={addOutRef}
          >
            {code`Self { value: ${valueFieldRef} + rhs.value }`}
          </FunctionDeclaration>
        </List>
      </ImplBlock>
      <hbr />
      <ImplBlock type={numRef} trait="Sub">
        <List>
          <AssociatedType name="output" refkey={subOutRef}>
            Self
          </AssociatedType>
          <FunctionDeclaration
            name="sub"
            receiver="self"
            parameters={[{ name: "rhs", type: "Self" }]}
            returnType={subOutRef}
          >
            {code`Self { value: ${valueFieldRef} - rhs.value }`}
          </FunctionDeclaration>
        </List>
      </ImplBlock>
    </Wrapper>,
  ).toRenderTo(`
    pub struct Counter {
        value: i64,
    }
    impl From<i64> for Counter {
        fn from(v: i64) -> Self {
            Self { value: v }
        }
    }
    impl From<i32> for Counter {
        fn from(v: i32) -> Self {
            Self { value: v as i64 }
        }
    }
    impl Add for Counter {
        type Output = Self;
        fn add(self, rhs: Self) -> Self::Output {
            Self { value: self.value + rhs.value }
        }
    }
    impl Sub for Counter {
        type Output = Self;
        fn sub(self, rhs: Self) -> Self::Output {
            Self { value: self.value - rhs.value }
        }
    }
  `);

  expect(() => {
    expect(
      <Wrapper>
        <StructDeclaration name="item" refkey={refkey()} />
        <ImplBlock type="Item" trait="Display">
          <FunctionDeclaration name="fmt" pub receiver="&self" />
        </ImplBlock>
      </Wrapper>,
    ).toRenderTo("");
  }).toThrow(/E0449/);
});

it("emits use imports for cross-module ImplBlock type and trait refkeys and attaches inherent members", () => {
  const modelRef = refkey();
  const traitRef = refkey();
  const createRef = refkey();
  const traitOutRef = refkey();
  const implOutRef = refkey();

  expect(
    <Output namePolicy={createRustNamePolicy()}>
      <CrateDirectory name="demo">
        <SourceFile path="models.rs" pub>
          <StructDeclaration name="account" pub refkey={modelRef}>
            <List comma hardline enderPunctuation>
              <Field name="id" type="u64" pub />
            </List>
          </StructDeclaration>
        </SourceFile>
        <SourceFile path="traits.rs" pub>
          <TraitDeclaration name="describable" pub refkey={traitRef}>
            <List>
              <AssociatedType name="output" refkey={traitOutRef} />
              <FunctionDeclaration
                name="describe"
                receiver="&self"
                returnType={traitOutRef}
              />
            </List>
          </TraitDeclaration>
        </SourceFile>
        <SourceFile path="impls.rs" pub>
          <List>
            <ImplBlock type={modelRef}>
              <FunctionDeclaration
                name="create"
                pub
                refkey={createRef}
                returnType="Self"
              >
                Self {"{ id: 1 }"}
              </FunctionDeclaration>
            </ImplBlock>
            <ImplBlock type={modelRef} trait={traitRef} unsafe>
              <List>
                <AssociatedType name="output" refkey={implOutRef}>
                  String
                </AssociatedType>
                <FunctionDeclaration
                  name="describe"
                  receiver="&self"
                  returnType={implOutRef}
                >
                  self.id.to_string()
                </FunctionDeclaration>
              </List>
            </ImplBlock>
          </List>
        </SourceFile>
        <SourceFile path="lib.rs">
          <FunctionDeclaration name="check">
            {code`let _ = ${memberRefkey(modelRef, createRef)}();`}
          </FunctionDeclaration>
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "Cargo.toml": `
      [package]
      name = "demo"
      version = "0.1.0"
      edition = "2021"
    `,
    "src/models.rs": `
      pub struct Account {
          pub id: u64,
      }
    `,
    "src/traits.rs": `
      pub trait Describable {
          type Output;
          fn describe(&self) -> Self::Output;
      }
    `,
    "src/impls.rs": `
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
    "src/lib.rs": `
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

it("reactively forwards policy-formatted generics and explicit typeArguments on forward-referenced ImplBlocks", () => {
  const { Wrapper } = createRustTestWrapper({
    namePolicy: createRustNamePolicy(),
  });
  const boxRef = refkey();
  const aRef = refkey();
  const itemTypeRef = refkey();
  const implTRef = refkey();
  const fromTRef = refkey();
  const fromURef = refkey();

  expect(
    <Wrapper>
      <ImplBlock type={boxRef}>
        <FunctionDeclaration
          name="is_valid"
          pub
          receiver="&self"
          returnType="bool"
        >
          true
        </FunctionDeclaration>
      </ImplBlock>
      <hbr />
      <ImplBlock
        type={boxRef}
        typeParameters={[
          { lifetime: "'a" },
          { name: "my_val", bounds: "Clone", refkey: implTRef },
        ]}
      >
        <FunctionDeclaration
          name="cloned"
          pub
          receiver="&self"
          returnType={implTRef}
        >
          self.value.clone()
        </FunctionDeclaration>
      </ImplBlock>
      <hbr />
      <ImplBlock type={boxRef} typeArguments={["'static", "String"]}>
        <FunctionDeclaration
          name="as_str"
          pub
          receiver="&self"
          returnType="&str"
        >
          self.value.as_str()
        </FunctionDeclaration>
      </ImplBlock>
      <hbr />
      <ImplBlock
        type={boxRef}
        typeParameters={[
          { lifetime: "'a" },
          { name: "T", refkey: fromTRef },
          {
            name: "U",
            bounds: [code`Into<&'a ${fromTRef}>`],
            refkey: fromURef,
          },
        ]}
        trait={code`From<${fromURef}>`}
        typeArguments={["'a", fromTRef]}
      >
        <FunctionDeclaration
          name="from"
          parameters={[{ name: "src", type: fromURef }]}
          returnType="Self"
        >
          Self {"{ value: src.into() }"}
        </FunctionDeclaration>
      </ImplBlock>
      <hbr />
      <StructDeclaration
        name="ref_box"
        pub
        refkey={boxRef}
        typeParameters={[
          { lifetime: "'a", refkey: aRef },
          { name: "my_item", refkey: itemTypeRef },
        ]}
      >
        <List comma hardline enderPunctuation>
          <Field
            name="value"
            type={<ReferenceType lifetime={aRef} type={itemTypeRef} />}
          />
        </List>
      </StructDeclaration>
    </Wrapper>,
  ).toRenderTo(`
    impl<'a, MyItem> RefBox<'a, MyItem> {
        pub fn is_valid(&self) -> bool {
            true
        }
    }
    impl<'a, MyVal: Clone> RefBox<'a, MyVal> {
        pub fn cloned(&self) -> MyVal {
            self.value.clone()
        }
    }
    impl RefBox<'static, String> {
        pub fn as_str(&self) -> &str {
            self.value.as_str()
        }
    }
    impl<'a, T, U: Into<&'a T>> From<U> for RefBox<'a, T> {
        fn from(src: U) -> Self {
            Self { value: src.into() }
        }
    }
    pub struct RefBox<'a, MyItem> {
        value: &'a MyItem,
    }
  `);
});

it("reactively updates modifiers, visibility, trait method body, and struct kind via renderTree/printTree", () => {
  const isPub = ref(false);
  const isAsync = ref(false);
  const hasTraitBody = ref(false);
  const hasStructFields = ref(false);

  const tree = renderTree(
    <Output namePolicy={createRustNamePolicy()}>
      <SourceFile path="lib.rs">
        <StructDeclaration name="config" pub={isPub.value}>
          {hasStructFields.value && (
            <List comma hardline enderPunctuation>
              <Field name="port" type="u16" pub />
            </List>
          )}
        </StructDeclaration>
        <hbr />
        <TraitDeclaration name="runner" pub={isPub.value}>
          <FunctionDeclaration
            name="run"
            async={isAsync.value}
            receiver="&self"
          >
            {hasTraitBody.value && "todo!()"}
          </FunctionDeclaration>
        </TraitDeclaration>
      </SourceFile>
    </Output>,
  );

  expect(printTree(tree, { tabWidth: 4 })).toBe(d`
    struct Config;
    trait Runner {
        fn run(&self);
    }
  `);

  isPub.value = true;
  isAsync.value = true;
  hasTraitBody.value = true;
  hasStructFields.value = true;

  expect(printTree(tree, { tabWidth: 4 })).toBe(d`
    pub struct Config {
        pub port: u16,
    }
    pub trait Runner {
        async fn run(&self) {
            todo!()
        }
    }
  `);
});

it("forwards target bounds and where predicates (omitting defaults) in inferred ImplBlock and retains blanket impl methods", () => {
  const { Wrapper } = createRustTestWrapper({
    namePolicy: createRustNamePolicy(),
  });
  const wrapperRef = refkey();
  const aRef = refkey();
  const tRef = refkey();
  const traitRef = refkey();
  const blanketTRef = refkey();

  expect(
    <Wrapper>
      <TraitDeclaration name="describable" pub refkey={traitRef}>
        <FunctionDeclaration
          name="describe"
          receiver="&self"
          returnType="String"
        />
      </TraitDeclaration>
      <hbr />
      <ImplBlock type={wrapperRef}>
        <FunctionDeclaration
          name="clone_inner"
          pub
          receiver="&self"
          returnType={tRef}
        >
          self.0.clone()
        </FunctionDeclaration>
      </ImplBlock>
      <hbr />
      <StructDeclaration
        name="wrapper"
        pub
        refkey={wrapperRef}
        typeParameters={[
          { lifetime: "'a", refkey: aRef },
          {
            name: "T",
            bounds: ["Clone", aRef],
            default: "String",
            refkey: tRef,
          },
        ]}
        whereClause={[code`${tRef}: Send`]}
        tuple={[<ReferenceType lifetime={aRef} type={tRef} />]}
      />
      <hbr />
      <ImplBlock
        type={blanketTRef}
        trait={traitRef}
        typeParameters={[{ name: "T", bounds: "Display", refkey: blanketTRef }]}
      >
        <FunctionDeclaration
          name="describe"
          receiver="&self"
          returnType="String"
        >
          self.to_string()
        </FunctionDeclaration>
      </ImplBlock>
    </Wrapper>,
  ).toRenderTo(`
    pub trait Describable {
        fn describe(&self) -> String;
    }
    impl<'a, T: Clone + 'a> Wrapper<'a, T>
    where
        T: Send,
    {
        pub fn clone_inner(&self) -> T {
            self.0.clone()
        }
    }
    pub struct Wrapper<'a, T: Clone + 'a = String>(&'a T)
    where
        T: Send;
    impl<T: Display> Describable for T {
        fn describe(&self) -> String {
            self.to_string()
        }
    }
  `);
});

it("supports callable refkeyable ImplBlock targets, constrained TypeAlias inference, and AssociatedType member chains", () => {
  const { Wrapper } = createRustTestWrapper({
    namePolicy: createRustNamePolicy(),
  });
  const boundedRef = refkey();
  const aliasRef = refkey();
  const aliasTRef = refkey();
  const userRef = refkey();
  const userNameFieldRef = refkey();
  const userNewFnRef = refkey();
  const storeRef = refkey();
  const itemAssocRef = refkey();
  const itemParamRef = refkey();

  const callableBounded = Object.assign(() => {}, {
    [REFKEYABLE]: () => boundedRef,
  });

  expect(
    <Wrapper>
      <ImplBlock type={callableBounded}>
        <FunctionDeclaration
          name="inner_clone"
          pub
          receiver="&self"
          returnType="Self"
        >
          Self(self.0.clone())
        </FunctionDeclaration>
      </ImplBlock>
      <hbr />
      <ImplBlock type={aliasRef}>
        <FunctionDeclaration
          name="clone_value"
          pub
          receiver="&self"
          returnType={aliasTRef}
        >
          self.0.clone()
        </FunctionDeclaration>
      </ImplBlock>
      <hbr />
      <StructDeclaration
        name="bounded"
        pub
        refkey={boundedRef}
        typeParameters={[{ name: "T", bounds: "Clone" }]}
        tuple={["T"]}
      />
      <hbr />
      <TypeAlias
        name="bounded_alias"
        pub
        refkey={aliasRef}
        typeParameters={[{ name: "T", refkey: aliasTRef }]}
        whereClause={[code`${aliasTRef}: Clone`]}
      >
        {code`${boundedRef}<${aliasTRef}>`}
      </TypeAlias>
      <hbr />
      <StructDeclaration name="user" pub refkey={userRef}>
        <List comma hardline enderPunctuation>
          <Field name="name" type="String" pub refkey={userNameFieldRef} />
        </List>
      </StructDeclaration>
      <hbr />
      <ImplBlock type={userRef}>
        <FunctionDeclaration
          name="new"
          pub
          refkey={userNewFnRef}
          parameters={[{ name: "name", type: "String" }]}
          returnType="Self"
        >
          Self {"{ name }"}
        </FunctionDeclaration>
      </ImplBlock>
      <hbr />
      <StructDeclaration name="user_store" pub refkey={storeRef} />
      <hbr />
      <ImplBlock type={storeRef} trait="Provider">
        <List>
          <AssociatedType name="item" refkey={itemAssocRef}>
            {userRef}
          </AssociatedType>
          <FunctionDeclaration
            name="read_name"
            receiver="&self"
            parameters={[
              {
                name: "item",
                type: <ReferenceType type={itemAssocRef} />,
                refkey: itemParamRef,
              },
            ]}
            returnType="&str"
          >
            {code`let _ = ${memberRefkey(itemAssocRef, userNewFnRef)}(String::new());`}
            <hbr />
            {code`&${memberRefkey(itemParamRef, userNameFieldRef)}`}
          </FunctionDeclaration>
        </List>
      </ImplBlock>
    </Wrapper>,
  ).toRenderTo(`
    impl<T: Clone> Bounded<T> {
        pub fn inner_clone(&self) -> Self {
            Self(self.0.clone())
        }
    }
    impl<T> BoundedAlias<T>
    where
        T: Clone,
    {
        pub fn clone_value(&self) -> T {
            self.0.clone()
        }
    }
    pub struct Bounded<T: Clone>(T);
    pub type BoundedAlias<T>
    where
        T: Clone,
    = Bounded<T>;
    pub struct User {
        pub name: String,
    }
    impl User {
        pub fn new(name: String) -> Self {
            Self { name }
        }
    }
    pub struct UserStore;
    impl Provider for UserStore {
        type Item = User;
        fn read_name(&self, item: &Self::Item) -> &str {
            let _ = Self::Item::new(String::new());
            &item.name
        }
    }
  `);

  // Verify standalone Parameters component renders typed descriptors cleanly
  expect(
    <Wrapper>
      <FunctionDeclaration name="standalone">
        <Parameters
          receiver="&self"
          parameters={[{ name: "count", type: "usize" }]}
        />
      </FunctionDeclaration>
    </Wrapper>,
  ).toRenderTo(`
    fn standalone() {
        (&self, count: usize)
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
          kind="struct"
          typeParameters={[
            { lifetime: "'a" },
            { name: "Client", bounds: ["Send", "Sync"] },
            { name: "Store", bounds: "Clone" },
          ]}
          whereClause={["Client: Debug + Clone", "Store: Default + Send"]}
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
        Client: Debug + Clone,
        Store: Default + Send,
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

it("formats empty ImplBlock headers and where clauses like rustfmt while keeping non-empty impl where clauses intact", () => {
  const tRef1 = refkey();
  const tRef2 = refkey();
  const tRef3 = refkey();
  const tRef4 = refkey();

  expect(
    <Output>
      <SourceFile path="lib.rs" printWidth={100}>
        <List>
          <ImplBlock type="VeryLongStructNameThatExceedsOneHundredCharactersAllByItselfSoWeCanSeeEmptyImplBraces01234567890" />
          <ImplBlock
            type={tRef1}
            trait="ShortTrait"
            typeParameters={[{ name: "T", refkey: tRef1 }]}
            whereClause={[code`${tRef1}: Send + ?Sized`]}
          />
          <ImplBlock
            type={tRef2}
            trait="VeryLongTraitNameForBlanketImplThatExceedsOneHundredColumnsInTotal"
            typeParameters={[{ name: "T", refkey: tRef2 }]}
            whereClause={[code`${tRef2}: VeryLongBoundOne + ?Sized`]}
          />
          <ImplBlock
            type={tRef3}
            trait="LongTraitName"
            typeParameters={[{ name: "T", refkey: tRef3 }]}
            whereClause={[
              {
                target: tRef3,
                bounds: [
                  "VeryLongBoundOne",
                  "VeryLongBoundTwo",
                  "VeryLongBoundThree",
                  "VeryLongBoundFour",
                  "VeryLongBoundFive",
                  "?Sized",
                ],
              },
            ]}
          />
          <ImplBlock
            type="T"
            trait="ShortTrait"
            typeParameters={["T", "U"]}
            whereClause={["T: Send", "U: Sync"]}
          />
          <ImplBlock
            type={tRef4}
            trait="ShortTrait"
            typeParameters={[{ name: "T", refkey: tRef4 }]}
            whereClause={[
              {
                target: tRef4,
                bounds: [
                  "VeryLongBoundOne",
                  "VeryLongBoundTwo",
                  "VeryLongBoundThree",
                  "VeryLongBoundFour",
                  "VeryLongBoundFive",
                  "?Sized",
                ],
              },
            ]}
          >
            <FunctionDeclaration name="f" receiver="&self" />
          </ImplBlock>
          <ImplBlock
            type="T"
            trait="ConstGenericTrait"
            typeParameters={["T"]}
            whereClause={[
              'T: Trait<{ if 2 > 1 { "x + y".len() } else { 0 } }> + Sync',
            ]}
          >
            <FunctionDeclaration name="g" receiver="&self" />
          </ImplBlock>
        </List>
      </SourceFile>
    </Output>,
  ).toRenderTo(d`
    impl VeryLongStructNameThatExceedsOneHundredCharactersAllByItselfSoWeCanSeeEmptyImplBraces01234567890 {}
    impl<T> ShortTrait for T where T: Send + ?Sized {}
    impl<T> VeryLongTraitNameForBlanketImplThatExceedsOneHundredColumnsInTotal for T where
        T: VeryLongBoundOne + ?Sized
    {
    }
    impl<T> LongTraitName for T where
        T: VeryLongBoundOne
            + VeryLongBoundTwo
            + VeryLongBoundThree
            + VeryLongBoundFour
            + VeryLongBoundFive
            + ?Sized
    {
    }
    impl<T, U> ShortTrait for T
    where
        T: Send,
        U: Sync,
    {
    }
    impl<T> ShortTrait for T
    where
        T: VeryLongBoundOne
            + VeryLongBoundTwo
            + VeryLongBoundThree
            + VeryLongBoundFour
            + VeryLongBoundFive
            + ?Sized,
    {
        fn f(&self) {}
    }
    impl<T> ConstGenericTrait for T
    where
        T: Trait<{ if 2 > 1 { "x + y".len() } else { 0 } }> + Sync,
    {
        fn g(&self) {}
    }
  `);
});
