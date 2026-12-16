import {
  code,
  List,
  memberRefkey,
  Output,
  printTree,
  ref,
  refkey,
  renderTree,
  shallowReactive,
  Show,
} from "@alloy-js/core";
import { d } from "@alloy-js/core/testing";
import { expect, it } from "vitest";

import * as stc from "../src/components/stc/index.js";
import {
  AssociatedType,
  ConstDeclaration,
  CrateDirectory,
  createRustNamePolicy,
  Declaration,
  DocComment,
  EnumDeclaration,
  EnumVariant,
  Field,
  FunctionDeclaration,
  ImplBlock,
  InlineModule,
  MemberDeclaration,
  MemberName,
  ReferenceType,
  rustNameConflictResolver,
  SourceFile,
  StaticDeclaration,
  StructDeclaration,
  TraitDeclaration,
  TypeAlias,
  WhereClause,
  type TypeBoundInput,
} from "../src/index.js";
import { createRustTestWrapper } from "../testing/index.js";

it("renders unified named, tuple, empty-braced, and unit structs with lifetimes-first generics and rustfmt where clauses", () => {
  const { Wrapper } = createRustTestWrapper({
    namePolicy: createRustNamePolicy(),
  });
  const aRef = refkey();
  const tRef = refkey();
  const nRef = refkey();

  expect(
    <Wrapper>
      <StructDeclaration
        name="data_buffer"
        pub
        doc="Buffered slice wrapper."
        derives={["Debug", "Clone"]}
        attributes={[{ name: "repr", args: "C" }]}
        typeParameters={[
          { name: "T", bounds: ["Clone", "Debug"], refkey: tRef },
          { lifetime: "a", refkey: aRef },
          { name: "N", constType: "usize", default: "16", refkey: nRef },
        ]}
        whereClause={[code`${tRef}: Send`, code`${tRef}: Sync`]}
      >
        <List comma hardline enderPunctuation>
          <Field
            name="slice"
            type={
              <ReferenceType lifetime={aRef} type={code`[${tRef}; ${nRef}]`} />
            }
            pub
            doc="Borrowed array slice."
          />
          <Field name="type" type="u8" pub="crate" />
        </List>
      </StructDeclaration>
      <hbr />
      <StructDeclaration
        name="wrapper"
        pub
        typeParameters={["T"]}
        tuple={[{ pub: true, type: "T" }, "u32"]}
        whereClause="T: Default"
      />
      <hbr />
      <StructDeclaration name="empty_braced" pub kind="struct" />
      <hbr />
      <StructDeclaration name="marker" pub />
    </Wrapper>,
  ).toRenderTo(`
    /// Buffered slice wrapper.
    #[derive(Debug, Clone)]
    #[repr(C)]
    pub struct DataBuffer<'a, T: Clone + Debug, const N: usize = 16>
    where
        T: Send,
        T: Sync,
    {
        /// Borrowed array slice.
        pub slice: &'a [T; N],
        pub(crate) r#type: u8,
    }
    pub struct Wrapper<T>(pub T, u32)
    where
        T: Default;
    pub struct EmptyBraced {}
    pub struct Marker;
  `);
});

it("renders unified enums with unit, tuple, and struct variants, discriminants on all forms, and rejects pub on variant fields", () => {
  const { Wrapper } = createRustTestWrapper({
    namePolicy: createRustNamePolicy(),
  });
  const tRef = refkey();
  const eventRef = refkey();
  const quitRef = refkey();
  const payloadRef = refkey();

  expect(
    <Wrapper>
      <EnumDeclaration
        name="event"
        pub
        refkey={eventRef}
        derives={["Debug"]}
        attributes={[{ name: "repr", args: "u8" }]}
        typeParameters={[{ name: "T", refkey: tRef }]}
        whereClause={[code`${tRef}: Clone`]}
      >
        <List comma hardline enderPunctuation>
          <EnumVariant name="quit" refkey={quitRef} />
          <EnumVariant name="code" discriminant="1" />
          <EnumVariant
            name="payload"
            refkey={payloadRef}
            tuple={[tRef, "u32"]}
            discriminant="2"
          />
          <EnumVariant name="move_to" kind="struct" discriminant="3">
            <List comma hardline enderPunctuation>
              <Field name="x" type="i32" />
              <Field name="y" type={tRef} />
            </List>
          </EnumVariant>
        </List>
      </EnumDeclaration>
      <hbr />
      <ConstDeclaration name="default_tag" type="Event<()>">
        {memberRefkey(eventRef, quitRef)}
      </ConstDeclaration>
    </Wrapper>,
  ).toRenderTo(`
    #[derive(Debug)]
    #[repr(u8)]
    pub enum Event<T>
    where
        T: Clone,
    {
        Quit,
        Code = 1,
        Payload(T, u32) = 2,
        MoveTo {
            x: i32,
            y: T,
        } = 3,
    }
    const DEFAULT_TAG: Event<()> = Event::Quit;
  `);

  expect(() => {
    expect(
      <Wrapper>
        <EnumDeclaration name="bad">
          <List comma hardline enderPunctuation>
            <EnumVariant name="item" kind="struct">
              <Field name="x" type="i32" pub />
            </EnumVariant>
          </List>
        </EnumDeclaration>
      </Wrapper>,
    ).toRenderTo("");
  }).toThrow(/E0449/);
});

it("renders traits with GATs, Self::Item internal resolution, wrappable supertraits, and conditional abstract methods", () => {
  const kRef = refkey();
  const itemRef = refkey();
  const gatLifeRef = refkey();
  const hasBody = false;

  expect(
    <Output namePolicy={createRustNamePolicy()}>
      <SourceFile path="lib.rs" printWidth={36}>
        <TraitDeclaration
          name="repository"
          pub
          unsafe
          doc="Storage repository."
          typeParameters={[{ name: "K", refkey: kRef }]}
          supertraits={["Send", "Sync", "Clone", "Debug"]}
          whereClause={[code`${kRef}: Eq`]}
        >
          <List>
            <AssociatedType
              name="item"
              typeParameters={[{ lifetime: "'a", refkey: gatLifeRef }]}
              bounds={["Clone", "Debug"]}
              whereClause={[code`Self: ${gatLifeRef}`]}
              refkey={itemRef}
            />
            <ConstDeclaration name="max_batch" type="usize" />
            <FunctionDeclaration
              name="get"
              receiver="&self"
              parameters={[
                { name: "key", type: <ReferenceType type={kRef} /> },
              ]}
              returnType={code`Option<${itemRef}<'_>>`}
            >
              {hasBody && "None"}
            </FunctionDeclaration>
            <FunctionDeclaration
              name="is_empty"
              receiver="&self"
              returnType="bool"
            >
              false
            </FunctionDeclaration>
          </List>
        </TraitDeclaration>
      </SourceFile>
    </Output>,
  ).toRenderTo(`
    /// Storage repository.
    pub unsafe trait Repository<K>:
        Send + Sync + Clone + Debug
    where
        K: Eq,
    {
        type Item<'a>: Clone + Debug
        where
            Self: 'a;
        const MAX_BATCH: usize;
        fn get(
            &self,
            key: &K,
        ) -> Option<Self::Item<'_>>;
        fn is_empty(&self) -> bool {
            false
        }
    }
  `);

  expect(() => {
    expect(
      <Output>
        <SourceFile path="lib.rs">
          <TraitDeclaration name="Bad">
            <FunctionDeclaration name="foo" pub />
          </TraitDeclaration>
        </SourceFile>
      </Output>,
    ).toRenderTo("");
  }).toThrow(/E0449/);
});

it("renders TypeAlias where-before-target, lexical ConstDeclaration, optional StaticDeclaration, and InlineModule with innerDoc/innerAttributes before use", () => {
  const errRef = refkey();
  const tRef = refkey();
  const localConstRef = refkey();
  const helperRef = refkey();
  const hasInit = false;

  expect(
    <Output
      namePolicy={createRustNamePolicy()}
      nameConflictResolver={rustNameConflictResolver}
    >
      <CrateDirectory name="app">
        <SourceFile path="lib.rs">
          <StructDeclaration name="app_error" pub refkey={errRef} />
          <hbr />
          <TypeAlias
            name="app_result"
            pub
            typeParameters={[{ name: "T", refkey: tRef }]}
            whereClause={[code`${tRef}: Send`]}
          >
            {code`Result<${tRef}, ${errRef}>`}
          </TypeAlias>
          <hbr />
          <ConstDeclaration name="max_size" pub type="usize">
            1024
          </ConstDeclaration>
          <hbr />
          <StaticDeclaration name="counter" pub mutable type="u64">
            0
          </StaticDeclaration>
          <hbr />
          <StaticDeclaration name="extern_flag" type="bool">
            {hasInit && "true"}
          </StaticDeclaration>
          <hbr />
          <InlineModule
            name="helpers"
            pub
            doc="Helper module."
            innerDoc="Internal helpers."
            attributes={[{ name: "cfg", args: "not(test)" }]}
            innerAttributes={[{ name: "allow", args: "dead_code" }]}
          >
            <FunctionDeclaration
              name="fail"
              pub
              refkey={helperRef}
              returnType={errRef}
            >
              <ConstDeclaration name="retries" type="u8" refkey={localConstRef}>
                3
              </ConstDeclaration>
              <hbr />
              {code`let _ = ${localConstRef};`}
              <hbr />
              {errRef}
            </FunctionDeclaration>
          </InlineModule>
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "Cargo.toml": `
      [package]
      name = "app"
      version = "0.1.0"
      edition = "2021"
    `,
    "src/lib.rs": `
      pub struct AppError;
      pub type AppResult<T>
      where
          T: Send,
      = Result<T, AppError>;
      pub const MAX_SIZE: usize = 1024;
      pub static mut COUNTER: u64 = 0;
      static EXTERN_FLAG: bool;
      /// Helper module.
      #[cfg(not(test))]
      pub mod helpers {
          //! Internal helpers.

          #![allow(dead_code)]

          use crate::AppError;

          pub fn fail() -> AppError {
              const RETRIES: u8 = 3;
              let _ = RETRIES;
              AppError
          }
      }
    `,
  });
});

it("wires TypeSlot symbol flow through ReferenceType, Field, Parameter, ConstDeclaration, and supports pattern bindings", () => {
  const { Wrapper } = createRustTestWrapper({
    namePolicy: createRustNamePolicy(),
  });
  const profileRef = refkey();
  const emailFieldRef = refkey();
  const userRef = refkey();
  const profileFieldRef = refkey();
  const aRef = refkey();
  const userParamRef = refkey();
  const defaultUserRef = refkey();

  expect(
    <Wrapper>
      <StructDeclaration name="profile" pub refkey={profileRef}>
        <List comma hardline enderPunctuation>
          <Field name="email" type="String" pub refkey={emailFieldRef} />
        </List>
      </StructDeclaration>
      <hbr />
      <StructDeclaration name="user" pub refkey={userRef}>
        <List comma hardline enderPunctuation>
          <Field
            name="profile"
            type={profileRef}
            pub
            refkey={profileFieldRef}
          />
        </List>
      </StructDeclaration>
      <hbr />
      <ConstDeclaration
        name="default_user"
        type={userRef}
        refkey={defaultUserRef}
      >
        unimplemented!()
      </ConstDeclaration>
      <hbr />
      <FunctionDeclaration
        name="inspect_user"
        typeParameters={[{ lifetime: "'a", refkey: aRef }]}
        parameters={[
          {
            name: "user",
            type: <ReferenceType lifetime={aRef} mutable type={userRef} />,
            refkey: userParamRef,
          },
          {
            name: "coords",
            pattern: "(x, y)",
            type: "(i32, i32)",
          },
        ]}
        returnType={<ReferenceType lifetime={aRef} type="str" />}
      >
        {code`let _ = (${memberRefkey(defaultUserRef, profileFieldRef, emailFieldRef)}, x, y);`}
        <hbr />
        {code`&${memberRefkey(userParamRef, profileFieldRef, emailFieldRef)}`}
      </FunctionDeclaration>
    </Wrapper>,
  ).toRenderTo(`
    pub struct Profile {
        pub email: String,
    }
    pub struct User {
        pub profile: Profile,
    }
    const DEFAULT_USER: User = unimplemented!();
    fn inspect_user<'a>(user: &'a mut User, (x, y): (i32, i32)) -> &'a str {
        let _ = (DEFAULT_USER.profile.email, x, y);
        &user.profile.email
    }
  `);
});

it("supports stc wrappers and rustfmt WhereClause predicates", () => {
  const { Wrapper } = createRustTestWrapper();

  expect(
    <Wrapper>
      {stc.DocComment().children("STC struct")}
      <hbr />
      {stc.StructDeclaration({ name: "Point", pub: true }).children(
        <List comma hardline enderPunctuation>
          {stc.Field({
            name: "x",
            type: stc.ReferenceType({ type: "f64", mutable: true }),
            pub: true,
          })}
        </List>,
      )}
      <hbr />
      <WhereClause predicates={["T: Clone", "U: Debug"]} />
    </Wrapper>,
  ).toRenderTo(`
    /// STC struct
    pub struct Point {
        pub x: &mut f64,
    }
    where
        T: Clone,
        U: Debug,
  `);
});

it("registers unit and tuple StructDeclarations in values namespace (hasValueConstructor) unlike braced structs", () => {
  const { Wrapper } = createRustTestWrapper({
    nameConflictResolver: rustNameConflictResolver,
  });

  expect(
    <Wrapper>
      <StructDeclaration name="UnitItem" />
      <hbr />
      <FunctionDeclaration name="UnitItem" />
      <hbr />
      <StructDeclaration name="TupleItem" tuple={["i32"]} />
      <hbr />
      <FunctionDeclaration name="TupleItem" />
      <hbr />
      <StructDeclaration name="BracedItem" kind="struct" />
      <hbr />
      <FunctionDeclaration name="BracedItem" />
    </Wrapper>,
  ).toRenderTo(`
    struct UnitItem;
    fn UnitItem_2() {}
    struct TupleItem(i32);
    fn TupleItem_2() {}
    struct BracedItem {}
    fn BracedItem() {}
  `);
});

it("resolves TypeAlias associated calls (Alias::new) and field accesses through alias-typed parameters", () => {
  const { Wrapper } = createRustTestWrapper({
    namePolicy: createRustNamePolicy(),
  });
  const userRef = refkey();
  const aliasRef = refkey();
  const nameFieldRef = refkey();
  const newFnRef = refkey();
  const paramRef = refkey();

  expect(
    <Wrapper>
      <StructDeclaration name="user" pub refkey={userRef}>
        <List comma hardline enderPunctuation>
          <Field name="name" type="String" pub refkey={nameFieldRef} />
        </List>
      </StructDeclaration>
      <hbr />
      <ImplBlock type={userRef}>
        <FunctionDeclaration
          name="new"
          pub
          refkey={newFnRef}
          parameters={[{ name: "name", type: "String" }]}
          returnType="Self"
        >
          Self {"{ name }"}
        </FunctionDeclaration>
      </ImplBlock>
      <hbr />
      <TypeAlias name="account" pub refkey={aliasRef}>
        {userRef}
      </TypeAlias>
      <hbr />
      <FunctionDeclaration
        name="demo"
        parameters={[
          {
            name: "acct",
            type: <ReferenceType type={aliasRef} />,
            refkey: paramRef,
          },
        ]}
        returnType="&str"
      >
        {code`let _ = ${memberRefkey(aliasRef, newFnRef)}(String::new());`}
        <hbr />
        {code`let _ = ${memberRefkey(aliasRef, "new")}(String::new());`}
        <hbr />
        {code`&${memberRefkey(paramRef, nameFieldRef)}`}
      </FunctionDeclaration>
    </Wrapper>,
  ).toRenderTo(`
    pub struct User {
        pub name: String,
    }
    impl User {
        pub fn new(name: String) -> Self {
            Self { name }
        }
    }
    pub type Account = User;
    fn demo(acct: &Account) -> &str {
        let _ = Account::new(String::new());
        let _ = Account::new(String::new());
        &acct.name
    }
  `);
});

it("handles global-path bounds lists, composed code bounds, and reactive descriptor mutations", () => {
  const iteratorRef = refkey();
  const tParam = shallowReactive<{ name: string; bounds?: TypeBoundInput }>({
    name: "T",
    bounds: ["::core::fmt::Debug", "Send"],
  });
  const uParam = shallowReactive<{ name: string; bounds?: TypeBoundInput }>({
    name: "U",
    bounds: [code`${iteratorRef}<Item = String>`],
  });

  const tree = renderTree(
    <Output>
      <SourceFile path="lib.rs">
        <TraitDeclaration name="Iterator" pub refkey={iteratorRef} />
        <hbr />
        <FunctionDeclaration name="process" typeParameters={[tParam, uParam]} />
      </SourceFile>
    </Output>,
  );

  expect(printTree(tree, { tabWidth: 4 })).toBe(d`
    pub trait Iterator {}
    fn process<T: ::core::fmt::Debug + Send, U: Iterator<Item = String>>() {}
  `);

  // Mutate stable descriptor in place without replacing the array
  tParam.bounds = "Sync";

  expect(printTree(tree, { tabWidth: 4 })).toBe(d`
    pub trait Iterator {}
    fn process<T: Sync, U: Iterator<Item = String>>() {}
  `);
});

it("keeps empty {} intact on long struct headers, formats wrapped trait supertraits/braces like rustfmt, and skips falsy Declaration doc", () => {
  const showDoc = false;

  expect(
    <Output>
      <SourceFile path="lib.rs" printWidth={100}>
        <List>
          <StructDeclaration
            name="VeryLongStructNameThatExceedsOneHundredCharactersAllByItselfSoWeCanSeeEmptyBraces0123456789"
            pub
            kind="struct"
          />
          <TraitDeclaration
            name="ShortTrait"
            pub
            supertraits={["Send", "Sync", "Clone", "Debug"]}
          />
          <TraitDeclaration
            name="MediumLongTraitNameThatWrapsSupertraitsOntoOneLine"
            pub
            supertraits={["Send", "Sync", "Clone", "Debug", "PartialEq"]}
          />
          <TraitDeclaration
            name="SuperLongBoundsTrait"
            pub
            supertraits={[
              "VeryLongSupertraitOne",
              "VeryLongSupertraitTwo",
              "VeryLongSupertraitThree",
              "VeryLongSupertraitFour",
              "VeryLongSupertraitFive",
            ]}
          />
          <TraitDeclaration
            name="SuperLongBoundsTraitWithMethod"
            pub
            supertraits={[
              "VeryLongSupertraitOne",
              "VeryLongSupertraitTwo",
              "VeryLongSupertraitThree",
              "VeryLongSupertraitFour",
              "VeryLongSupertraitFive",
            ]}
          >
            <FunctionDeclaration name="f" receiver="&self" />
          </TraitDeclaration>
          <TraitDeclaration
            name="TraitWithWhere"
            pub
            supertraits={["Send", "Sync"]}
            whereClause="Self: Sized"
          />
          <Declaration
            name="NoDocBlankLine"
            nameKind="struct"
            pub
            doc={showDoc && <DocComment>Hidden</DocComment>}
          >
            struct NoDocBlankLine;
          </Declaration>
          <Declaration
            name="EmptyShowDoc"
            nameKind="struct"
            pub
            doc={
              <Show when={showDoc}>
                <DocComment>Hidden</DocComment>
              </Show>
            }
          >
            struct EmptyShowDoc;
          </Declaration>
          <Declaration name="EmptyStringDoc" nameKind="struct" pub doc="">
            struct EmptyStringDoc;
          </Declaration>
        </List>
      </SourceFile>
    </Output>,
  ).toRenderTo(d`
    pub struct VeryLongStructNameThatExceedsOneHundredCharactersAllByItselfSoWeCanSeeEmptyBraces0123456789 {}
    pub trait ShortTrait: Send + Sync + Clone + Debug {}
    pub trait MediumLongTraitNameThatWrapsSupertraitsOntoOneLine:
        Send + Sync + Clone + Debug + PartialEq
    {
    }
    pub trait SuperLongBoundsTrait:
        VeryLongSupertraitOne
        + VeryLongSupertraitTwo
        + VeryLongSupertraitThree
        + VeryLongSupertraitFour
        + VeryLongSupertraitFive
    {
    }
    pub trait SuperLongBoundsTraitWithMethod:
        VeryLongSupertraitOne
        + VeryLongSupertraitTwo
        + VeryLongSupertraitThree
        + VeryLongSupertraitFour
        + VeryLongSupertraitFive
    {
        fn f(&self);
    }
    pub trait TraitWithWhere: Send + Sync
    where
        Self: Sized,
    {
    }
    pub struct NoDocBlankLine;
    pub struct EmptyShowDoc;
    pub struct EmptyStringDoc;
  `);

  const showReactiveDoc = ref(false);
  const structRef = refkey();
  const reactiveTree = renderTree(
    <Output>
      <SourceFile path="lib.rs">
        <StructDeclaration name="Bag" pub refkey={structRef}>
          <MemberDeclaration
            name="value"
            nameKind="field"
            pub
            doc={
              <Show when={showReactiveDoc.value}>
                <DocComment>Reactive field doc.</DocComment>
              </Show>
            }
          >
            <MemberName />: u32,
          </MemberDeclaration>
        </StructDeclaration>
      </SourceFile>
    </Output>,
  );

  expect(printTree(reactiveTree, { tabWidth: 4 })).toBe(d`
    pub struct Bag {
        pub value: u32,
    }
  `);

  showReactiveDoc.value = true;
  expect(printTree(reactiveTree, { tabWidth: 4 })).toBe(d`
    pub struct Bag {
        /// Reactive field doc.
        pub value: u32,
    }
  `);
});
