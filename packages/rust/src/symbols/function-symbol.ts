import {
  createSymbol,
  track,
  TrackOpTypes,
  trigger,
  TriggerOpTypes,
  watch,
  type Children,
  type Namekey,
  type OutputSpace,
} from "@alloy-js/core";

import {
  RustOutputSymbol,
  type RustOutputSymbolOptions,
} from "./rust-output-symbol.js";

/**
 * Options for constructing a {@link FunctionSymbol}.
 */
export interface FunctionSymbolOptions extends RustOutputSymbolOptions {
  /**
   * Receiver signature for methods (e.g., `"&self"`, `"&mut self"`, `"self"`).
   * When defined, the symbol represents an instance method rather than an
   * associated function.
   */
  receiverType?: Children;
}

/**
 * Symbol representing a Rust free function, associated function, or method.
 */
export class FunctionSymbol extends RustOutputSymbol {
  #receiverType: Children | undefined;
  /**
   * Receiver specification for methods, or `undefined` for free and associated
   * functions.
   *
   * @reactive
   */
  get receiverType(): Children | undefined {
    track(this, TrackOpTypes.GET, "receiverType");
    return this.#receiverType;
  }

  set receiverType(value: Children | undefined) {
    const old = this.#receiverType;
    if (old === value) {
      return;
    }

    this.#receiverType = value;
    trigger(this, TriggerOpTypes.SET, "receiverType", value, old);
  }

  /**
   * `true` when this function has a `self` receiver and must be invoked with `.`.
   */
  override get isInstanceMemberSymbol(): boolean {
    return this.receiverType !== undefined;
  }

  constructor(
    name: string | Namekey,
    spaces: OutputSpace[] | OutputSpace | undefined,
    options: FunctionSymbolOptions = {},
  ) {
    super(name, spaces, options);
    this.#receiverType = options.receiverType;
  }

  override copy(): FunctionSymbol {
    const options = this.getCopyOptions();
    const copy = createSymbol(FunctionSymbol, this.name, undefined, {
      ...options,
      visibility: this.visibility,
      symbolKind: this.symbolKind,
      isAsync: this.isAsync,
      isUnsafe: this.isUnsafe,
      isConst: this.isConst,
      isLocalImport: this.isLocalImport,
      receiverType: this.#receiverType,
    });
    this.initializeCopy(copy);
    this.syncRustPropertiesToCopy(copy);

    watch(
      () => this.receiverType,
      (newValue) => {
        copy.receiverType = newValue;
      },
    );

    return copy;
  }
}
