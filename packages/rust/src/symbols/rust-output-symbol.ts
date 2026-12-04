import {
  createSymbol,
  track,
  TrackOpTypes,
  trigger,
  TriggerOpTypes,
  watch,
  type Namekey,
  type OutputSpace,
  type OutputSymbolOptions,
  OutputSymbol,
} from "@alloy-js/core";

/**
 * Rust item visibility specifier.
 *
 * `undefined` represents private (module-local) visibility.
 */
export type RustVisibility =
  | "pub"
  | "pub(crate)"
  | "pub(super)"
  | `pub(in ${string})`
  | undefined;

/**
 * Classification of a Rust symbol.
 */
export type RustSymbolKind =
  | "symbol"
  | "function"
  | "struct"
  | "enum"
  | "trait"
  | "type-alias"
  | "const"
  | "static"
  | "module"
  | "field"
  | "variant"
  | "method"
  | "associated-type"
  | "parameter"
  | "lifetime"
  | "type-parameter"
  | "variable";

/**
 * Options for constructing a {@link RustOutputSymbol}.
 */
export interface RustOutputSymbolOptions extends OutputSymbolOptions {
  /**
   * Visibility of the declared item. `undefined` denotes private visibility.
   */
  visibility?: RustVisibility;

  /**
   * Semantic kind of the Rust symbol.
   */
  symbolKind?: RustSymbolKind;

  /**
   * Whether the symbol represents an `async` item (e.g., an `async fn`).
   */
  isAsync?: boolean;

  /**
   * Whether the symbol represents an `unsafe` item (e.g., an `unsafe fn` or `unsafe trait`).
   */
  isUnsafe?: boolean;

  /**
   * Whether the symbol represents a `const` item (e.g., a `const fn`).
   */
  isConst?: boolean;

  /**
   * Whether this symbol is a local `use`-import alias created by a module scope
   * to participate in name conflict resolution.
   */
  isLocalImport?: boolean;
}

/**
 * Base symbol class for all Rust declarations, members, and local import aliases.
 */
export class RustOutputSymbol extends OutputSymbol {
  public static readonly memberSpaces: readonly string[] = [
    "fields",
    "members",
    "associated-types",
  ];

  #visibility: RustVisibility;
  /**
   * Visibility modifier of this Rust item (`pub`, `pub(crate)`, `pub(super)`,
   * `pub(in ...)`, or `undefined` for private).
   *
   * @reactive
   */
  get visibility(): RustVisibility {
    track(this, TrackOpTypes.GET, "visibility");
    return this.#visibility;
  }

  set visibility(value: RustVisibility) {
    const old = this.#visibility;
    if (old === value) {
      return;
    }

    this.#visibility = value;
    trigger(this, TriggerOpTypes.SET, "visibility", value, old);
  }

  #symbolKind: RustSymbolKind;
  /**
   * Semantic kind of this Rust symbol.
   *
   * @reactive
   */
  get symbolKind(): RustSymbolKind {
    track(this, TrackOpTypes.GET, "symbolKind");
    return this.#symbolKind;
  }

  set symbolKind(value: RustSymbolKind) {
    const old = this.#symbolKind;
    if (old === value) {
      return;
    }

    this.#symbolKind = value;
    trigger(this, TriggerOpTypes.SET, "symbolKind", value, old);
  }

  #isAsync: boolean;
  /**
   * Whether this symbol is declared `async`.
   *
   * @reactive
   */
  get isAsync(): boolean {
    track(this, TrackOpTypes.GET, "isAsync");
    return this.#isAsync;
  }

  set isAsync(value: boolean) {
    const old = this.#isAsync;
    if (old === value) {
      return;
    }

    this.#isAsync = value;
    trigger(this, TriggerOpTypes.SET, "isAsync", value, old);
  }

  #isUnsafe: boolean;
  /**
   * Whether this symbol is declared `unsafe`.
   *
   * @reactive
   */
  get isUnsafe(): boolean {
    track(this, TrackOpTypes.GET, "isUnsafe");
    return this.#isUnsafe;
  }

  set isUnsafe(value: boolean) {
    const old = this.#isUnsafe;
    if (old === value) {
      return;
    }

    this.#isUnsafe = value;
    trigger(this, TriggerOpTypes.SET, "isUnsafe", value, old);
  }

  #isConst: boolean;
  /**
   * Whether this symbol is declared `const`.
   *
   * @reactive
   */
  get isConst(): boolean {
    track(this, TrackOpTypes.GET, "isConst");
    return this.#isConst;
  }

  set isConst(value: boolean) {
    const old = this.#isConst;
    if (old === value) {
      return;
    }

    this.#isConst = value;
    trigger(this, TriggerOpTypes.SET, "isConst", value, old);
  }

  #isLocalImport: boolean;
  /**
   * Whether this symbol represents a local `use` import binding in a module scope.
   */
  get isLocalImport(): boolean {
    return this.#isLocalImport;
  }

  constructor(
    name: string | Namekey,
    spaces: OutputSpace[] | OutputSpace | undefined,
    options: RustOutputSymbolOptions = {},
  ) {
    super(name, spaces, options);
    this.#visibility = options.visibility;
    this.#symbolKind = options.symbolKind ?? "symbol";
    this.#isAsync = options.isAsync ?? false;
    this.#isUnsafe = options.isUnsafe ?? false;
    this.#isConst = options.isConst ?? false;
    this.#isLocalImport = options.isLocalImport ?? false;
  }

  /**
   * Member space holding struct fields owned by this symbol. Separated from
   * `members` so Rust structs can define a field and getter method with the
   * same name without colliding.
   */
  get fields(): OutputSpace {
    return this.memberSpaceFor("fields")!;
  }

  /**
   * Member space holding enum variants, methods, associated functions, and
   * associated constants owned by this symbol.
   */
  get members(): OutputSpace {
    return this.memberSpaceFor("members")!;
  }

  /**
   * Member space holding associated types declared in a trait or `impl` block.
   */
  get associatedTypes(): OutputSpace {
    return this.memberSpaceFor("associated-types")!;
  }

  /**
   * Whether this member is accessed on an instance (using `.`) rather than
   * as an associated item (using `::`).
   */
  get isInstanceMemberSymbol(): boolean {
    return this.symbolKind === "field";
  }

  copy(): RustOutputSymbol {
    const options = this.getCopyOptions();
    const copy = createSymbol(RustOutputSymbol, this.name, undefined, {
      ...options,
      visibility: this.#visibility,
      symbolKind: this.#symbolKind,
      isAsync: this.#isAsync,
      isUnsafe: this.#isUnsafe,
      isConst: this.#isConst,
      isLocalImport: this.#isLocalImport,
    });
    this.initializeCopy(copy);
    this.syncRustPropertiesToCopy(copy);
    return copy;
  }

  protected syncRustPropertiesToCopy(copy: RustOutputSymbol): void {
    watch(
      () => this.visibility,
      (newValue) => {
        copy.visibility = newValue;
      },
    );

    watch(
      () => this.symbolKind,
      (newValue) => {
        copy.symbolKind = newValue;
      },
    );

    watch(
      () => this.isAsync,
      (newValue) => {
        copy.isAsync = newValue;
      },
    );

    watch(
      () => this.isUnsafe,
      (newValue) => {
        copy.isUnsafe = newValue;
      },
    );

    watch(
      () => this.isConst,
      (newValue) => {
        copy.isConst = newValue;
      },
    );
  }
}
