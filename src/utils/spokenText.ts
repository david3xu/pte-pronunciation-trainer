/**
 * The text the app speaks for a dataset item.
 *
 * Shared by the auto-play queue and the offline audio download, so the audio
 * downloaded for an item is cached under exactly the key playback looks up.
 */

import { cleanText } from './textUtils';

export interface SpokenTextSource {
  fullText?: string;
  word?: string;
  english?: string;
  sentence?: string;
  question?: string;
}

/** Raw spoken text for an item, or undefined when it has none. */
export function getItemText(item: SpokenTextSource): string | undefined {
  if (item.fullText) return item.fullText.replace(/\|/g, ' ');
  if (item.word) return item.word;
  if (item.english) return item.english;
  if (item.sentence) return item.sentence;
  if (item.question) return item.question;
  return undefined;
}

/** Cleaned spoken text for an item, '' when it has none. */
export function getItemSpokenText(item: SpokenTextSource): string {
  return cleanText(getItemText(item) || '');
}
