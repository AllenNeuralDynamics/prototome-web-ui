import { createElement } from "react";
import type { FallbackProps } from "react-error-boundary";
import { resolveErrorView } from "./resolve";

// The view is intentionally selected per-error from statically defined components
// (see ./resolve.ts). createElement is used because the react-hooks/static-components
// lint rule cannot prove a JSX tag derived from a function call is a stable component.
export const ErrorDispatch = (props: FallbackProps) =>
  createElement(resolveErrorView(props.error), props);
