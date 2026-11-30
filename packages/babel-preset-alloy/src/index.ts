import alloyTransform from "@alloy-js/babel-plugin";
import type { PluginItem } from "@babel/core";

import jsxTransform, {
  type AlloyJsxTransformOptions,
} from "./jsx-transform.js";

export {
  default as alloyJsxTransform,
  type AlloyJsxTransformOptions,
} from "./jsx-transform.js";

/** Options accepted by the Alloy Babel preset. */
export interface AlloyPresetOptions {
  /** Module name providing the Alloy runtime. @default "@alloy-js/core" */
  alloyModuleName?: string;
  /** Module name providing the JSX runtime. @default "@alloy-js/core/jsx-runtime" */
  moduleName?: string;
  /**
   * Code generation mode (kept for backwards compatibility; ignored).
   * @deprecated Alloy only generates reactive runtime calls.
   */
  generate?: string;
  /** Whether to wrap conditional expressions. @default true */
  wrapConditionals?: boolean;
  /** Preserve JSX whitespace. @default true */
  preserveWhitespace?: boolean;
  /** Opt into the legacy whitespace handling (not recommended). */
  legacyWhitespace?: boolean;
  /**
   * Emit source location information for components. When omitted, this is
   * inferred from `dev` or from `BABEL_ENV`/`NODE_ENV`.
   */
  addSourceInfo?: boolean;
  /** Whether this is a development build. Used to infer `addSourceInfo`. */
  dev?: boolean;
}

/**
 * Alloy Babel preset. Transforms Alloy's JSX syntax into calls against the
 * Alloy runtime.
 */
export default function alloyPreset(
  _context: unknown,
  options: AlloyPresetOptions = {},
): { plugins: PluginItem[] } {
  const envMode = process.env.BABEL_ENV ?? process.env.NODE_ENV;
  const inferredDev = envMode === undefined ? true : envMode !== "production";

  const jsxOptions: AlloyJsxTransformOptions = {
    moduleName: options.moduleName ?? "@alloy-js/core/jsx-runtime",
    wrapConditionals: options.wrapConditionals ?? true,
    preserveWhitespace: options.preserveWhitespace ?? true,
    addSourceInfo: options.addSourceInfo ?? options.dev ?? inferredDev,
  };

  // `@babel/core`'s `PluginItem` type does not model custom plugin option
  // objects, so assert compatibility here.
  const plugins = [
    [
      alloyTransform,
      {
        alloyModuleName: options.alloyModuleName ?? "@alloy-js/core",
        legacyWhitespace: options.legacyWhitespace,
      },
    ],
    [jsxTransform, jsxOptions],
  ] as PluginItem[];

  return { plugins };
}
