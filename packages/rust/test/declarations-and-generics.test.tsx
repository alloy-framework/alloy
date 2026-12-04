import { code, List, memberRefkey, Output, refkey } from "@alloy-js/core";
import { expect, it } from "vitest";

import * as stc from "../src/components/stc/index.js";
import {
  AssociatedType,
  Attribute,
  ConstDeclaration,
  CrateDirectory,
  createRustNamePolicy,
  EnumDeclaration,
  EnumVariant,
  Field,
  FunctionDeclaration,
  InlineModule,
  SourceFile,
  StaticDeclaration,
  StructDeclaration,
  TraitDeclaration,
  TypeAlias,
  WhereClause,
} from "../src/index.js";
import { createRustTestWrapper } from "../testing/index.js";

it("renders named, tuple, and unit structs with generics ordered lifetimes-first", () => {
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
        attributes={[<Attribute name="repr" args="C" />]}
        typeParameters={[
          { name: "T", constraint: "Clone", refkey: tRef },
          { lifetime: "a", refkey: aRef },
          { name: "N", constType: "usize", default: "16", refkey: nRef },
        ]}
        whereClause={code`${tRef}: Send`}
      >
        <List>
          <Field
            name="slice"
            type={code`&${aRef} [${tRef}; ${nRef}]`}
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
        tuple
        typeParameters={["T"]}
        types={["pub T"]}
        whereClause="T: Default"
      />
      <hbr />
      <StructDeclaration name="marker" pub unit />
    </Wrapper>,
  ).toRenderTo(`
    /// Buffered slice wrapper.
    #[derive(Debug, Clone)]
    #[repr(C)]
    pub struct DataBuffer<'a, T: Clone, const N: usize = 16> where T: Send {
        /// Borrowed array slice.
        pub slice: &'a [T; N],
        pub(crate) r#type: u8,
    }
    pub struct Wrapper<T>(pub T) where T: Default;
    pub struct Marker;
  `);
});

it("renders enums with unit, tuple, and struct variants and resolves memberRefkey()", () => {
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
        typeParameters={[{ name: "T", refkey: tRef }]}
        whereClause={code`${tRef}: Clone`}
      >
        <List>
          <EnumVariant name="quit" refkey={quitRef} />
          <EnumVariant name="code" discriminant="42" />
          <EnumVariant
            name="payload"
            refkey={payloadRef}
            fields={[tRef, "u32"]}
          />
          <EnumVariant name="move_to" kind="struct">
            <List>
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
    pub enum Event<T> where T: Clone {
        Quit,
        Code = 42,
        Payload(T, u32),
        MoveTo {
            x: i32,
            y: T,
        },
    }
    const DEFAULT_TAG: Event<()> = Event::Quit;
  `);
});

it("renders traits with supertraits, unsafe, type params, associated items, and abstract vs default methods", () => {
  const { Wrapper } = createRustTestWrapper({
    namePolicy: createRustNamePolicy(),
  });
  const kRef = refkey();
  const itemRef = refkey();

  expect(
    <Wrapper>
      <TraitDeclaration
        name="repository"
        pub
        unsafe
        doc="Storage repository."
        typeParameters={[{ name: "K", refkey: kRef }]}
        supertraits={["Send", "Sync"]}
        whereClause={code`${kRef}: Eq`}
      >
        <List>
          <AssociatedType name="item" constraint="Clone" refkey={itemRef} />
          <ConstDeclaration name="max_batch" type="usize" />
          <FunctionDeclaration
            name="get"
            parameters={[{ name: "key", type: kRef, refType: "&" }]}
            returnType="Option<Self::Item>"
          />
          <FunctionDeclaration name="is_empty" returnType="bool">
            false
          </FunctionDeclaration>
        </List>
      </TraitDeclaration>
    </Wrapper>,
  ).toRenderTo(`
    /// Storage repository.
    pub unsafe trait Repository<K>: Send + Sync where K: Eq {
        type Item: Clone;
        const MAX_BATCH: usize;
        fn get(&self, key: &K) -> Option<Self::Item>;
        fn is_empty(&self) -> bool {
            false
        }
    }
  `);
});

it("renders const, static, generic type alias, and inline modules with cross-module imports", () => {
  const errRef = refkey();
  const tRef = refkey();
  const helperRef = refkey();

  expect(
    <Output namePolicy={createRustNamePolicy()}>
      <CrateDirectory name="app">
        <SourceFile path="lib.rs">
          <StructDeclaration name="app_error" pub refkey={errRef} unit />
          <hbr />
          <TypeAlias
            name="app_result"
            pub
            typeParameters={[{ name: "T", refkey: tRef }]}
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
          <InlineModule
            name="helpers"
            pub
            attributes={[<Attribute name="allow" args="dead_code" />]}
          >
            <FunctionDeclaration
              name="fail"
              pub
              refkey={helperRef}
              returnType={errRef}
            >
              {errRef}
            </FunctionDeclaration>
          </InlineModule>
        </SourceFile>
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "lib.rs": `
      pub struct AppError;
      pub type AppResult<T> = Result<T, AppError>;
      pub const MAX_SIZE: usize = 1024;
      pub static mut COUNTER: u64 = 0;
      #[allow(dead_code)]
      pub mod helpers {
          use crate::AppError;

          pub fn fail() -> AppError {
              AppError
          }
      }
    `,
  });
});

it("supports stc wrappers and structured WhereClause predicates", () => {
  const { Wrapper } = createRustTestWrapper();

  expect(
    <Wrapper>
      {stc.DocComment().children("STC struct")}
      <hbr />
      {stc
        .StructDeclaration({ name: "Point", pub: true })
        .children(stc.Field({ name: "x", type: "f64", pub: true }))}
      <hbr />
      <WhereClause predicates={["T: Clone", "U: Debug"]} />
    </Wrapper>,
  ).toRenderTo(`
    /// STC struct
    pub struct Point {
        pub x: f64,
    }
    where T: Clone, U: Debug
  `);
});
