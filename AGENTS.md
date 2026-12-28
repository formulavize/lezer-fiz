# AGENTS.md

Design notes for `@formulavize/lezer-fiz`. Read this before changing the
grammar — the node names it produces are this package's public API, and the
compiler frontend and the editor both match on them by name.

## Project overview

The fiz grammar for the [lezer](https://lezer.codemirror.net) parser system.
`src/fiz.grammar` is compiled by `@lezer/generator` into an `LRParser`, which is
the package's only export.

It borrows constructs from
[lezer-javascript](https://github.com/lezer-parser/javascript) (automatic
semicolons, identifiers, comments) and
[lezer-css](https://github.com/lezer-parser/css) (property names, color
literals, units).

**It has no opinion about editors, themes, or what a parsed recipe _means_.**
CodeMirror integration is `@formulavize/lang-fiz`; turning a syntax tree into a
`Dag` is `@formulavize/compiler-frontend-fiz`. A change here ripples into both,
in that order.

## Setup

Node >= 26, pnpm >= 12 — what CI installs with. **Neither is enforced**: there
is no `engines` field and no `only-allow` preinstall hook (they were removed
deliberately in `chore: remove engines enforcement`), so nothing stops another
manager or an older node locally.

```sh
pnpm install
```

## Build and test commands

```sh
pnpm all           # run-s build test — the usual one-shot check
pnpm build         # rollup -c: src/fiz.grammar -> dist/index.cjs + dist/index.es.js
pnpm test          # mocha test/test-*.js
pnpm build:watch   # chokidar on src/**/*
pnpm test:watch    # chokidar on {dist,test}/**/*.{js,txt}
pnpm dev           # run-p *:watch — both of the above
pnpm format        # prettier . --write
```

**`pnpm test` reads `dist/`, not `src/`.** `test/test-fiz.js` imports
`../dist/index.es.js`, so a grammar change is invisible to the tests until
`pnpm build` has run — a bare `pnpm test` after an edit passes against the
_previous_ grammar. Always use `pnpm all` or `pnpm dev`.

## Architecture

Three source files, plus the generated parser.

| File           | Holds                                                                      |
| -------------- | -------------------------------------------------------------------------- |
| `fiz.grammar`  | The grammar: `@top Recipe`, every node name, `@skip`, `@tokens`, externals |
| `tokens.js`    | Three external tokenizers and the `trackNewline` context tracker           |
| `highlight.js` | `fizHighlighting`, attached via `@external propSource`                     |

`rollup.config.js` runs `@lezer/generator/rollup`'s `lezer()` plugin over
`src/fiz.grammar` and emits both an ESM and a CJS bundle. `src/parser.*` is
gitignored — it is the generator's intermediate output, not a checked-in file.

**The bundle inlines `tokens.js` and `highlight.js`**, which is why the grammar
can write `@external tokens unitToken from "./tokens"` without an extension
while `@context trackNewline from "./tokens.js"` carries one. Neither specifier
ever reaches node's ESM loader (`dist/index.es.js` has no imports at all), so
the inconsistency is harmless — but do not assume an extensionless relative
import is safe here as a general rule.

### Grammar structure

`@top Recipe { statement* }` — a flat statement sequence. `statement` is an
`@isGroup=Statement` group of ten alternatives, each followed by `semi`. The
other two groups are `value[@isGroup=Value]` (`RhsVariable | Call`) and
`styleValue[@isGroup=StyleValue]` (`ColorLiteral | NumberLiteral |
StringLiteral`); consumers match on the group name to accept any member, so
adding an alternative to a group silently widens what downstream code accepts.

### Load-bearing details

- **`ArgList` holds only `value`.** A namespace or an import cannot be an
  argument, even though both are legal on the right of an `Assignment`. That
  asymmetry is deliberate: it forces a user who wants to pass one to name it in
  an `Assignment` first, which reads better. Do not "fix" it for symmetry.
- **`QualifiableIdentifier` is dotted, `Identifier` is not.** Anything being
  _referred to_ (`RhsVariable`, `StyleTag`) is qualifiable; anything being
  _declared_ (`LhsVariable`, a call's name, a namespace's name, an import
  alias) is a bare `Identifier`. The highlighting mirrors this split with
  `t.definition()` on the declaration sites, so breaking it breaks both.
- **`LhsVariable` carries its own `StyleArgList`.** `x{ } = f()` styles the
  variable; `x = f(){ }` styles the call. Two different nodes, two meanings.
- **`ColorLiteral` and `StyleTag` both start with `#`** and are separated
  lexically — a color literal's body is 3, 4, 6, or 8 hex digits and nothing
  else. A change to either token risks making `#abc` ambiguous.
- **`@precedence { spaces, newline, Identifier }`** keeps whitespace from being
  swallowed into an identifier; `trackNewline` depends on `newline` arriving as
  its own term.
- **`StyleDeclaration` ends in the same `semi` a statement does**, so a
  declaration ends at a newline, at the block's `}`, or at an explicit `;`, and
  several can share a line (`color: #abc; width: 2px`).

### The external tokenizers (`src/tokens.js`)

Three things the grammar itself cannot express:

- **`insertSemicolon`** — emits `insertSemi`, the implicit half of
  `semi { ";" | insertSemi }`. It accepts when the next character is `}`, at end
  of input, or when `stack.context` is true, and only if `stack.canShift`. It is
  `{ contextual: true, fallback: true }`: `fallback` means the main tokenizer
  gets first refusal, so an explicit token is never shadowed.
- **`unitToken`** — the `Unit` suffix on a `NumberLiteral` (`12px`, `1.2%`,
  `10E2px`). It fires only when `input.peek(-1)` is not a space, so `12px` is one
  united number while `12 px` is an error rather than a number followed by an
  identifier.
- **`cssIdentifierToken`** — `PropertyName`, lifted from lezer-css so property
  names can contain `-` where a fiz `Identifier` cannot. This is what makes
  `kebab-case`, `snake_case`, `camelCase` and `PascalCase` all work.

`trackNewline` is a `ContextTracker` whose context is simply "was the last term
a newline". `shift` passes `LineComment`, `BlockComment` and `spaces` through
unchanged, so a comment between two statements does not join them, while any
other term resets it to false. The consequence worth remembering: a long
parenthesized call spans lines freely, because inside an `ArgList` there is no
`semi` for `insertSemi` to shift into.

### Highlighting (`src/highlight.js`)

Tags ship with the grammar, not with the editor package, via
`@external propSource fizHighlighting from "./highlight"`.
`RendererDirective/Identifier` is `processingInstruction` and
`AboutNote/Identifier` is `annotation`, which is what makes `^` and `~`
statements read as directives rather than as calls. The sigils themselves are
untagged, as are `StyleBinding`'s and `GlobalStyleBinding`'s names and an
`Import`'s alias.

**Every name is tagged through a child selector, never a bare node name.** There
are two ways to write a rule that colors nothing, and _neither fails a build or
a test_:

- **A bare node name.** `Call:` reaches only the text the node holds
  _directly_, and no node here holds any — punctuation is tokenized, so `"#"`,
  `"("` and `"{"` are child nodes that consume the whole range.
- **A node the grammar does not have.** There is no `Variable` node; it is
  `LhsVariable` and `RhsVariable`. (This was a real bug, fixed in
  `fix: correct highlight rules for variable identifiers`.)

So verify a highlighting change with `highlightTree` over a sample recipe, not
with a green `pnpm all`.

## Package boundary

- **`@lezer/lr` and `@lezer/highlight` are real `dependencies`**, not peers —
  the generated parser imports them at runtime. `@lezer/common` arrives
  transitively through `@lezer/lr`; a consumer that ends up with two copies of
  it gets broken `instanceof` checks on `Tree`/`TreeCursor`, so never add it
  here directly.
- **No editor, no compiler, no renderer.** Nothing about CodeMirror,
  highlighting themes, DAG semantics or Cytoscape vocabulary belongs here. The
  export is a plain `LRParser`, which a consumer may `configure()` with its own
  node props (indentation, folding, extra highlighting) — `lang-fiz` is the
  worked example.
- **`files` publishes `dist` and `src`**, so the grammar source ships with the
  package and a consumer can read it.
- **`mocha` is a direct devDependency at 12.x and must stay that way.** This
  package runs `mocha test/test-*.js` directly, never `cm-runtests`, which is
  what lets it track current mocha: `cm-runtests` drives the suite with its own
  copy of mocha, pinned to 10.x through `@marijn/testtool`, and a second
  instance breaks `describe` at import. Note that `test-fiz.js` uses mocha's
  _globals_ rather than importing `describe` from `mocha`, which is what keeps
  it insulated from that clash.

## Testing instructions

Tests are lezer's own `fileTests` format: `test/*.txt` files holding `# Name`,
the source, `==>`, and the expected tree. `test/test-fiz.js` globs the
directory and skips itself, so **a new `.txt` file needs no registration**. It
reaches `fileTests` through `@lezer/generator/dist/test`, a deep path rather
than a package export, so a major bump of the generator can break the harness
without touching the grammar.

| File              | Covers                                              |
| ----------------- | --------------------------------------------------- |
| `statements.txt`  | statement separation, semicolons, comments          |
| `calls.txt`       | `Call` and nested calls                             |
| `assignments.txt` | single and unpacked assignment                      |
| `namespaces.txt`  | `StatementList`, nesting, namespace arg/style lists |
| `qualifiers.txt`  | dotted `QualifiableIdentifier` in every position    |
| `imports.txt`     | named, anonymous, and assigned imports              |
| `styling.txt`     | style blocks, literals, units, bindings             |
| `directives.txt`  | `^` renderer directives                             |
| `about.txt`       | `~` about notes                                     |

Expected trees elide unnamed nodes, so punctuation appears only where it is
given a name (`Eq`, `LineComment`). A new statement form needs a `.txt` file of
its own and a highlighting rule, and neither the grammar's tests nor its build
will tell you the second one is missing.

## Known limitations

- **No `StyleValueName`.** A bare CSS keyword as a style value (`color: red`)
  is rejected; it must be quoted. Adding `cssIdentifier` to `styleValue` makes
  it ambiguous with `NumberLiteral`'s `Unit` suffix, resolvable only by making
  `;` mandatory in `StyleDeclaration`. There is a tombstone comment in
  `fiz.grammar` at the commented-out rule — leave it there.
- **Import locations are string literals.** `Import` takes a `StringLiteral`
  rather than a path or package expression. Unquoted forms are left open for a
  future package repository.

## Commit and PR guidelines

Conventional commits. CI (`.github/workflows/ci.yml`) runs
`pnpm install --frozen-lockfile`, `pnpm build`, `pnpm test` on pushes and PRs
to `main`.

## Publishing

Automated. release-please reads the conventional commits on `main` and keeps
a release PR open that bumps `package.json`, writes `CHANGELOG.md` and, once
merged, tags `vX.Y.Z` and cuts a GitHub release. The `publish` job in the same
workflow (`.github/workflows/release-please.yml`) then checks out that tag and
runs `npm stage publish --access public --provenance`.

That **stages** the version rather than publishing it: it sits in the registry
unavailable to installs until a maintainer approves it, with 2FA, so every
release has a human in the loop:

```sh
npm stage list @formulavize/lezer-fiz
npm stage download <stage-id>   # optional: inspect the tarball
npm stage approve <stage-id>    # or: npm stage reject <stage-id>
```

A staged version holds its version number, so a bad stage must be rejected
before the same version can be staged again.

It is a job in that workflow, not a separate `on: release` workflow, on
purpose: a release created with `GITHUB_TOKEN` does not trigger other
workflows, so a `release: published` trigger would never fire for
release-please's releases.

It authenticates with npm **trusted publishing** (OIDC, `id-token: write`), so
there is no `NPM_TOKEN` secret. `--provenance` is passed explicitly because
`npm stage publish` defaults it to false. That needs a trusted publisher on
npmjs.com for `@formulavize/lezer-fiz`: repository `formulavize/lezer-fiz`,
workflow `release-please.yml`, no environment, and **"Allow npm publish" left
unticked** — the workflow only ever runs `npm stage publish`, which is always
allowed, and leaving direct publish off is what npm recommends. Renaming the
workflow file breaks publishing until that setting is updated. `npm stage` is
recent: it was verified against npm 11.19 (Node 26.7), and the job relies on
the npm bundled with the Node 26 that `setup-node` resolves. Provenance also
requires `repository.url` in `package.json` to keep matching the repository.

A manual fallback, from the tagged commit:

```sh
pnpm publish --access public
```

release-please is in manifest mode (`release-please-config.json` +
`.release-please-manifest.json`) rather than the bare `release-type: node`
the newer sibling repos use, because this repo predates it: 2.3.3 was
published with no git tag, and with no tag to find, release-please would have
proposed 1.0.0. The manifest pins the last published version and
`bootstrap-sha` names the commit 2.3.3 was published from, so the first
release PR covers only what came after it. Both are ignored once the first
tag exists. Do not bump `package.json` by hand any more: the manifest would
disagree with it.

`prepack` is `run-s build test`, so packing or publishing rebuilds and retests
first — a stale `dist/` cannot be published by accident.

Consumers resolve this package **from the registry, not a workspace link**, so
a grammar change is invisible to `lang-fiz`, the compiler frontend and the
editor until it is published, or until `dist/` is overlaid into the pnpm store.
Publish order downstream is `lezer-fiz` → `lang-fiz` → `compiler-frontend-fiz`.
