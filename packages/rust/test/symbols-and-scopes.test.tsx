import {
  Block,
  code,
  createOutputBinder,
  createScope,
  createSymbol,
  Output,
  printTree,
  ref,
  refkey,
  renderTree,
  Scope,
  Show,
} from "@alloy-js/core";
import { d } from "@alloy-js/core/testing";
import { expect, it } from "vitest";

import {
  CrateDirectory,
  createAssociatedTypeSymbol,
  createConstSymbol,
  createCrateScope,
  createEnumSymbol,
  createFieldSymbol,
  createFunctionScope,
  createFunctionSymbol,
  createGenericScope,
  createImplScope,
  createLexicalScope,
  createMemberScope,
  createMethodSymbol,
  createModuleScope,
  createParameterSymbol,
  createStaticSymbol,
  createStructSymbol,
  createTraitImplScope,
  createTraitScope,
  createTraitSymbol,
  createTypeAliasSymbol,
  createTypeParameterSymbol,
  createVariableSymbol,
  createVariantSymbol,
  Declaration,
  FunctionSymbol,
  isParameterDescriptor,
  LexicalScope,
  MemberDeclaration,
  MemberName,
  MemberScope,
  Name,
  NamedTypeSymbol,
  RustCrateScope,
  RustFunctionScope,
  RustGenericScope,
  RustImplScope,
  RustLexicalScope,
  RustMemberScope,
  RustModuleScope,
  rustNameConflictResolver,
  RustOutputSymbol,
  RustTraitImplScope,
  RustTraitScope,
  SourceFile,
  useRustCrateScope,
  useRustModuleScope,
  useRustScope,
} from "../src/index.js";

it("tracks reactive Rust properties and syncs them to symbol copies", () => {
  const binder = createOutputBinder();
  const crate = createCrateScope("demo", "0.1.0", { binder });

  const structSym = createSymbol(
    NamedTypeSymbol,
    "User",
    crate.types,
    "struct",
    {
      binder,
      visibility: "pub",
      symbolKind: "struct",
    },
  );
  const structCopy = structSym.copy();
  expect(structCopy).toBeInstanceOf(NamedTypeSymbol);
  expect(structCopy.typeKind).toBe("struct");
  expect(structCopy.visibility).toBe("pub");

  structSym.visibility = "pub(crate)";
  structSym.typeKind = "enum";
  expect(structCopy.visibility).toBe("pub(crate)");
  expect(structCopy.typeKind).toBe("enum");

  const fnSym = createSymbol(FunctionSymbol, "run", crate.values, {
    binder,
    isAsync: true,
    isUnsafe: false,
    receiverType: "&self",
    symbolKind: "method",
  });
  expect(fnSym.isInstanceMemberSymbol).toBe(true);
  const fnCopy = fnSym.copy();
  expect(fnCopy).toBeInstanceOf(FunctionSymbol);
  expect(fnCopy.isAsync).toBe(true);
  expect(fnCopy.receiverType).toBe("&self");

  fnSym.receiverType = undefined;
  fnSym.isUnsafe = true;
  expect(fnSym.isInstanceMemberSymbol).toBe(false);
  expect(fnCopy.receiverType).toBeUndefined();
  expect(fnCopy.isUnsafe).toBe(true);

  // Base RustOutputSymbol does not declare memberSpaces (only NamedTypeSymbol does)
  expect(RustOutputSymbol.memberSpaces).toEqual([]);
  expect(NamedTypeSymbol.memberSpaces).toEqual([
    "fields",
    "members",
    "associated-types",
  ]);
});

it("keeps RustFunctionScope as a lexical types/values scope and deconflicts parameter vs local collisions", () => {
  const paramRef = refkey();
  const typeParamRef = refkey();
  const localRef = refkey();
  let capturedFnScope: RustFunctionScope | undefined;

  function FunctionDemo() {
    const fnScope = createFunctionScope("greet");
    capturedFnScope = fnScope;

    return (
      <Scope value={fnScope}>
        {() => {
          const typeParam = createTypeParameterSymbol("T", {
            refkeys: typeParamRef,
          });
          const param = createParameterSymbol("input", { refkeys: paramRef });
          // Local variable with the same name shares `values` namespace -> deconflicted
          const local = createVariableSymbol("input", { refkeys: localRef });
          return (
            <>
              fn greet&lt;{typeParam.name}&gt;({param.name}: {typeParamRef})
              {" {"}
              <hbr />
              {"    "}let {local.name} = {paramRef};
              <hbr />
              {"    "}({paramRef}, {localRef})
              <hbr />
              {"}"}
            </>
          );
        }}
      </Scope>
    );
  }

  expect(
    <Output nameConflictResolver={rustNameConflictResolver}>
      <SourceFile path="lib.rs">
        <FunctionDemo />
      </SourceFile>
    </Output>,
  ).toRenderTo(`
    fn greet<T>(input: T) {
        let input_2 = input;
        (input, input_2)
    }
  `);

  expect(capturedFnScope).toBeInstanceOf(RustFunctionScope);
  expect(capturedFnScope!.isMemberScope).toBe(false);
  expect(capturedFnScope!.ownerSymbol).toBeUndefined();
  expect(RustLexicalScope.declarationSpaces).toEqual(["types", "values"]);
  expect(RustFunctionScope.declarationSpaces).toEqual(["types", "values"]);
});

it("creates all symbol kinds in their expected declaration and member spaces including local items and trait impls", () => {
  const binder = createOutputBinder();
  let verified = false;

  function CheckFactories() {
    const crateScope = useRustCrateScope();
    expect(crateScope).toBeInstanceOf(RustCrateScope);
    return (
      <SourceFile path="lib.rs">
        {() => {
          // lib.rs shares the crate root scope directly
          const modScope = useRustModuleScope();
          expect(modScope).toBe(crateScope);
          expect(useRustScope()).toBe(crateScope);

          const structSym = createStructSymbol("User", { pub: true });
          const enumSym = createEnumSymbol("Role", { pub: "crate" });
          const traitSym = createTraitSymbol("Displayable", { pub: true });
          const aliasSym = createTypeAliasSymbol("UserId", { pub: "super" });
          const fnSym = createFunctionSymbol("create_user", {
            pub: true,
            isAsync: true,
          });
          const constSym = createConstSymbol("MAX_USERS", { pub: true });
          const staticSym = createStaticSymbol("INSTANCE", { pub: "crate" });

          expect(structSym.visibility).toBe("pub");
          expect(enumSym.visibility).toBe("pub(crate)");
          expect(aliasSym.visibility).toBe("pub(super)");
          expect(fnSym.isAsync).toBe(true);
          expect(constSym.isConst).toBe(true);
          expect(staticSym.symbolKind).toBe("static");

          expect(modScope.types.has(structSym)).toBe(true);
          expect(modScope.types.has(enumSym)).toBe(true);
          expect(modScope.types.has(traitSym)).toBe(true);
          expect(modScope.types.has(aliasSym)).toBe(true);
          expect(modScope.values.has(fnSym)).toBe(true);
          expect(modScope.values.has(constSym)).toBe(true);
          expect(modScope.values.has(staticSym)).toBe(true);

          const implScope = createImplScope(structSym, modScope);
          const traitScope = createTraitScope(traitSym, modScope);
          const genericScope = createGenericScope("User generics", modScope);
          const traitImplA = createTraitImplScope(structSym, modScope, {
            traitSymbol: traitSym,
          });
          const traitImplB = createTraitImplScope(structSym, modScope);
          expect(implScope).toBeInstanceOf(RustImplScope);
          expect(implScope).toBeInstanceOf(RustMemberScope);
          expect(implScope.isMemberScope).toBe(true);
          expect(RustImplScope.declarationSpaces).toEqual([]);
          expect(traitScope).toBeInstanceOf(RustTraitScope);
          expect(traitScope.isMemberScope).toBe(true);
          expect(genericScope).toBeInstanceOf(RustGenericScope);
          expect(traitImplA).toBeInstanceOf(RustTraitImplScope);

          return (
            <>
              <Scope value={genericScope}>
                {() => {
                  const tp = createTypeParameterSymbol("T");
                  expect(genericScope.types.has(tp)).toBe(true);
                  return null;
                }}
              </Scope>
              <MemberScope ownerSymbol={structSym}>
                {() => {
                  const field = createFieldSymbol("name", { pub: true });
                  expect(structSym.fields.has(field)).toBe(true);
                  expect(field.isInstanceMemberSymbol).toBe(true);
                  return null;
                }}
              </MemberScope>
              <MemberScope ownerSymbol={enumSym}>
                {() => {
                  const variant = createVariantSymbol("Admin");
                  expect(enumSym.members.has(variant)).toBe(true);
                  expect(variant.isInstanceMemberSymbol).toBe(false);
                  return null;
                }}
              </MemberScope>
              <MemberScope value={implScope}>
                {() => {
                  const method = createMethodSymbol("fmt", {
                    pub: true,
                    receiverType: "&self",
                  });
                  const assocType = createAssociatedTypeSymbol("Item");
                  const assocConst = createConstSymbol("DEFAULT_AGE", {
                    pub: true,
                  });
                  expect(structSym.members.has(method)).toBe(true);
                  expect(method.isInstanceMemberSymbol).toBe(true);
                  expect(structSym.associatedTypes.has(assocType)).toBe(true);
                  expect(structSym.members.has(assocConst)).toBe(true);
                  return null;
                }}
              </MemberScope>
              {/* Multiple trait impl blocks with `fmt` do not collide with inherent `fmt` */}
              <Scope value={traitImplA}>
                {() => {
                  const mA = createMethodSymbol("fmt", {
                    receiverType: "&self",
                  });
                  const atA = createAssociatedTypeSymbol("Output");
                  expect(mA.name).toBe("fmt");
                  expect(traitImplA.values.has(mA)).toBe(true);
                  expect(traitImplA.types.has(atA)).toBe(true);
                  return null;
                }}
              </Scope>
              <Scope value={traitImplB}>
                {() => {
                  const mB = createMethodSymbol("fmt", {
                    receiverType: "&self",
                  });
                  expect(mB.name).toBe("fmt");
                  expect(traitImplB.values.has(mB)).toBe(true);
                  return null;
                }}
              </Scope>
              <LexicalScope>
                {() => {
                  const local = createVariableSymbol("tmp");
                  const localStruct = createStructSymbol("LocalHelper");
                  const localFn = createFunctionSymbol("helper");
                  const localConst = createConstSymbol("LIMIT");
                  const lex = useRustScope() as RustLexicalScope;
                  expect(lex.values.has(local)).toBe(true);
                  expect(lex.types.has(localStruct)).toBe(true);
                  expect(lex.values.has(localFn)).toBe(true);
                  expect(lex.values.has(localConst)).toBe(true);
                  verified = true;
                  return null;
                }}
              </LexicalScope>
            </>
          );
        }}
      </SourceFile>
    );
  }

  expect(
    <Output nameConflictResolver={rustNameConflictResolver}>
      <CrateDirectory name="demo" srcDir={null} includeCargoToml={false}>
        <CheckFactories />
      </CrateDirectory>
    </Output>,
  ).toRenderTo({
    "lib.rs": "",
  });

  expect(verified).toBe(true);
  expect(
    createScope(RustModuleScope, "m", undefined, { binder }),
  ).toBeInstanceOf(RustModuleScope);
  expect(
    createMemberScope(
      createSymbol(NamedTypeSymbol, "S", undefined, "struct", { binder }),
      undefined,
      { binder },
    ),
  ).toBeInstanceOf(RustMemberScope);
  expect(createLexicalScope("block", undefined, { binder })).toBeInstanceOf(
    RustLexicalScope,
  );
  expect(createModuleScope("sub", undefined, { binder })).toBeInstanceOf(
    RustModuleScope,
  );
});

it("validates ParameterDescriptor values with isParameterDescriptor", () => {
  expect(isParameterDescriptor({ name: "x", type: "i32" })).toBe(true);
  expect(
    isParameterDescriptor({ name: "buf", mutable: true, pattern: "(a, b)" }),
  ).toBe(true);
  expect(isParameterDescriptor({ type: "i32" })).toBe(false);
  expect(isParameterDescriptor(null)).toBe(false);
  expect(isParameterDescriptor("x")).toBe(false);
});

it("throws when symbol factories are called in incompatible scopes", () => {
  expect(() => {
    expect(
      <Output>
        <SourceFile path="lib.rs">
          <Declaration name="S" nameKind="struct">
            {() => {
              createParameterSymbol("x");
              return <Name />;
            }}
          </Declaration>
        </SourceFile>
      </Output>,
    ).toRenderTo("");
  }).toThrow(/function scope/i);
});

it("keeps struct field names separate from getter methods of the same name", () => {
  let fieldName: string | undefined;
  let methodName: string | undefined;

  function StructWithGetter() {
    const userSym = createStructSymbol("User", { pub: true });
    const implScope = createImplScope(userSym);
    return (
      <>
        <MemberScope ownerSymbol={userSym}>
          {() => {
            const field = createFieldSymbol("name");
            fieldName = field.name;
            return null;
          }}
        </MemberScope>
        <MemberScope value={implScope}>
          {() => {
            const getter = createMethodSymbol("name", {
              pub: true,
              receiverType: "&self",
            });
            methodName = getter.name;
            return null;
          }}
        </MemberScope>
      </>
    );
  }

  expect(
    <Output nameConflictResolver={rustNameConflictResolver}>
      <SourceFile path="lib.rs">
        <StructWithGetter />
      </SourceFile>
    </Output>,
  ).toRenderTo("");

  expect(fieldName).toBe("name");
  expect(methodName).toBe("name");
});

it("renders doc and attributes in canonical Rust order before pub on Declaration and MemberDeclaration", () => {
  function Demo() {
    const structSym = createStructSymbol("User", { pub: true });
    return (
      <Declaration
        symbol={structSym}
        doc={code`/// Represents a ${<Name />}.`}
        attributes={[code`#[derive(Debug, Clone)]`]}
      >
        struct <Name />{" "}
        <Block>
          <MemberScope ownerSymbol={structSym}>
            <MemberDeclaration
              name="id"
              nameKind="field"
              pub
              doc={code`/// Identifier field ${<MemberName />}.`}
              attributes={[code`#[serde(rename = "user_id")]`]}
            >
              <MemberName />: u64,
            </MemberDeclaration>
          </MemberScope>
        </Block>
      </Declaration>
    );
  }

  expect(
    <Output>
      <SourceFile path="lib.rs">
        <Demo />
      </SourceFile>
    </Output>,
  ).toRenderTo(d`
    /// Represents a User.
    #[derive(Debug, Clone)]
    pub struct User {
        /// Identifier field id.
        #[serde(rename = "user_id")]
        pub id: u64,
    }
  `);
});

it("cleans up inline Declaration symbols on unmount so survivors reclaim plain names", () => {
  const showFirst = ref(true);

  const tree = renderTree(
    <Output nameConflictResolver={rustNameConflictResolver}>
      <SourceFile path="lib.rs">
        <Show when={showFirst.value}>
          <Declaration name="Foo" nameKind="struct">
            struct <Name />;
          </Declaration>
          <hbr />
        </Show>
        <Declaration name="Foo" nameKind="struct">
          struct <Name />;
        </Declaration>
      </SourceFile>
    </Output>,
  );

  expect(printTree(tree)).toBe(d`
    struct Foo;
    struct Foo_2;
  `);

  showFirst.value = false;

  expect(printTree(tree)).toBe(d`
    struct Foo;
  `);
});
