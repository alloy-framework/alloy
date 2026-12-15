---
changeKind: feature
packages:
  - "@alloy-js/rust"
---

Add `ArrayExpression` and `fnCallWidth` / `arrayWidth` format options (defaulting to `60` to match `rustfmt`), enforce 60-column wrapping across calls, macros, arrays, and nested single-argument call chains, overflow long single-expression `MatchArm` bodies to comma-free blocks, format empty `{}` bodies and wrapped `TraitDeclaration` / `ImplBlock` headers like `rustfmt`, and skip falsy `doc` values on `Declaration` and `MemberDeclaration`.
