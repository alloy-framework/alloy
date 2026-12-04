import { code, computed, type Children } from "@alloy-js/core";

import { VisibilityPrefix, type RustVisibilityProps } from "./visibility.jsx";

/**
 * Props for {@link UseStatement}.
 */
export interface UseStatementProps extends RustVisibilityProps {
  /**
   * The Rust module path to import from (e.g., `"std::collections"` or `"crate::models"`).
   */
  path: string;

  /**
   * The symbol name to import (e.g., `"HashMap"`).
   */
  symbol: string;

  /**
   * Optional local alias for the imported symbol (`use path::Sym as Alias;`).
   */
  alias?: string;
}

/**
 * Renders a single Rust `use` statement, supporting optional visibility
 * (`pub use`) and aliasing (`as Alias`).
 *
 * @example
 * ```tsx
 * <UseStatement path="crate::models" symbol="User" pub />
 * // Renders: pub use crate::models::User;
 * ```
 */
export function UseStatement(props: UseStatementProps): Children {
  const aliasPart = computed(() =>
    props.alias && props.alias !== props.symbol ? ` as ${props.alias}` : "",
  );

  return (
    <>
      <VisibilityPrefix pub={props.pub} />
      {code`use ${props.path}::${props.symbol}${aliasPart.value};`}
    </>
  );
}
