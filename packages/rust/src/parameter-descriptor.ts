import {
  isNamekey,
  type Children,
  type Namekey,
  type Refkey,
} from "@alloy-js/core";

/**
 * Describes a Rust function or method parameter.
 */
export interface ParameterDescriptor {
  /**
   * The parameter name (or namekey).
   */
  readonly name: string | Namekey;

  /**
   * The parameter type expression.
   */
  readonly type?: Children;

  /**
   * Optional refkey or array of refkeys used to reference this parameter inside
   * the function body.
   */
  readonly refkey?: Refkey | Refkey[];

  /**
   * Optional documentation comment for the parameter.
   */
  readonly doc?: Children;

  /**
   * Whether the parameter binding is mutable (`mut name: T`).
   */
  readonly mutable?: boolean;

  /**
   * Optional reference modifier prefix for the parameter type (`&` or `&mut`).
   */
  readonly refType?: "&" | "&mut";
}

/**
 * Type guard that checks whether a value is a {@link ParameterDescriptor}.
 */
export function isParameterDescriptor(
  value: unknown,
): value is ParameterDescriptor {
  if (
    typeof value !== "object" ||
    value === null ||
    !Object.hasOwn(value, "name")
  ) {
    return false;
  }

  const name = (value as Record<PropertyKey, unknown>).name;
  return typeof name === "string" || isNamekey(name);
}
