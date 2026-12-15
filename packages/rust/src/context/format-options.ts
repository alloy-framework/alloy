import {
  createFormatOptionsContextFor,
  type CommonFormatOptions,
} from "@alloy-js/core";

/**
 * Default `rustfmt` `fn_call_width` heuristic (60 columns for call arguments).
 */
export const DEFAULT_RUST_FN_CALL_WIDTH = 60;

/**
 * Default `rustfmt` `array_width` heuristic (60 columns for array elements).
 */
export const DEFAULT_RUST_ARRAY_WIDTH = 60;

/**
 * Formatting options for generated Rust source files.
 */
export interface RustFormatOptions extends CommonFormatOptions {
  /**
   * Maximum width of the arguments of a multi-argument function call or
   * paren-delimited macro before breaking onto multiple lines. Matches
   * `rustfmt`'s `fn_call_width` (defaults to `60`).
   */
  fnCallWidth?: number;

  /**
   * Maximum width of the interior items of a multi-element array literal or
   * bracket-delimited macro before breaking onto multiple lines. Matches
   * `rustfmt`'s `array_width` (defaults to `60`).
   */
  arrayWidth?: number;
}

/**
 * Context provider and hook for Rust formatting options.
 * Defaults to idiomatic `rustfmt` settings (`tabWidth: 4`, `printWidth: 100`,
 * `fnCallWidth: 60`, `arrayWidth: 60`).
 */
export const {
  Provider: RustFormatOptions,
  useFormatOptions: useRustFormatOptions,
} = createFormatOptionsContextFor<RustFormatOptions>("rust", {
  tabWidth: 4,
  printWidth: 100,
  fnCallWidth: DEFAULT_RUST_FN_CALL_WIDTH,
  arrayWidth: DEFAULT_RUST_ARRAY_WIDTH,
});
