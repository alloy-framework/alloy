---
changeKind: feature
packages:
  - "@alloy-js/rust"
---

Add `ArrayExpression`, `RustFormatOptions` (`fnCallWidth` and `arrayWidth`, defaulting to `60` to match `rustfmt`, with `Infinity` disabling the cap), and structured `WherePredicateDescriptor` / `WherePredicateInput` predicates with wrappable ` + ` bounds. Includes intentional `rustfmt`-aligned output formatting updates: 60-column wrapping for multi-argument calls, macros, arrays, and nested single-argument call chains (including paren macros); `printWidth` wrapping for standalone single-argument calls; single-indented-line `TraitDeclaration` supertrait wrapping; comma-free block overflow for long single-expression `MatchArm` bodies; `rustfmt`-compliant empty `{}` declaration bodies and empty-body `ImplBlock` `where` layout; and content-slot-based `doc` omission on `Declaration` and `MemberDeclaration`.
