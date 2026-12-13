/**
 * Low-latency speech for the terms in typing practice.
 *
 * Generating a term's audio takes a full server round trip (sign-in check plus
 * Azure synthesis). Typing practice knows every term up front, so it prefetches
 * them into the shared audio cache when an item opens. When the cursor reaches
 * a term its audio is usually already on the device and plays at once.
 *
 * Uses the same cache and fetch/play primitives as the vocabulary audio queue.
 * The cache dedupes in-flight requests, so a term the cursor reaches while its
 * prefetch is still running waits for that request rather than sending another.
 */

import { Capacitor } from '@capacitor/core';
import { audioCache, buildAudioCacheKey } from './audioCache';
import { audioServiceForPlatform } from './audioServiceForPlatform';
import { backgroundAudioService } from './backgroundAudioService';

/** Terms fetched at the same time while prefetching. */
const PREFETCH_CONCURRENCY = 2;

function termKey(text: string): string {
  // Rate is applied at playback, not synthesis, so it is left out of the key:
  // changing the speed setting must not throw the prefetched audio away.
  return buildAudioCacheKey({ text });
}

function fetchTerm(text: string) {
  return audioCache.getOrFetch(termKey(text), () => audioServiceForPlatform.fetchAudioBlob(text));
}

/** Whether this platform can play cached blobs (the native app streams instead). */
export function canUseTermAudioCache(): boolean {
  const service = audioServiceForPlatform as { prefersDirectQueuePlayback?: () => boolean };
  return !service.prefersDirectQueuePlayback?.();
}

/**
 * Fetch every term into the cache, in order, a couple at a time. Failures are
 * ignored: playback falls back to fetching on demand. Stops when `signal`
 * aborts (the item changed or typing practice closed).
 */
export async function prefetchTermAudio(terms: readonly string[], signal?: AbortSignal): Promise<void> {
  if (!canUseTermAudioCache()) return;
  let next = 0;
  const worker = async () => {
    while (next < terms.length && !signal?.aborted) {
      const text = terms[next++];
      if (!text) continue;
      try {
        await fetchTerm(text);
      } catch {
        // Ignored: the term is fetched again when the cursor reaches it.
      }
    }
  };
  await Promise.all(Array.from({ length: PREFETCH_CONCURRENCY }, worker));
}

/**
 * Speak one term, from the cache when it is there. Rejects if the audio could
 * not be fetched or played, so the caller can fall back to the TTS engine.
 */
export async function playTermAudio(text: string, options: { rate?: number; volume?: number } = {}): Promise<void> {
  if (!Capacitor.isNativePlatform()) {
    // Same priming TTSEngine does, so a play() after an await is still
    // allowed on mobile Safari.
    backgroundAudioService.primeForUserGesture();
  }
  const { blob } = await fetchTerm(text);
  await audioServiceForPlatform.playBlob(text, blob, options);
}
