/** Inserts text into a string at a selection and reports where the caret should go (pure; used by the variable chips). */
export function insertAtCursor(text: string, selectionStart: number, selectionEnd: number, insert: string): { text: string; caret: number } {
  const a = Math.max(0, Math.min(selectionStart, text.length));
  const b = Math.max(a, Math.min(selectionEnd, text.length));
  return { text: text.slice(0, a) + insert + text.slice(b), caret: a + insert.length };
}
