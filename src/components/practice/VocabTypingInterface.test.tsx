import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import VocabTypingInterface from './VocabTypingInterface';

const tts = vi.hoisted(() => ({
  pronounceText: vi.fn(async () => {}),
  stopSpeaking: vi.fn(async () => {}),
}));
vi.mock('../../services/audio/TTSEngine', () => ({ ttsEngine: tts }));

const item = {
  english: "Moore's Law",
  difficulty: 'hard',
  category: 'pte-hard-wfd-vocabulary',
  /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
} as any;

const setup = async () => {
  const onNext = vi.fn();
  const onPrevious = vi.fn();
  const onComplete = vi.fn();
  const user = userEvent.setup();
  render(
    <VocabTypingInterface item={item} onNext={onNext} onPrevious={onPrevious} onComplete={onComplete} />
  );
  await user.click(screen.getByRole('button', { name: /play audio/i }));
  const input = screen.getByPlaceholderText(/type the word\/phrase here/i);
  await waitFor(() => expect(input).not.toBeDisabled());
  return { user, input, onNext, onPrevious, onComplete };
};

describe('VocabTypingInterface', () => {
  it('keeps the first play when Play Audio is the first click on the page', async () => {
    await setup();
    expect(screen.getByRole('button', { name: /play audio \(1\/5\)/i })).toBeInTheDocument();
  });

  it('submits an exact match without a click and then moves to the next item', async () => {
    const { user, input, onNext, onComplete } = await setup();

    await user.type(input, "Moore's Law");

    expect(await screen.findByText('✓ Perfect!')).toBeInTheDocument();
    expect(onComplete).toHaveBeenCalledWith(true);
    await waitFor(() => expect(onNext).toHaveBeenCalledTimes(1), { timeout: 2000 });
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
