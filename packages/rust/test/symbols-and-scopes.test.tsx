import {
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
  createImplScope,
  createLexicalScope,
  createMemberScope,
  createMethodSymbol,
  createModuleScope,
  createParameterSymbol,
  createStaticSymbol,
  createStructSymbol,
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
  MemberScope,
  Name,
  NamedTypeSymbol,
  RustCrateScope,
  RustFunctionScope,
  RustImplScope,
  RustLexicalScope,
  RustMemberScope,
  RustModuleScope,
  rustNameConflictResolver,
  RustOutputSymbol,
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
});

it("keeps RustFunctionScope as a lexical scope so parameter references resolve", () => {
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
          const local = createVariableSymbol("result", { refkeys: localRef });
          return (
            <>
              fn greet&lt;{typeParam.name}&gt;({param.name}: {typeParamRef})
              {" {"}
              <hbr />
              {"    "}let {local.name} = {paramRef};
              <hbr />
              {"    "}
              {localRef}
              <hbr />
              {"}"}
            </>
          );
        }}
      </Scope>
    );
  }

  expect(
    <Output>
      <SourceFile path="lib.rs">
        <FunctionDemo />
      </SourceFile>
    </Output>,
  ).toRenderTo(`
    fn greet<T>(input: T) {
        let result = input;
        result
    }
  `);

  expect(capturedFnScope).toBeInstanceOf(RustFunctionScope);
  expect(capturedFnScope!.isMemberScope).toBe(false);
  expect(capturedFnScope!.ownerSymbol).toBeUndefined();
});

it("creates all symbol kinds in their expected declaration and member spaces", () => {
  const binder = createOutputBinder();
  let verified = false;

  function CheckFactories() {
    const crateScope = useRustCrateScope();
    expect(crateScope).toBeInstanceOf(RustCrateScope);
    return (
      <SourceFile path="lib.rs">
        {() => {
          const modScope = useRustModuleScope();
          expect(modScope).toBeInstanceOf(RustModuleScope);
          expect(useRustScope()).toBe(modScope);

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
          expect(implScope).toBeInstanceOf(RustImplScope);
          expect(implScope).toBeInstanceOf(RustMemberScope);
          expect(implScope.isMemberScope).toBe(true);
          expect(RustImplScope.declarationSpaces).toEqual([]);
          expect(traitScope).toBeInstanceOf(RustTraitScope);
          expect(traitScope.isMemberScope).toBe(true);
          expect(RustTraitScope.declarationSpaces).toEqual([]);

          return (
            <>
              <MemberScope ownerSymbol={structSym}>
                {() => {
                  const field = createFieldSymbol("name", { pub: true });
                  const tp = createTypeParameterSymbol("T");
                  expect(structSym.fields.has(field)).toBe(true);
                  expect(field.isInstanceMemberSymbol).toBe(true);
                  expect(structSym.typeParameters.has(tp)).toBe(true);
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
                  const method = createMethodSymbol("greet", {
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
              <LexicalScope>
                {() => {
                  const local = createVariableSymbol("tmp");
                  const lex = useRustScope() as RustLexicalScope;
                  expect(lex.localVariables.has(local)).toBe(true);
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
    <Output>
      <CrateDirectory name="demo">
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
      createSymbol(RustOutputSymbol, "S", undefined, { binder }),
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
    isParameterDescriptor({ name: "buf", mutable: true, refType: "&mut" }),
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
