/**
 * Replace all occurrences of Obsidian footnote markers like `[^1]` or `[^note]`
 * in the article body with unique placeholder tokens. These tokens are easier
 * to search for in the browser DOM and avoid accidental replacement of similar
 * text. A token consists of a prefix, the label, and a random suffix to ensure
 * uniqueness even if the same footnote appears multiple times.
 */

/**
 * Inject unique tokens into the article body.
 *
 * @param body The original article body containing footnote markers [^label].
 * @param notes The map of footnote labels to their content.
 * @returns The body with markers replaced by tokens and a map of labels to
 * their generated tokens.
 */
export function injectTokens(body: string, notes: Map<string, string>) {
  let text = body;
  const tokenMap = new Map<string, string>();

  for (const label of notes.keys()) {
    const token = `[[[ZH_NOTE_${label}_${Math.random()
      .toString(36)
      .slice(2, 6)}]]]`;
    tokenMap.set(label, token);
    // Escape special regex characters in the label, then replace [^label].
    const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const marker = new RegExp(`\\[\\^${escaped}\\]`, 'g');
    text = text.replace(marker, token);
  }

  return { text, tokenMap };
}
