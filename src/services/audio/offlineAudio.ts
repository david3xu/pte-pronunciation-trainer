/**
 * Automatic offline audio download.
 *
 * After sign-in, while the app is open and online, every dataset's spoken
 * audio is fetched into the shared on-device audio cache: vocabulary words
 * and sentences exactly as the auto-play queue speaks them, and every term of
 * the typing tasks. The dataset in use goes first, then the rest. Audio
 * already on the device is never fetched again, and a dataset whose audio has
 * all been saved is recorded so later launches skip it without checking each
 * clip.
 *
 * Practice content itself is precached by the service worker, so with this
 * audio on the device every PTE question set works without internet.
 */

import { appConfig } from '../../config/AppConfig';
import { getItemSpokenText } from '../../utils/spokenText';
import { getTypingTerms } from '../../utils/typingTerms';
import { isPracticeMode, loadDataset } from '../dataset/datasetLoader';
import { canUseTermAudioCache, prefetchTermAudio } from './termAudio';

/** Bump to download everything again (e.g. after a voice change). */
const DOWNLOAD_VERSION = 'v1';
const DONE_KEY_PREFIX = `pte-offline-audio:${DOWNLOAD_VERSION}:`;

/** Wait before starting, so the first audio the user plays is not queued behind it. */
const START_DELAY_MS = 5_000;

interface DatasetItem {
  answer?: unknown;
}

/** Every text spoken for a dataset's items, deduplicated, in item order. */
export function collectSpokenTexts(datasetId: string, items: readonly unknown[]): string[] {
  const texts = new Set<string>();
  for (const item of items) {
    if (isPracticeMode(datasetId)) {
      const answer = (item as DatasetItem).answer;
      if (typeof answer === 'string') {
        for (const term of getTypingTerms(answer)) texts.add(term.text);
      }
    } else {
      const text = getItemSpokenText(item as Parameters<typeof getItemSpokenText>[0]);
      if (text.trim()) texts.add(text);
    }
  }
  return [...texts];
}

/** Dataset ids to download, the one in use first. */
export function getDownloadOrder(priorityDatasetId?: string): string[] {
  const byMode = appConfig.get<Record<string, string>>('data.paths.byMode') ?? {};
  const ids = Object.keys(byMode);
  if (!priorityDatasetId) return ids;
  return [priorityDatasetId, ...ids.filter((id) => id !== priorityDatasetId)];
}

function doneMarker(datasetId: string, clipCount: number): { key: string; value: string } {
  return { key: `${DONE_KEY_PREFIX}${datasetId}`, value: String(clipCount) };
}

function isDone(datasetId: string, clipCount: number): boolean {
  const { key, value } = doneMarker(datasetId, clipCount);
  try {
    return localStorage.getItem(key) === value;
  } catch {
    return false;
  }
}

function markDone(datasetId: string, clipCount: number): void {
  const { key, value } = doneMarker(datasetId, clipCount);
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage full or blocked: the next launch re-checks this dataset instead.
  }
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => {
      clearTimeout(timer);
      resolve();
    }, { once: true });
  });
}

function waitUntilOnline(signal: AbortSignal): Promise<void> {
  if (typeof navigator === 'undefined' || navigator.onLine !== false) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      window.removeEventListener('online', done);
      resolve();
    };
    window.addEventListener('online', done);
    signal.addEventListener('abort', done, { once: true });
  });
}

export interface OfflineAudioDownloadOptions {
  readonly priorityDatasetId?: string;
  readonly signal: AbortSignal;
  readonly startDelayMs?: number;
}

/**
 * Download every dataset's audio into the cache. Resolves when finished or
 * aborted. Stops early if a whole dataset fails (signed out, server down),
 * leaving the rest for the next launch.
 */
export async function downloadAllAudioForOffline(options: OfflineAudioDownloadOptions): Promise<void> {
  const { signal } = options;
  if (!canUseTermAudioCache()) return;

  await wait(options.startDelayMs ?? START_DELAY_MS, signal);

  // Ask the browser to keep this storage rather than clear it under pressure
  // or after a long gap in use. Best effort: unsupported or refused is fine.
  void navigator.storage?.persist?.().catch(() => false);

  for (const datasetId of getDownloadOrder(options.priorityDatasetId)) {
    if (signal.aborted) return;
    await waitUntilOnline(signal);
    if (signal.aborted) return;

    let texts: string[];
    try {
      const { items } = await loadDataset(datasetId, { signal });
      texts = collectSpokenTexts(datasetId, items);
    } catch {
      continue;
    }
    if (texts.length === 0 || isDone(datasetId, texts.length)) continue;

    const { failed } = await prefetchTermAudio(texts, signal);
    if (signal.aborted) return;
    if (failed === 0) {
      markDone(datasetId, texts.length);
    } else if (failed === texts.length) {
      return;
    }
  }
}
