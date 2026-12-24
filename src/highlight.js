import { styleTags, tags as t } from "@lezer/highlight";

/* A plain node selector (`Call:`) only reaches text the node holds directly,
   and in this grammar every node's text sits in child nodes — punctuation
   like "#" and "(" are token nodes too. Name the child to tag a name. */
export const fizHighlighting = styleTags({
  // Declared names are bare Identifiers; referenced ones are qualifiable.
  "LhsVariable/Identifier": t.definition(t.variableName),
  "RhsVariable/QualifiableIdentifier/Identifier": t.variableName,
  "Call/Identifier": t.function(t.variableName),
  "Namespace/Identifier": t.definition(t.namespace),
  "StyleTagDeclaration/Identifier": t.definition(t.tagName),
  "StyleTag/QualifiableIdentifier/Identifier": t.tagName,
  "RendererDirective/Identifier": t.processingInstruction,
  "AboutNote/Identifier": t.annotation,
  LineComment: t.lineComment,
  BlockComment: t.blockComment,
  PropertyName: t.propertyName,
  NumberLiteral: t.number,
  StringLiteral: t.string,
  ColorLiteral: t.color,
  Unit: t.unit,
  "( )": t.paren,
  "{ }": t.brace,
  "[ ]": t.squareBracket,
  ":": t.punctuation,
  ", ;": t.separator,
  ".": t.derefOperator,
});
