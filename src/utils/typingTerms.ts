/**
 * Term boundaries in a comma-separated typing target such as
 * "climate change, people, global warming".
 *
 * Typing practice speaks each term when the cursor reaches its first letter,
 * so this returns the index of that letter in the target text alongside the
 * term itself.
 */

export interface TypingTerm {
  /** Index of the term's first non-space character in the target text. */
  readonly start: number;
  /** The term, trimmed, without its separating comma. */
  readonly text: string;
}

export function getTypingTerms(targetText: string): TypingTerm[] {
  const terms: TypingTerm[] = [];
  let segmentStart = 0;

  for (let index = 0; index <= targetText.length; index++) {
    if (index < targetText.length && targetText[index] !== ',') {
      continue;
    }
    const segment = targetText.slice(segmentStart, index);
    const leading = segment.length - segment.trimStart().length;
    const text = segment.trim();
    if (text.length > 0) {
      terms.push({ start: segmentStart + leading, text });
    }
    segmentStart = index + 1;
  }

  return terms;
}
