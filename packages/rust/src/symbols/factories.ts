import {
  createSymbol,
  useBinder,
  type Namekey,
  type NamePolicyGetter,
} from "@alloy-js/core";

import {
  applyVisibility,
  toRustVisibility,
  type RustVisibilityProps,
} from "../components/visibility.jsx";
import { useRustNamePolicy, type RustElements } from "../name-policy.js";
import { useRustScope } from "../scopes/contexts.js";
import { RustFunctionScope } from "../scopes/rust-function-scope.js";
import { RustGenericScope } from "../scopes/rust-generic-scope.js";
import { RustImplScope } from "../scopes/rust-impl-scope.js";
import { RustLexicalScope } from "../scopes/rust-lexical-scope.js";
import { RustModuleScope } from "../scopes/rust-module-scope.js";
import { RustTraitImplScope } from "../scopes/rust-trait-impl-scope.js";
import { RustTraitScope } from "../scopes/rust-trait-scope.js";
import {
  FunctionSymbol,
  type FunctionSymbolOptions,
} from "./function-symbol.js";
import {
  NamedTypeSymbol,
  type NamedTypeSymbolOptions,
} from "./named-type-symbol.js";
import {
  RustOutputSymbol,
  type RustOutputSymbolOptions,
} from "./rust-output-symbol.js";

/**
 * Common options accepted by Rust symbol factories, allowing either a raw
 * `visibility` string or the shorthand `pub` prop (including reactive `Refkey`s).
 */
export interface RustSymbolFactoryOptions
  extends RustOutputSymbolOptions, RustVisibilityProps {}

/**
 * Options accepted by named-type symbol factories (`struct`, `enum`, `trait`,
 * `type-alias`).
 */
export interface NamedTypeSymbolFactoryOptions
  extends NamedTypeSymbolOptions, RustVisibilityProps {}

/**
 * Options accepted by function and method symbol factories.
 */
export interface FunctionSymbolFactoryOptions
  extends FunctionSymbolOptions, RustVisibilityProps {}

/**
 * Create a struct {@link NamedTypeSymbol} in the enclosing crate, module, or
 * lexical scope. Unit and tuple structs (`hasValueConstructor: true`) are
 * registered in both `types` and `values` namespaces, matching Rust semantics.
 */
export function createStructSymbol(
  originalName: string | Namekey,
  options: NamedTypeSymbolFactoryOptions = {},
): NamedTypeSymbol {
  const scope = useTypeValueScope("struct");
  const { pub, ...symbolOptions } = options;
  const binder = symbolOptions.binder ?? scope.binder ?? useBinder();
  const targetSpaces = symbolOptions.hasValueConstructor
    ? [scope.types, scope.values]
    : scope.types;
  const sym = createSymbol(
    NamedTypeSymbol,
    originalName,
    targetSpaces,
    "struct",
    {
      ...withNamePolicy(symbolOptions, "struct"),
      binder,
      symbolKind: "struct",
      visibility: symbolOptions.visibility ?? toRustVisibility(pub),
    },
  );
  if (symbolOptions.visibility === undefined && pub !== undefined) {
    applyVisibility(sym, pub);
  }
  return sym;
}

/**
 * Create an enum {@link NamedTypeSymbol} in the enclosing crate or module's
 * `types` space.
 */
export function createEnumSymbol(
  originalName: string | Namekey,
  options: NamedTypeSymbolFactoryOptions = {},
): NamedTypeSymbol {
  const scope = useTypeValueScope("enum");
  const { pub, ...symbolOptions } = options;
  const binder = symbolOptions.binder ?? scope.binder ?? useBinder();
  const sym = createSymbol(NamedTypeSymbol, originalName, scope.types, "enum", {
    ...withNamePolicy(symbolOptions, "enum"),
    binder,
    symbolKind: "enum",
    visibility: symbolOptions.visibility ?? toRustVisibility(pub),
  });
  if (symbolOptions.visibility === undefined && pub !== undefined) {
    applyVisibility(sym, pub);
  }
  return sym;
}

/**
 * Create a trait {@link NamedTypeSymbol} in the enclosing crate or module's
 * `types` space.
 */
export function createTraitSymbol(
  originalName: string | Namekey,
  options: NamedTypeSymbolFactoryOptions = {},
): NamedTypeSymbol {
  const scope = useTypeValueScope("trait");
  const { pub, ...symbolOptions } = options;
  const binder = symbolOptions.binder ?? scope.binder ?? useBinder();
  const sym = createSymbol(
    NamedTypeSymbol,
    originalName,
    scope.types,
    "trait",
    {
      ...withNamePolicy(symbolOptions, "trait"),
      binder,
      symbolKind: "trait",
      visibility: symbolOptions.visibility ?? toRustVisibility(pub),
    },
  );
  if (symbolOptions.visibility === undefined && pub !== undefined) {
    applyVisibility(sym, pub);
  }
  return sym;
}

/**
 * Create a type alias {@link NamedTypeSymbol} in the enclosing crate or
 * module's `types` space.
 */
export function createTypeAliasSymbol(
  originalName: string | Namekey,
  options: NamedTypeSymbolFactoryOptions = {},
): NamedTypeSymbol {
  const scope = useTypeValueScope("type alias");
  const { pub, ...symbolOptions } = options;
  const binder = symbolOptions.binder ?? scope.binder ?? useBinder();
  const sym = createSymbol(
    NamedTypeSymbol,
    originalName,
    scope.types,
    "type-alias",
    {
      ...withNamePolicy(symbolOptions, "type-alias"),
      binder,
      symbolKind: "type-alias",
      visibility: symbolOptions.visibility ?? toRustVisibility(pub),
    },
  );
  if (symbolOptions.visibility === undefined && pub !== undefined) {
    applyVisibility(sym, pub);
  }
  return sym;
}

/**
 * Create a free function {@link FunctionSymbol} in the enclosing crate or
 * module's `values` space.
 */
export function createFunctionSymbol(
  originalName: string | Namekey,
  options: FunctionSymbolFactoryOptions = {},
): FunctionSymbol {
  const scope = useTypeValueScope("function");
  const { pub, ...symbolOptions } = options;
  const binder = symbolOptions.binder ?? scope.binder ?? useBinder();
  const sym = createSymbol(FunctionSymbol, originalName, scope.values, {
    ...withNamePolicy(symbolOptions, "function"),
    binder,
    symbolKind: "function",
    visibility: symbolOptions.visibility ?? toRustVisibility(pub),
  });
  if (symbolOptions.visibility === undefined && pub !== undefined) {
    applyVisibility(sym, pub);
  }
  return sym;
}

/**
 * Create a `const` {@link RustOutputSymbol} in the enclosing crate/module/lexical
 * `values` space, or as an associated constant in an `impl`, `trait`, or
 * `trait impl` scope.
 */
export function createConstSymbol(
  originalName: string | Namekey,
  options: RustSymbolFactoryOptions = {},
): RustOutputSymbol {
  const scope = useRustScope();
  const { pub, ...symbolOptions } = options;
  let targetSpace;
  if (
    scope instanceof RustModuleScope ||
    scope instanceof RustLexicalScope ||
    scope instanceof RustTraitImplScope
  ) {
    targetSpace = scope.values;
  } else if (
    scope instanceof RustImplScope ||
    scope instanceof RustTraitScope
  ) {
    targetSpace = scope.members;
  } else {
    throw new Error(
      "Can't create const symbol outside of a crate, module, lexical, impl, trait, or trait impl scope.",
    );
  }

  const binder = symbolOptions.binder ?? scope.binder ?? useBinder();
  const sym = createSymbol(RustOutputSymbol, originalName, targetSpace, {
    ...withNamePolicy(symbolOptions, "constant"),
    binder,
    symbolKind: "const",
    isConst: true,
    visibility: symbolOptions.visibility ?? toRustVisibility(pub),
  });
  if (symbolOptions.visibility === undefined && pub !== undefined) {
    applyVisibility(sym, pub);
  }
  return sym;
}

/**
 * Create a `static` {@link RustOutputSymbol} in the enclosing crate, module,
 * or lexical scope's `values` space.
 */
export function createStaticSymbol(
  originalName: string | Namekey,
  options: RustSymbolFactoryOptions = {},
): RustOutputSymbol {
  const scope = useTypeValueScope("static");
  const { pub, ...symbolOptions } = options;
  const binder = symbolOptions.binder ?? scope.binder ?? useBinder();
  const sym = createSymbol(RustOutputSymbol, originalName, scope.values, {
    ...withNamePolicy(symbolOptions, "constant"),
    binder,
    symbolKind: "static",
    visibility: symbolOptions.visibility ?? toRustVisibility(pub),
  });
  if (symbolOptions.visibility === undefined && pub !== undefined) {
    applyVisibility(sym, pub);
  }
  return sym;
}

/**
 * Create a method or associated function {@link FunctionSymbol} in the
 * enclosing `impl`, `trait`, or `trait impl` scope.
 */
export function createMethodSymbol(
  originalName: string | Namekey,
  options: FunctionSymbolFactoryOptions = {},
): FunctionSymbol {
  const scope = useRustScope();
  const targetSpace =
    scope instanceof RustImplScope || scope instanceof RustTraitScope
      ? scope.members
      : scope instanceof RustTraitImplScope
        ? scope.values
        : undefined;

  if (!targetSpace) {
    throw new Error(
      "Can't create method symbol outside of an impl, trait, or trait impl scope.",
    );
  }

  const { pub, ...symbolOptions } = options;
  const binder = symbolOptions.binder ?? scope.binder ?? useBinder();
  const sym = createSymbol(FunctionSymbol, originalName, targetSpace, {
    ...withNamePolicy(symbolOptions, "method"),
    binder,
    symbolKind: "method",
    visibility: symbolOptions.visibility ?? toRustVisibility(pub),
  });
  if (symbolOptions.visibility === undefined && pub !== undefined) {
    applyVisibility(sym, pub);
  }
  return sym;
}

/**
 * Create an associated type {@link RustOutputSymbol} in the enclosing `impl`,
 * `trait`, or `trait impl` scope.
 */
export function createAssociatedTypeSymbol(
  originalName: string | Namekey,
  options: RustSymbolFactoryOptions = {},
): RustOutputSymbol {
  const scope = useRustScope();
  const targetSpace =
    scope instanceof RustImplScope || scope instanceof RustTraitScope
      ? scope.associatedTypes
      : scope instanceof RustTraitImplScope
        ? scope.types
        : undefined;

  if (!targetSpace) {
    throw new Error(
      "Can't create associated type symbol outside of an impl, trait, or trait impl scope.",
    );
  }

  const { pub, ...symbolOptions } = options;
  const binder = symbolOptions.binder ?? scope.binder ?? useBinder();
  const sym = createSymbol(RustOutputSymbol, originalName, targetSpace, {
    ...withNamePolicy(symbolOptions, "type-alias"),
    binder,
    symbolKind: "associated-type",
    visibility: symbolOptions.visibility ?? toRustVisibility(pub),
  });
  if (symbolOptions.visibility === undefined && pub !== undefined) {
    applyVisibility(sym, pub);
  }
  return sym;
}

/**
 * Create a struct field {@link RustOutputSymbol} in the enclosing struct's
 * member space.
 */
export function createFieldSymbol(
  originalName: string | Namekey,
  options: RustSymbolFactoryOptions = {},
): RustOutputSymbol {
  const scope = useRustScope();
  if (!(scope.ownerSymbol instanceof NamedTypeSymbol)) {
    throw new Error(
      "Can't create field symbol outside of a named type member scope.",
    );
  }
  if (scope.ownerSymbol.typeKind !== "struct") {
    throw new Error(
      `Can't create field symbol for non-struct type ${scope.ownerSymbol.typeKind}.`,
    );
  }

  const { pub, ...symbolOptions } = options;
  const binder = symbolOptions.binder ?? scope.binder ?? useBinder();
  const sym = createSymbol(
    RustOutputSymbol,
    originalName,
    scope.ownerSymbol.fields,
    {
      ...withNamePolicy(symbolOptions, "field"),
      binder,
      symbolKind: "field",
      visibility: symbolOptions.visibility ?? toRustVisibility(pub),
    },
  );
  if (symbolOptions.visibility === undefined && pub !== undefined) {
    applyVisibility(sym, pub);
  }
  return sym;
}

/**
 * Create an enum variant {@link RustOutputSymbol} in the enclosing enum's
 * member space.
 */
export function createVariantSymbol(
  originalName: string | Namekey,
  options: RustOutputSymbolOptions = {},
): RustOutputSymbol {
  const scope = useRustScope();
  if (!(scope.ownerSymbol instanceof NamedTypeSymbol)) {
    throw new Error(
      "Can't create variant symbol outside of a named type member scope.",
    );
  }
  if (scope.ownerSymbol.typeKind !== "enum") {
    throw new Error(
      `Can't create variant symbol for non-enum type ${scope.ownerSymbol.typeKind}.`,
    );
  }

  const binder = options.binder ?? scope.binder ?? useBinder();
  return createSymbol(
    RustOutputSymbol,
    originalName,
    scope.ownerSymbol.members,
    {
      ...withNamePolicy(options, "enum-variant"),
      binder,
      symbolKind: "variant",
    },
  );
}

/**
 * Create a function/method parameter {@link RustOutputSymbol} in the enclosing
 * {@link RustFunctionScope}'s `values` space.
 */
export function createParameterSymbol(
  originalName: string | Namekey,
  options: RustOutputSymbolOptions = {},
): RustOutputSymbol {
  const scope = useRustScope();
  if (!(scope instanceof RustFunctionScope)) {
    throw new Error(
      "Can't create parameter symbol outside of a function scope.",
    );
  }

  const binder = options.binder ?? scope.binder ?? useBinder();
  return createSymbol(RustOutputSymbol, originalName, scope.values, {
    ...withNamePolicy(options, "parameter"),
    binder,
    symbolKind: "parameter",
  });
}

/**
 * Create a module {@link RustOutputSymbol} in the enclosing crate, module, or
 * lexical scope's `types` space.
 */
export function createModuleSymbol(
  originalName: string | Namekey,
  options: RustSymbolFactoryOptions = {},
): RustOutputSymbol {
  const scope = useTypeValueScope("module");
  const { pub, ...symbolOptions } = options;
  const binder = symbolOptions.binder ?? scope.binder ?? useBinder();
  const sym = createSymbol(RustOutputSymbol, originalName, scope.types, {
    ...withNamePolicy(symbolOptions, "module"),
    binder,
    symbolKind: "module",
    visibility: symbolOptions.visibility ?? toRustVisibility(pub),
  });
  if (symbolOptions.visibility === undefined && pub !== undefined) {
    applyVisibility(sym, pub);
  }
  return sym;
}

/**
 * Create a generic type or const parameter {@link RustOutputSymbol} in the
 * enclosing {@link RustFunctionScope} or {@link RustGenericScope} (`types` for
 * type parameters, `values` for `const` generic parameters).
 */
export function createTypeParameterSymbol(
  originalName: string | Namekey,
  options: RustOutputSymbolOptions = {},
): RustOutputSymbol {
  const scope = useRustScope();
  const isGenericHost =
    scope instanceof RustFunctionScope || scope instanceof RustGenericScope;

  if (!isGenericHost) {
    throw new Error(
      "Can't create type parameter symbol outside of a function or generic scope.",
    );
  }

  const targetSpace = options.isConst ? scope.values : scope.types;
  const nameKind: RustElements = options.isConst
    ? "constant"
    : "type-parameter";
  const binder = options.binder ?? scope.binder ?? useBinder();
  return createSymbol(RustOutputSymbol, originalName, targetSpace, {
    ...withNamePolicy(options, nameKind),
    binder,
    symbolKind: options.symbolKind ?? "type-parameter",
  });
}

/**
 * Create a generic lifetime parameter {@link RustOutputSymbol} (e.g., `'a`) in
 * the enclosing {@link RustFunctionScope} or {@link RustGenericScope}'s
 * `types` space.
 */
export function createLifetimeSymbol(
  lifetimeName: string,
  options: RustOutputSymbolOptions = {},
): RustOutputSymbol {
  const scope = useRustScope();
  if (
    !(scope instanceof RustFunctionScope) &&
    !(scope instanceof RustGenericScope)
  ) {
    throw new Error(
      "Can't create lifetime symbol outside of a function or generic scope.",
    );
  }

  const normalizedName = lifetimeName.startsWith("'")
    ? lifetimeName
    : `'${lifetimeName}`;
  const binder = options.binder ?? scope.binder ?? useBinder();
  return createSymbol(RustOutputSymbol, normalizedName, scope.types, {
    ...options,
    binder,
    ignoreNamePolicy: true,
    symbolKind: "lifetime",
  });
}

/**
 * Create a local variable (`let` binding) {@link RustOutputSymbol} in the
 * enclosing {@link RustLexicalScope}'s `values` space.
 */
export function createVariableSymbol(
  originalName: string | Namekey,
  options: RustOutputSymbolOptions = {},
): RustOutputSymbol {
  const scope = useRustScope();
  if (!(scope instanceof RustLexicalScope)) {
    throw new Error(
      "Can't create variable symbol outside of a lexical or function scope.",
    );
  }

  const binder = options.binder ?? scope.binder ?? useBinder();
  return createSymbol(RustOutputSymbol, originalName, scope.values, {
    ...withNamePolicy(options, "variable"),
    binder,
    symbolKind: "variable",
  });
}

function useTypeValueScope(kind: string): RustModuleScope | RustLexicalScope {
  const scope = useRustScope();
  if (scope instanceof RustModuleScope || scope instanceof RustLexicalScope) {
    return scope;
  }

  throw new Error(
    `Can't create ${kind} symbol outside of a crate, module, or lexical scope.`,
  );
}

function withNamePolicy<T extends { namePolicy?: NamePolicyGetter }>(
  options: T,
  elementType: RustElements,
) {
  return {
    ...options,
    namePolicy: options.namePolicy ?? useRustNamePolicy().for(elementType),
  };
}
