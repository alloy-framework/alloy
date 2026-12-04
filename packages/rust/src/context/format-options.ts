import {
  createFormatOptionsContextFor,
  type CommonFormatOptions,
} from "@alloy-js/core";

/**
 * Formatting options for generated Rust source files.
 */
export interface RustFormatOptions extends CommonFormatOptions {}

/**
 * Context provider and hook for Rust formatting options.
 * Defaults to idiomatic `rustfmt` settings (`tabWidth: 4`, `printWidth: 100`).
 */
export const {
  Provider: RustFormatOptions,
  useFormatOptions: useRustFormatOptions,
} = createFormatOptionsContextFor<RustFormatOptions>("rust", {
  tabWidth: 4,
  printWidth: 100,
});
