/**
 * The placeholders the extension's redaction puts in place of what it removes
 * (`<REDACTED>`, `<REDACTED-EMAIL>`, `<REDACTED-TITLE>`). Plain-text redaction
 * blanks any value under a key such as `screenTokenFunction` or
 * `screenToken`, so a published value with one in it is not the customer's.
 */
const PLACEHOLDER = /<REDACTED(?:-[A-Z]+)?>/;

export function hasRedactionPlaceholder(text: string): boolean {
  return PLACEHOLDER.test(text);
}
