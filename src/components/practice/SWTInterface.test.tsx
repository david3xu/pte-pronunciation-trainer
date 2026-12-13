import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import TypingInterface from './SWTInterface';

const tts = vi.hoisted(() => ({
  pronounceText: vi.fn(async () => {}),
  stopSpeaking: vi.fn(async () => {}),
}));
vi.mock('../../services/audio/TTSEngine', () => ({ ttsEngine: tts }));
const termAudio = vi.hoisted(() => ({
  playTermAudio: vi.fn(async (_text: string, _options?: unknown) => {}),
  prefetchTermAudio: vi.fn(async (_terms: readonly string[], _signal?: AbortSignal) => {}),
}));
vi.mock('../../services/audio/termAudio', () => termAudio);

// The interface takes its writing task explicitly, so bind the task once here
// instead of repeating it at every render call. The behaviour under test is
// task-neutral; the fixture below is a synthetic answer-typing item.
/* eslint-disable-next-line @typescript-eslint/no-explicit-any */
const SWTInterface = (props: any) => <TypingInterface typingMode="essay-b1-terms" {...props} />;

// Pure typing metrics logic is task-neutral and tested on its own in
// src/utils/typingPracticeMetrics.test.ts. These tests cover the component:
// rendering the target text, live progress while typing, and completion.

// Deliberately avoids the words "sentence" and "words" in the target text
// itself, so a test asserting those PTE-validation words are absent cannot
// collide with the target content being displayed.
const sampleItem = {
  id: 'swt-1',
  title: 'Sample Passage',
  passage: 'This is the original reference passage that should never be the typing target.',
  answer: 'Type this exact model answer for practice.',
  wordCount: 4,
  sourceSet: 'swt-answer-typing',
  metadata: {
    difficulty: 'easy' as const,
    category: 'pte-swt' as const,
    source: 'pte-swt',
    tags: ['swt', 'answer-typing', 'monkeytype'],
  },
};

const getTypingInput = () => screen.getByLabelText(/type the target text/i);

describe('SWTInterface', () => {
  it('uses item.answer as the typing target, not item.passage', () => {
    /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
    render(<SWTInterface item={sampleItem as any} />);
    // The target is rendered one character per span, so it cannot be found
    // as a single text node; check the concatenated text of its container.
    expect(screen.getByTestId('typing-target')).toHaveTextContent(sampleItem.answer);
  });

  it('keeps the passage collapsed and not visible as the central target by default', () => {
    /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
    render(<SWTInterface item={sampleItem as any} />);
    expect(screen.queryByText(sampleItem.passage)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /show reference passage/i })).toBeInTheDocument();
  });

  it('does not show a reference passage control for answer-only source data', () => {
    /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
    render(<SWTInterface item={{ ...sampleItem, passage: '' } as any} />);
    expect(screen.queryByRole('button', { name: /show reference passage/i })).not.toBeInTheDocument();
  });

  it('reveals the passage only as a small reference when explicitly toggled', async () => {
    const user = userEvent.setup();
    /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
    render(<SWTInterface item={sampleItem as any} />);
    await user.click(screen.getByRole('button', { name: /show reference passage/i }));
    expect(screen.getByText(sampleItem.passage)).toBeInTheDocument();
  });

  it('typing correct characters advances progress and does not increase the error count', async () => {
    const user = userEvent.setup();
    /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
    render(<SWTInterface item={sampleItem as any} />);

    await user.type(getTypingInput(), 'Type this');

    expect(screen.getByTestId('typing-error-count')).toHaveTextContent('0');
    // "Type this" is 9 of 44 characters in the target.
    expect(screen.getByTestId('typing-progress-percent')).toHaveTextContent(
      `${Math.round((9 / sampleItem.answer.length) * 100)}%`
    );
  });

  it('wrong characters count as errors without ending the attempt', async () => {
    const user = userEvent.setup();
    /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
    render(<SWTInterface item={sampleItem as any} />);

    await user.type(getTypingInput(), 'Xype');

    expect(screen.getByTestId('typing-error-count')).toHaveTextContent('1');
    expect(getTypingInput()).toBeInTheDocument(); // still in the typing view, not finished
  });

  it('uses distinct Monkeytype-style colors for wrong, correct, current, and untyped characters', async () => {
    const user = userEvent.setup();
    /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
    render(<SWTInterface item={sampleItem as any} />);

    await user.type(getTypingInput(), 'Xy');

    const chars = Array.from(screen.getByTestId('typing-target').querySelectorAll('span'));
    expect(screen.getByTestId('typing-target')).toHaveStyle({
      backgroundColor: '#ffffff',
      borderColor: '#e2e8f0',
    });
    expect(chars[0]).toHaveStyle({ color: '#dc2626' }); // wrong
    expect(chars[1]).toHaveStyle({ color: '#172033' }); // correct
    expect(chars[2]).toHaveStyle({ color: '#475569', backgroundColor: '#eef2ff' }); // current
    expect(chars[3]).toHaveStyle({ color: '#475569' }); // untyped
  });

  it('shows no PTE validity language anywhere: no words/sentences bounds, no Valid/Invalid', async () => {
    const user = userEvent.setup();
    /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
    render(<SWTInterface item={sampleItem as any} />);
    await user.type(getTypingInput(), sampleItem.answer);

    expect(screen.queryByText(/valid/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/invalid/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/sentence/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/\bwords\b/i)).not.toBeInTheDocument();
  });

  it('renders WPM, accuracy, errors, time, and Completed status in results once the target is fully typed', async () => {
    const user = userEvent.setup();
    /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
    render(<SWTInterface item={sampleItem as any} />);

    await user.type(getTypingInput(), sampleItem.answer);

    expect(screen.getByText('Results')).toBeInTheDocument();
    expect(screen.getByText(/wpm/i)).toBeInTheDocument();
    expect(screen.getByText('100%')).toBeInTheDocument(); // fully correct, 100% accuracy
    expect(screen.getByText(/accuracy/i)).toBeInTheDocument();
    expect(screen.getByText(/time/i)).toBeInTheDocument();
    expect(screen.getByText('Completed')).toBeInTheDocument();
  });

  it('reaches a real Incomplete results state via Finish early, not just a silent recording', async () => {
    const user = userEvent.setup();
    /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
    render(<SWTInterface item={sampleItem as any} />);

    await user.type(getTypingInput(), 'Type this');
    await user.click(screen.getByRole('button', { name: /finish early/i }));

    expect(screen.getByText('Results')).toBeInTheDocument();
    expect(screen.getByText('Incomplete')).toBeInTheDocument();
    expect(screen.queryByText('Completed')).not.toBeInTheDocument();
  });

  it('records the completed session item with the answer as item_text, the typed input as user_response, accuracy as score, and typing stats in feedback', async () => {
    const recordItem = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
    render(<SWTInterface item={sampleItem as any} sessionManager={{ recordItem } as any} />);

    await user.type(getTypingInput(), sampleItem.answer);

    expect(recordItem).toHaveBeenCalledWith(
      expect.objectContaining({
        item_text: sampleItem.answer,
        user_response: sampleItem.answer,
        score: 100,
        is_correct: true,
        item_type: 'passage',
        feedback: expect.stringMatching(/wpm.*100% accuracy.*0 errors/i),
      })
    );
  });

  it('records an incomplete attempt with is_correct false when navigating away mid-typing', async () => {
    const recordItem = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
    render(
      <SWTInterface
        item={sampleItem as any}
        sessionManager={{ recordItem } as any}
        onNext={() => {}}
      />
    );

    await user.type(getTypingInput(), 'Type this');
    await user.click(screen.getByRole('button', { name: /^next$/i }));

    expect(recordItem).toHaveBeenCalledWith(
      expect.objectContaining({
        user_response: 'Type this',
        is_correct: false,
        feedback: expect.stringContaining('incomplete'),
      })
    );
  });

  describe('speaking terms at the cursor', () => {
    const termItem = { ...sampleItem, id: 'terms-1', answer: 'climate change, people, global warming' };

    it('speaks the first term as soon as the item loads', () => {
      termAudio.playTermAudio.mockClear();
      /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
      render(<SWTInterface item={termItem as any} />);
      expect(termAudio.playTermAudio).toHaveBeenCalledTimes(1);
      expect(termAudio.playTermAudio).toHaveBeenLastCalledWith('climate change', expect.objectContaining({ rate: expect.any(Number) }));
    });

    it('speaks the next term only when the cursor reaches its first letter', async () => {
      const user = userEvent.setup();
      /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
      render(<SWTInterface item={termItem as any} />);
      termAudio.playTermAudio.mockClear();

      await user.type(getTypingInput(), 'climate change,');
      expect(termAudio.playTermAudio).not.toHaveBeenCalled();

      await user.type(getTypingInput(), ' ');
      expect(termAudio.playTermAudio).toHaveBeenCalledTimes(1);
      expect(termAudio.playTermAudio).toHaveBeenLastCalledWith('people', expect.objectContaining({ rate: expect.any(Number) }));

      await user.type(getTypingInput(), 'people, ');
      expect(termAudio.playTermAudio).toHaveBeenCalledTimes(2);
      expect(termAudio.playTermAudio).toHaveBeenLastCalledWith('global warming', expect.objectContaining({ rate: expect.any(Number) }));
    });

    it('holds the first term until the first keystroke when the page has had no interaction', async () => {
      const user = userEvent.setup();
      Object.defineProperty(navigator, 'userActivation', {
        configurable: true,
        value: { hasBeenActive: false, isActive: false },
      });
      try {
        termAudio.playTermAudio.mockClear();
        /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
        render(<SWTInterface item={termItem as any} />);
        expect(termAudio.playTermAudio).not.toHaveBeenCalled();

        await user.type(getTypingInput(), 'c');
        expect(termAudio.playTermAudio).toHaveBeenCalledTimes(1);
        expect(termAudio.playTermAudio).toHaveBeenLastCalledWith('climate change', expect.objectContaining({ rate: expect.any(Number) }));
      } finally {
        delete (navigator as { userActivation?: unknown }).userActivation;
      }
    });

    it('prepares every term in advance when the item opens', () => {
      termAudio.prefetchTermAudio.mockClear();
      /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
      render(<SWTInterface item={termItem as any} />);
      expect(termAudio.prefetchTermAudio).toHaveBeenCalledWith(
        ['climate change', 'people', 'global warming'],
        expect.any(AbortSignal),
      );
    });

    it('falls back to the TTS engine when the prepared audio cannot play', async () => {
      tts.pronounceText.mockClear();
      termAudio.playTermAudio.mockRejectedValueOnce(new Error('network down'));
      /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
      render(<SWTInterface item={termItem as any} />);
      await waitFor(() =>
        expect(tts.pronounceText).toHaveBeenCalledWith('climate change', 'en-US', expect.any(Number)),
      );
    });
  });
});
