import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const blob = new Blob(['audio'], { type: 'audio/mpeg' });
  return {
    blob,
    getOrFetch: vi.fn(async (_key: string, fetcher: () => Promise<unknown>) => {
      await fetcher();
      return { blob, contentType: 'audio/mpeg', fromCache: false };
    }),
    fetchAudioBlob: vi.fn(async (_text: string) => ({ blob, contentType: 'audio/mpeg' })),
    playBlob: vi.fn(async (_text: string, _blob: Blob, _options?: unknown) => {}),
    primeForUserGesture: vi.fn(),
    prefersDirect: false,
  };
});

vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => false } }));
vi.mock('./audioCache', () => ({
  audioCache: { getOrFetch: mocks.getOrFetch },
  buildAudioCacheKey: ({ text }: { text: string }) => `key:${text}`,
}));
vi.mock('./audioServiceForPlatform', () => ({
  audioServiceForPlatform: {
    fetchAudioBlob: mocks.fetchAudioBlob,
    playBlob: mocks.playBlob,
    prefersDirectQueuePlayback: () => mocks.prefersDirect,
  },
}));
vi.mock('./backgroundAudioService', () => ({
  backgroundAudioService: { primeForUserGesture: mocks.primeForUserGesture },
}));

import { playTermAudio, prefetchTermAudio } from './termAudio';

describe('termAudio', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.prefersDirect = false;
  });

  it('prefetches every term through the shared cache', async () => {
    await prefetchTermAudio(['climate change', 'people', 'global warming']);

    expect(mocks.getOrFetch.mock.calls.map(([key]) => key)).toEqual([
      'key:climate change',
      'key:people',
      'key:global warming',
    ]);
    expect(mocks.fetchAudioBlob).toHaveBeenCalledTimes(3);
  });

  it('keeps prefetching after one term fails', async () => {
    mocks.getOrFetch.mockRejectedValueOnce(new Error('network down'));
    await prefetchTermAudio(['a', 'b', 'c']);
    expect(mocks.getOrFetch).toHaveBeenCalledTimes(3);
  });

  it('stops prefetching once aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    await prefetchTermAudio(['a', 'b'], controller.signal);
    expect(mocks.getOrFetch).not.toHaveBeenCalled();
  });

  it('skips prefetching where the platform streams audio directly', async () => {
    mocks.prefersDirect = true;
    await prefetchTermAudio(['a']);
    expect(mocks.getOrFetch).not.toHaveBeenCalled();
  });

  it('plays a term from the cache with the given rate and volume', async () => {
    await playTermAudio('people', { rate: 0.7, volume: 1 });

    expect(mocks.primeForUserGesture).toHaveBeenCalled();
    expect(mocks.getOrFetch).toHaveBeenCalledWith('key:people', expect.any(Function));
    expect(mocks.playBlob).toHaveBeenCalledWith('people', mocks.blob, { rate: 0.7, volume: 1 });
  });
});
