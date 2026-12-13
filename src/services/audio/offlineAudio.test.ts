import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  datasets: {} as Record<string, unknown[]>,
  prefetch: vi.fn(async (_texts: readonly string[], _signal?: AbortSignal) => ({ failed: 0 })),
}));

vi.mock('../../config/AppConfig', () => ({
  appConfig: {
    get: (path: string) => (path === 'data.paths.byMode'
      ? { 'pte-beginner': 'a.json', 'essay-b1-terms': 'b.json', 'pte-advanced': 'c.json' }
      : undefined),
  },
}));
vi.mock('../dataset/datasetLoader', () => ({
  isPracticeMode: (id: string) => id === 'essay-b1-terms',
  loadDataset: vi.fn(async (id: string) => ({ mode: id, items: mocks.datasets[id] ?? [] })),
}));
vi.mock('./termAudio', () => ({
  canUseTermAudioCache: () => true,
  prefetchTermAudio: mocks.prefetch,
}));

import { collectSpokenTexts, downloadAllAudioForOffline, getDownloadOrder } from './offlineAudio';

const run = (priorityDatasetId?: string) =>
  downloadAllAudioForOffline({ priorityDatasetId, signal: new AbortController().signal, startDelayMs: 0 });

describe('offlineAudio', () => {
  beforeEach(() => {
    localStorage.clear();
    mocks.prefetch.mockClear();
    mocks.datasets = {
      'pte-beginner': [{ word: 'climate' }, { word: 'climate' }, { word: 'policy' }],
      'essay-b1-terms': [{ answer: 'climate change, people' }],
      'pte-advanced': [{ word: 'mitigation' }],
    };
  });

  it('collects vocabulary words once each and typing terms from answers', () => {
    expect(collectSpokenTexts('pte-beginner', mocks.datasets['pte-beginner']!)).toEqual(['climate', 'policy']);
    expect(collectSpokenTexts('essay-b1-terms', mocks.datasets['essay-b1-terms']!)).toEqual(['climate change', 'people']);
  });

  it('puts the dataset in use first', () => {
    expect(getDownloadOrder('pte-advanced')).toEqual(['pte-advanced', 'pte-beginner', 'essay-b1-terms']);
  });

  it('downloads every dataset, the one in use first', async () => {
    await run('essay-b1-terms');
    expect(mocks.prefetch.mock.calls.map(([texts]) => texts)).toEqual([
      ['climate change', 'people'],
      ['climate', 'policy'],
      ['mitigation'],
    ]);
  });

  it('skips datasets already fully downloaded on a later launch', async () => {
    await run();
    mocks.prefetch.mockClear();
    await run();
    expect(mocks.prefetch).not.toHaveBeenCalled();
  });

  it('retries a dataset next launch when some clips failed', async () => {
    mocks.prefetch.mockResolvedValueOnce({ failed: 1 });
    await run();
    mocks.prefetch.mockClear();
    await run();
    expect(mocks.prefetch.mock.calls.map(([texts]) => texts)).toEqual([['climate', 'policy']]);
  });

  it('stops when a whole dataset fails (signed out or server down)', async () => {
    mocks.prefetch.mockResolvedValueOnce({ failed: 2 });
    await run();
    expect(mocks.prefetch).toHaveBeenCalledTimes(1);
  });

  it('does nothing once aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    await downloadAllAudioForOffline({ signal: controller.signal, startDelayMs: 0 });
    expect(mocks.prefetch).not.toHaveBeenCalled();
  });
});
