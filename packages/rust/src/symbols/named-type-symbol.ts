import {
  createSymbol,
  track,
  TrackOpTypes,
  trigger,
  TriggerOpTypes,
  watch,
  type Namekey,
  type OutputSpace,
} from "@alloy-js/core";

import {
  RustOutputSymbol,
  type RustOutputSymbolOptions,
} from "./rust-output-symbol.js";

/**
 * Kinds of named Rust type declarations represented by {@link NamedTypeSymbol}.
 */
export type NamedTypeKind = "struct" | "enum" | "trait" | "type-alias";

/**
 * Options for constructing a {@link NamedTypeSymbol}.
 */
export interface NamedTypeSymbolOptions extends RustOutputSymbolOptions {
  /**
   * Whether this type also introduces a value constructor in Rust's `values`
   * namespace (true for unit structs `struct Foo;` and tuple structs
   * `struct Foo(T);`).
   */
  hasValueConstructor?: boolean;
}

/**
 * Symbol representing a named Rust type declaration (`struct`, `enum`, `trait`,
 * or `type` alias), with dedicated member spaces for fields, members (methods,
 * variants, associated constants), and associated types.
 *
 * Generic type parameters are lexical (scoped in {@link RustGenericScope})
 * rather than member symbols on `NamedTypeSymbol`.
 */
export class NamedTypeSymbol extends RustOutputSymbol {
  public static readonly memberSpaces: readonly string[] = [
    "fields",
    "members",
    "associated-types",
  ];

  #typeKind: NamedTypeKind;
  #hasValueConstructor: boolean;

  /**
   * Kind of named type (`struct`, `enum`, `trait`, or `type-alias`).
   *
   * @reactive
   */
  get typeKind(): NamedTypeKind {
    track(this, TrackOpTypes.GET, "typeKind");
    return this.#typeKind;
  }

  set typeKind(value: NamedTypeKind) {
    const old = this.#typeKind;
    if (old === value) {
      return;
    }

    this.#typeKind = value;
    trigger(this, TriggerOpTypes.SET, "typeKind", value, old);
  }

  /**
   * Whether this type also introduces a value constructor in Rust's `values`
   * namespace (unit and tuple structs).
   *
   * @reactive
   */
  get hasValueConstructor(): boolean {
    track(this, TrackOpTypes.GET, "hasValueConstructor");
    return this.#hasValueConstructor;
  }

  set hasValueConstructor(value: boolean) {
    const old = this.#hasValueConstructor;
    if (old === value) {
      return;
    }

    this.#hasValueConstructor = value;
    trigger(this, TriggerOpTypes.SET, "hasValueConstructor", value, old);
  }

  constructor(
    name: string | Namekey,
    spaces: OutputSpace[] | OutputSpace | undefined,
    typeKind: NamedTypeKind,
    options: NamedTypeSymbolOptions = {},
  ) {
    super(name, spaces, options);
    this.#typeKind = typeKind;
    this.#hasValueConstructor = options.hasValueConstructor ?? false;
  }

  /**
   * Member space holding struct fields owned by this type. Separated from
   * `members` so Rust structs can define a field and getter method with the
   * same name without colliding.
   */
  get fields(): OutputSpace {
    return this.memberSpaceFor("fields")!;
  }

  /**
   * Member space holding enum variants, inherent methods, associated functions,
   * and associated constants owned by this type.
   */
  get members(): OutputSpace {
    return this.memberSpaceFor("members")!;
  }

  /**
   * Member space holding associated types declared on a trait or type.
   */
  get associatedTypes(): OutputSpace {
    return this.memberSpaceFor("associated-types")!;
  }

  override copy(): NamedTypeSymbol {
    const options = this.getCopyOptions();
    const copy = createSymbol(
      NamedTypeSymbol,
      this.name,
      undefined,
      this.#typeKind,
      {
        ...options,
        visibility: this.visibility,
        symbolKind: this.symbolKind,
        isAsync: this.isAsync,
        isUnsafe: this.isUnsafe,
        isConst: this.isConst,
        isLocalImport: this.isLocalImport,
        hasValueConstructor: this.#hasValueConstructor,
      },
    );
    this.initializeCopy(copy);
    this.syncRustPropertiesToCopy(copy);

    watch(
      () => this.typeKind,
      (newValue) => {
        copy.typeKind = newValue;
      },
    );

    watch(
      () => this.hasValueConstructor,
      (newValue) => {
        copy.hasValueConstructor = newValue;
      },
    );

    return copy;
  }
}
