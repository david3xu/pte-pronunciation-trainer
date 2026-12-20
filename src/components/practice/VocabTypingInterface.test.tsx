import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import VocabTypingInterface from './VocabTypingInterface';

const tts = vi.hoisted(() => ({
  pronounceText: vi.fn(async () => {}),
  stopSpeaking: vi.fn(async () => {}),
  cleanTextForTTS: vi.fn((text: string) => text),
}));
vi.mock('../../services/audio/TTSEngine', () => ({ ttsEngine: tts }));

const termAudio = vi.hoisted(() => ({
  prefetchTermAudio: vi.fn(async () => ({ failed: 0 })),
}));
vi.mock('../../services/audio/termAudio', () => termAudio);

const item = {
  english: "Moore's Law",
  difficulty: 'hard',
  category: 'pte-hard-wfd-vocabulary',
  /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
} as any;

/* eslint-disable-next-line @typescript-eslint/no-explicit-any */
const nextItem = { english: 'laboratory', difficulty: 'hard' } as any;
const upcomingItems = [nextItem, { english: 'strain' }, { word: '**thorough**' }];

const setup = async (extraProps: { upcomingItems?: readonly unknown[] } = {}) => {
  tts.pronounceText.mockClear();
  termAudio.prefetchTermAudio.mockClear();
  const onNext = vi.fn();
  const onPrevious = vi.fn();
  const onComplete = vi.fn();
  const user = userEvent.setup();
  const props = { onNext, onPrevious, onComplete, ...extraProps };
  const { rerender } = render(<VocabTypingInterface item={item} {...props} />);
  await user.click(screen.getByRole('button', { name: /play audio/i }));
  const input = screen.getByPlaceholderText(/type the word\/phrase here/i);
  await waitFor(() => expect(input).not.toBeDisabled());
  return { user, input, onNext, onPrevious, onComplete, rerender, props };
};

describe('VocabTypingInterface', () => {
  it('keeps the first play when Play Audio is the first click on the page', async () => {
    await setup();
    expect(screen.getByRole('button', { name: /play audio \(1\/5\)/i })).toBeInTheDocument();
  });

  it('goes straight to the next item on an exact match and plays it at once', async () => {
    const { user, input, onNext, onComplete, rerender, props } = await setup({ upcomingItems });

    await user.type(input, "Moore's Law");

    expect(onComplete).toHaveBeenCalledWith(true);
    expect(onNext).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('✓ Perfect!')).not.toBeInTheDocument();

    // The parent moves to the next item; it plays without a click.
    tts.pronounceText.mockClear();
    rerender(<VocabTypingInterface item={nextItem} {...props} upcomingItems={upcomingItems.slice(1)} />);

    await waitFor(() => expect(tts.pronounceText).toHaveBeenCalledWith('laboratory', 'en-US', expect.anything()));
    expect(screen.getByPlaceholderText(/type the word\/phrase here/i)).toHaveValue('');
    expect(screen.getByPlaceholderText(/type the word\/phrase here/i)).not.toBeDisabled();
    expect(screen.getByText(/1\/5/)).toBeInTheDocument();
  });

  it('shows the result for an exact match on the last item', async () => {
    const { user, input, onNext, onComplete } = await setup({ upcomingItems: [] });

    await user.type(input, "Moore's Law");

    expect(await screen.findByText('✓ Perfect!')).toBeInTheDocument();
    expect(onComplete).toHaveBeenCalledWith(true);
    expect(onNext).not.toHaveBeenCalled();
  });

  it('preloads the audio for this item and the next three', async () => {
    await setup({ upcomingItems });

    expect(termAudio.prefetchTermAudio).toHaveBeenCalledWith(
      ["Moore's Law", 'laboratory', 'strain', 'thorough'],
      expect.any(AbortSignal),
    );
  });

  it('does not submit while the answer only partly matches', async () => {
    const { user, input, onComplete } = await setup();

    await user.type(input, "Moore's La");

    expect(onComplete).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /submit answer/i })).toBeInTheDocument();
  });

  it('stays on a wrong answer after a manual submit', async () => {
    const { user, input, onNext, onComplete } = await setup();

    await user.type(input, 'moores law{Enter}');

    expect(onComplete).toHaveBeenCalledWith(false);
    await new Promise((resolve) => setTimeout(resolve, 1100));
    expect(onNext).not.toHaveBeenCalled();
  });

  it('treats commas, full stops and arrows typed in the answer box as text', async () => {
    const { user, input, onNext, onPrevious } = await setup();

    await user.type(input, 'a,b.c{ArrowLeft}{ArrowRight}');

    expect(input).toHaveValue('a,b.c');
    expect(onPrevious).not.toHaveBeenCalled();
    expect(onNext).not.toHaveBeenCalled();
  });
});
