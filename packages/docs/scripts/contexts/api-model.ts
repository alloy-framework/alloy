import { createContext, type ComponentContext } from "@alloy-js/core";
import type { ProjectReflection } from "typedoc";

export const ApiModelContext: ComponentContext<ProjectReflection> =
  createContext();
