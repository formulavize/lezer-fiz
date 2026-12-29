# lezer-fiz

[![npm version](https://img.shields.io/npm/v/@formulavize/lezer-fiz)](https://www.npmjs.com/package/@formulavize/lezer-fiz)

This is the fiz grammar for the [lezer](https://lezer.codemirror.net) parser system.

**fiz** is a functionally inspired language for describing workflows in [formulavize](https://github.com/formulavize/editor-formulavize). It borrows many language constructs from [javascript](https://github.com/lezer-parser/javascript) and [CSS](https://github.com/lezer-parser/css).

This package only exports the parser. It has no opinion about editors,
highlighting themes, or what a parsed recipe _means_ — CodeMirror integration
lives in [`@formulavize/lang-fiz`](https://github.com/formulavize/lang-fiz), and
the compiler that turns a syntax tree into a DAG lives in
[`@formulavize/compiler-frontend-fiz`](https://github.com/formulavize/compiler-frontend-fiz).

## Installation

```sh
pnpm add @formulavize/lezer-fiz
```

## Usage

```js
import { parser } from "@formulavize/lezer-fiz";

const tree = parser.parse("x = f(y){ color: #abc }");
console.log(tree.toString());
// Recipe(Assignment(LhsVariable(Identifier),Eq,Call(Identifier,
//   ArgList("(",RhsVariable(QualifiableIdentifier(Identifier)),")"),
//   StyleArgList("{",StyleDeclaration(PropertyName,":",ColorLiteral),"}"))))
```

The export is a plain `LRParser`, so it can be `configure()` with node props
(indentation, folding, custom highlighting) the way any lezer parser can. See
`lang-fiz` for a worked example.

## The Grammar

The top node is `Recipe`, a flat sequence of statements. Each statement is one
of the forms below, terminated by `;` or by a newline.

| Form                  | Example           | Top node                                                         |
| --------------------- | ----------------- | ---------------------------------------------------------------- |
| Call                  | `f(x, g())`       | `Call(Identifier, ArgList, StyleArgList?)`                       |
| Variable reference    | `x`, `pkg.x`      | `RhsVariable(QualifiableIdentifier)`                             |
| Assignment            | `a, b = f()`      | `Assignment(LhsVariable+, Eq, …)`                                |
| Style tag declaration | `#tag{ … }`       | `StyleTagDeclaration(Identifier, StyleArgList)`                  |
| Style binding         | `%name{ … }`      | `StyleBinding(Identifier, StyleArgList)`                         |
| Global style binding  | `*node{ … }`      | `GlobalStyleBinding(Identifier, StyleArgList)`                   |
| Renderer directive    | `^cytoscape{ … }` | `RendererDirective(Identifier, StyleArgList)`                    |
| About note            | `~about{ … }`     | `AboutNote(Identifier?, StyleArgList)`                           |
| Namespace             | `ns[ … ](){}`     | `Namespace(Identifier?, StatementList, ArgList?, StyleArgList?)` |
| Import                | `pkg @ "pkg.fiz"` | `Import(Identifier?, StringLiteral)`                             |

Anything being _referred to_ (`RhsVariable`, `StyleTag`) is a dotted
`QualifiableIdentifier`; anything being _declared_ (`LhsVariable`, a call's
name, a namespace's name, an import alias) is a bare `Identifier`.

Statements end at a newline, at a `}`, at end of input, or at an explicit `;`.
An explicit `;` lets several statements share a line (`a=b();f();x=y;`), and a
parenthesized call can span lines freely.

### Style blocks

`StyleArgList` (`{ … }`) is shared by every form that takes styling, and holds
any mix of three things:

```
#mystyle{
  #base                  // StyleTag — include another tag's declarations
  color: #ff0000, 12px   // StyleDeclaration — PropertyName ":" styleValue ("," styleValue)*
  "a description"        // bare StringLiteral — the description shortcut
}
```

`styleValue` is `ColorLiteral | NumberLiteral | StringLiteral`. `PropertyName`
is a CSS-style identifier, so `kebab-case`, `snake_case`, `camelCase`, and
`PascalCase` all work. A declaration ends at a newline, at the block's `}`, or
at an explicit `;`, so several can share a line
(`color: #abc; width: 2px`).

A number may carry a unit (`12px`, `1.2%`), but only with no space before it:
`12 px` is an error, not a number followed by an identifier.

### Known limitations

- **A bare CSS keyword is not a style value.** Write `color: "red"`, not
  `color: red`.
- **Import locations are string literals.** `Import` takes a quoted path;
  unquoted forms are left open for a future package repository.

## Development

```sh
pnpm install
pnpm all           # build, then test — the usual one-shot check
pnpm build         # generate dist/ from src/fiz.grammar with Rollup
pnpm test          # run the Mocha test suite
pnpm dev           # watch: rebuild on src/ change, retest on dist/ or test/ change
pnpm format        # Prettier
```

Tests are lezer's own `fileTests` format, in `test/*.txt`. Note that `pnpm test`
reads `dist/`, so a grammar change needs a build before the tests see it —
prefer `pnpm all`.

Requires Node >= 26 and pnpm >= 12. See `AGENTS.md` for the design notes.
