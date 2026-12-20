/**
 * VocabTypingInterface Component
 *
 * Practice interface for vocabulary typing - similar to WFD but for vocabulary items.
 * Features:
 * - Audio playback with TTS
 * - Text input for typing the word/phrase
 * - Word-by-word validation
 * - Real-time feedback with accuracy scoring
 */

import {
    CheckCircledIcon,
    ChevronLeftIcon,
    ChevronRightIcon,
    CounterClockwiseClockIcon,
    CrossCircledIcon,
    PlayIcon,
    ReloadIcon,
} from '@radix-ui/react-icons';
import { Badge, Button, Card, Flex, Separator, Text } from '@radix-ui/themes';
import React, { useEffect, useRef, useState } from 'react';
import { ttsEngine } from '../../services/audio/TTSEngine';
import { prefetchTermAudio } from '../../services/audio/termAudio';
import type { SessionManager } from '../../services/session/sessionManager';
import { useSettings } from '../../stores';
import type { ItemType } from '../../types/database';
import type { VocabularyTerm } from '../../types/dataset.types';
import { cleanText } from '../../utils/textUtils';

interface VocabTypingInterfaceProps {
  item: VocabularyTerm;
  sessionManager?: SessionManager;
  onNext?: () => void;
  onPrevious?: () => void;
  onComplete?: (isCorrect?: boolean) => void;
  currentIndex?: number;
  totalItems?: number;
  /** The next few items, whose audio is preloaded so it plays without waiting. */
  upcomingItems?: readonly unknown[];
}

interface FeedbackData {
  accuracy: number;
  correctWords: string[];
  missedWords: string[];
  extraWords: string[];
  userInput: string;
  correctText: string;
  isExactMatch: boolean;
}

/** The word or phrase an item asks for, without markdown bold markers. */
function getItemEnglish(item: unknown): string {
  if (!item || typeof item !== 'object') return '';
  const raw = item as { word?: unknown; english?: unknown };
  const text = typeof raw.word === 'string' ? raw.word : typeof raw.english === 'string' ? raw.english : '';
  return text.replace(/\*\*/g, '').trim();
}

/** The exact text played for an item, so preloaded audio matches what is played. */
function getSpokenText(english: string): string {
  return ttsEngine.cleanTextForTTS(cleanText(english));
}

const VocabTypingInterface: React.FC<VocabTypingInterfaceProps> = ({
  item,
  sessionManager,
  onNext,
  onPrevious,
  onComplete,
  currentIndex,
  totalItems,
  upcomingItems,
}) => {
  const settings = useSettings();
  const [isPlaying, setIsPlaying] = useState(false);
  const [playCount, setPlayCount] = useState(0);
  const [userInput, setUserInput] = useState('');
  const [feedback, setFeedback] = useState<FeedbackData | null>(null);
  const [hasSubmitted, setHasSubmitted] = useState(false);
  const [hasUserInteracted, setHasUserInteracted] = useState(false); // Track user interaction

  // Use ref for initial mount (doesn't trigger re-renders)
  const isInitialMountRef = useRef(true);
  const inputRef = useRef<HTMLInputElement>(null);

  // Get vocabulary data - handle markdown bold markers, supporting both data formats
  const rawItem = item as any;
  const english = getItemEnglish(item);
  const difficulty = item?.difficulty || 'normal';
  const category = item?.category || '';

  // Handle both flat IPA structure and nested pronunciation object
  const ipaText = rawItem.ipa?.british ||
                 rawItem.ipa?.american ||
                 rawItem.ipa?.single ||
                 rawItem.pronunciation?.british?.ipa ||
                 rawItem.pronunciation?.american?.ipa ||
                 '';

  // Maximum plays allowed
  const MAX_PLAYS = 5;

  // Set when an exact match moves on, so the next item plays at once.
  const playOnNextItemRef = useRef(false);

  // Preload this item's audio and the next three, so playing does not wait
  // for the server. Already saved audio is not fetched again.
  const preloadKey = [english, ...(upcomingItems ?? []).map(getItemEnglish)]
    .filter((text) => text)
    .map(getSpokenText)
    .join('\n');
  useEffect(() => {
    if (!preloadKey) return undefined;
    const controller = new AbortController();
    void prefetchTermAudio(preloadKey.split('\n'), controller.signal);
    return () => controller.abort();
  }, [preloadKey]);

  // Handle audio playback
  const playCurrentItem = () => {
    const cleanedText = cleanText(english);
    return ttsEngine.pronounceText(cleanedText, 'en-US', settings.ttsRate);
  };

  const handlePlay = async () => {
    if (isPlaying || playCount >= MAX_PLAYS) return;

    // Mark that user has interacted (allows future auto-plays)
    if (!hasUserInteracted) {
      setHasUserInteracted(true);
    }

    setIsPlaying(true);
    setPlayCount((prev) => prev + 1);

    // Add timeout to prevent infinite "Playing..." state
    // Set to 12 seconds (TTSEngine has 8s safety timeout)
    const timeoutId = setTimeout(() => {
      console.warn('[VocabTypingInterface] TTS timeout - audio may have failed to play');
      setIsPlaying(false);
    }, 12000); // 12 second timeout (gives TTSEngine safety timeout time to work)

    try {
      await playCurrentItem();
    } catch (error) {
      console.error('[VocabTypingInterface] Playback error:', error);
    } finally {
      clearTimeout(timeoutId); // Clear timeout if TTS completes normally
      setIsPlaying(false);
    }
  };

  // Compare user input with correct text
  const compareWords = (userText: string, correctText: string): FeedbackData => {
    // Normalize: lowercase, remove extra spaces, punctuation
    const normalize = (text: string) =>
      text
        .toLowerCase()
        .replace(/[^\w\s]/g, '') // Remove punctuation
        .replace(/\s+/g, ' ') // Normalize spaces
        .trim();

    const userNormalized = normalize(userText);
    const correctNormalized = normalize(correctText);

    // Check for exact match
    // STRICT MATCH: Compare original strings (trimmed) to ensure 100% match including case and punctuation
    const isExactMatch = userText.trim() === correctText.trim();

    const userWords = userNormalized.split(' ').filter((w) => w);
    const correctWords = correctNormalized.split(' ').filter((w) => w);

    // Find correct, missed, and extra words
    const correct: string[] = [];
    const missed: string[] = [];
    const extra: string[] = [];

    // Check each correct word
    const userWordsCopy = [...userWords];
    correctWords.forEach((word) => {
      const index = userWordsCopy.indexOf(word);
      if (index !== -1) {
        correct.push(word);
        userWordsCopy.splice(index, 1);
      } else {
        missed.push(word);
      }
    });

    // Remaining user words are extras
    extra.push(...userWordsCopy);

    // Calculate accuracy (correct words / total correct words * 100)
    const accuracy = correctWords.length > 0
      ? Math.round((correct.length / correctWords.length) * 100)
      : 0;

    return {
      accuracy,
      correctWords: correct,
      missedWords: missed,
      extraWords: extra,
      userInput: userText.trim(),
      correctText,
      isExactMatch,
    };
  };

  // Save the attempt to the session and mark the item done.
  const recordAttempt = async (text: string, feedbackData: FeedbackData) => {
    if (onComplete) {
      onComplete(feedbackData.isExactMatch);
    }

    if (sessionManager) {
      try {
        const itemId = `vocab-${english.replace(/\s+/g, '-').toLowerCase()}-${Date.now()}`;
        await sessionManager.recordItem({
          item_id: itemId,
          item_type: 'word' as ItemType,
          item_text: english,
          user_response: text.trim(),
          score: feedbackData.accuracy,
          is_correct: feedbackData.isExactMatch,
          attempts: 1,
          time_spent_sec: playCount * 2,
        });
        console.log('[VocabTypingInterface] Session recorded:', itemId);
      } catch (error) {
        console.error('[VocabTypingInterface] Failed to record session:', error);
      }
    }
  };

  // Handle submission
  const handleSubmit = (text: string = userInput) => {
    if (!text.trim() || hasSubmitted) return;

    const feedbackData = compareWords(text, english);
    setFeedback(feedbackData);
    setHasSubmitted(true);
    void recordAttempt(text, feedbackData);
  };

  // Handle retry
  const handleRetry = () => {
    // Mark user interaction (allows future auto-plays)
    if (!hasUserInteracted) {
      setHasUserInteracted(true);
    }

    setUserInput('');
    setFeedback(null);
    setHasSubmitted(false);
    setPlayCount(0);

    // Auto-play on retry
    // Trigger playback after a short delay to allow state reset
    setTimeout(() => {
      if (!isPlaying) {
        setIsPlaying(true);
        setPlayCount(1);
        playCurrentItem()
          .catch(err => console.error('[VocabTyping] Retry playback error:', err))
          .finally(() => setIsPlaying(false));
      }
    }, 300);
  };

  // Handle next/previous
  const handleNext = () => {
    // Mark user interaction (allows future auto-plays)
    if (!hasUserInteracted) {
      setHasUserInteracted(true);
    }

    setUserInput('');
    setFeedback(null);
    setHasSubmitted(false);
    setPlayCount(0);
    if (onNext) onNext();
  };

  const handlePrevious = () => {
    // Mark user interaction (allows future auto-plays)
    if (!hasUserInteracted) {
      setHasUserInteracted(true);
    }

    setUserInput('');
    setFeedback(null);
    setHasSubmitted(false);
    setPlayCount(0);
    if (onPrevious) onPrevious();
  };

  // An exact match is saved and goes straight to the next item, which plays
  // at once: no Submit or Next click and no results screen. On the last item
  // (nothing to move to) the result is shown instead.
  const handleInputChange = (value: string) => {
    setUserInput(value);
    if (hasSubmitted || playCount === 0 || value.trim() === '' || value.trim() !== english.trim()) {
      return;
    }
    const hasNextItem = !!onNext && (upcomingItems === undefined || upcomingItems.length > 0);
    if (!hasNextItem) {
      handleSubmit(value);
      return;
    }
    void recordAttempt(value, compareWords(value, english));
    playOnNextItemRef.current = true;
    handleNext();
  };

  // Handle Enter key submission (Input specific)
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && userInput.trim() && !hasSubmitted && playCount > 0) {
      handleSubmit();
    }
  };

  // Global keyboard navigation
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      // Keys typed into the answer box (commas, full stops, arrows) are
      // text, not navigation.
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }

      // Previous: ArrowLeft or < or ,
      if (e.key === 'ArrowLeft' || e.key === '<' || e.key === ',') {
        e.preventDefault(); // Prevent default behavior
        handlePrevious();
      }

      // Next: ArrowRight or > or .
      // IMPORTANT: Allow skipping even with empty input - always enabled!
      if (e.key === 'ArrowRight' || e.key === '>' || e.key === '.') {
        e.preventDefault(); // Prevent default behavior
        handleNext();
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [handleNext, handlePrevious]);

  // Auto-focus input after first play
  useEffect(() => {
    if (playCount === 1 && !isPlaying && inputRef.current) {
      setTimeout(() => {
        inputRef.current?.focus();
      }, 100);
    }
  }, [playCount, isPlaying]);

  // Global interaction detector - enables auto-play after any user action
  useEffect(() => {
    const handleInteraction = () => {
      if (!hasUserInteracted) {
        setHasUserInteracted(true);
        console.log('[VocabTypingInterface] User interaction detected - auto-play enabled');
      }
    };

    // Listen for ANY user interaction (click, touch, keyboard)
    window.addEventListener('click', handleInteraction, { once: true });
    window.addEventListener('touchstart', handleInteraction, { once: true });
    window.addEventListener('keydown', handleInteraction, { once: true });

    return () => {
      window.removeEventListener('click', handleInteraction);
      window.removeEventListener('touchstart', handleInteraction);
      window.removeEventListener('keydown', handleInteraction);
    };
  }, [hasUserInteracted]);

  // Reset state and auto-play when item changes. The effect also re-runs
  // when the first user interaction is detected; that must not reset a play
  // the user just started, so only a new item resets.
  const lastItemRef = useRef(item);
  useEffect(() => {
    const itemChanged = lastItemRef.current !== item;
    lastItemRef.current = item;
    if (!itemChanged && !isInitialMountRef.current) {
      return undefined;
    }

    setUserInput('');
    setFeedback(null);
    setHasSubmitted(false);
    setPlayCount(0);

    // After an exact match, play the new item straight away. Setting the play
    // count in the same update keeps the answer box enabled and focused.
    if (playOnNextItemRef.current && !isInitialMountRef.current) {
      playOnNextItemRef.current = false;
      setIsPlaying(true);
      setPlayCount(1);
      playCurrentItem()
        .catch(err => console.error('[VocabTyping] Auto-play error:', err))
        .finally(() => setIsPlaying(false));
      return undefined;
    }
    playOnNextItemRef.current = false;

    // Skip auto-play on initial mount (browser blocks it)
    if (isInitialMountRef.current) {
      isInitialMountRef.current = false;
      console.log('[VocabTypingInterface] Initial mount - auto-play disabled');
      return undefined;
    }

    // Auto-play with a small delay to allow state reset and natural transition
    // Only auto-play if user has interacted before (browser requirement)
    if (settings.autoPlay && hasUserInteracted) {
      console.log('[VocabTypingInterface] Auto-playing next item');
      const timer = setTimeout(() => {
        if (!isPlaying) {
          setIsPlaying(true);
          setPlayCount(1); // Set to 1 as this is the first play
          // Use the computed English text
          playCurrentItem()
            .catch(err => console.error('[VocabTyping] Auto-play error:', err))
            .finally(() => setIsPlaying(false));
        }
      }, 500);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [item, settings.autoPlay, hasUserInteracted]);

  return (
    <Flex direction="column" gap="4" style={{ width: '100%' }}>
      {/* Header */}
      <Card>
        <Flex justify="between" align="center">
          <Flex align="center" gap="2" wrap="wrap">
            <Text weight="bold">
              ✍️ Vocabulary Typing Practice
            </Text>
            {currentIndex !== undefined && totalItems !== undefined && (
              <Badge color="blue" variant="solid">
                {currentIndex + 1}/{totalItems}
              </Badge>
            )}
            <Badge color={difficulty === 'hard' ? 'red' : difficulty === 'easy' ? 'green' : 'yellow'}>
              {difficulty}
            </Badge>
            {category && (
              <Badge variant="soft">{category.replace('pte-', '').replace(/-/g, ' ')}</Badge>
            )}
          </Flex>
        </Flex>
      </Card>

      {/* Listen Section */}
      <Card>
        <Flex direction="column" gap="3">
          <Text weight="bold">
            🎧 Listen to the Word/Phrase
          </Text>
          <Text>
            Listen carefully and type exactly what you hear. You can play up to {MAX_PLAYS} times.
          </Text>
          <Flex gap="2" align="center">
            <Button
              onClick={handlePlay}
              disabled={isPlaying || playCount >= MAX_PLAYS || hasSubmitted}
              variant={isPlaying ? 'soft' : 'solid'}
            >
              {isPlaying ? (
                <>
                  <ReloadIcon className="animate-spin" />
                  Playing...
                </>
              ) : (
                <>
                  <PlayIcon />
                  Play Audio ({playCount}/{MAX_PLAYS})
                </>
              )}
            </Button>
            {playCount > 0 && playCount < MAX_PLAYS && !hasSubmitted && (
              <Badge>
                {MAX_PLAYS - playCount} plays left
              </Badge>
            )}
            {playCount >= MAX_PLAYS && !hasSubmitted && (
              <Badge>
                No plays remaining
              </Badge>
            )}
          </Flex>
        </Flex>
      </Card>

      {/* Input Section */}
      {!hasSubmitted && (
        <Card>
          <Flex direction="column" gap="3">
            <Text weight="bold">
              ✍️ Type What You Heard
            </Text>
            <Text>
              Type the word or phrase exactly as you heard it.
            </Text>
            <input
              ref={inputRef}
              type="text"
              className="border border-gray-300 rounded px-3 py-2 bg-slate-800 text-white"
              placeholder="Type the word/phrase here..."
              value={userInput}
              onChange={(e) => handleInputChange(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={playCount === 0}
              autoComplete="off"
              spellCheck={false}
            />
            <Flex gap="2" justify="between">
              <Text>
                {userInput.trim().length} characters typed
              </Text>
              <Button
                onClick={() => handleSubmit()}
                disabled={!userInput.trim() || isPlaying || playCount === 0}
              >
                Submit Answer
              </Button>
            </Flex>
          </Flex>
        </Card>
      )}

      {/* Feedback Section */}
      {feedback && hasSubmitted && (
        <Card>
          <Flex direction="column" gap="3">
            <Flex justify="between" align="center">
              <Text weight="bold">
                📊 Results
              </Text>
              <Badge
                color={feedback.isExactMatch ? 'green' : feedback.accuracy >= 60 ? 'yellow' : 'red'}
              >
                {feedback.isExactMatch ? '✓ Perfect!' : `${feedback.accuracy}% Accuracy`}
              </Badge>
            </Flex>

            <Separator />

            {/* Your answer */}
            <Flex direction="column" gap="2">
              <Text weight="bold">
                Your Answer:
              </Text>
              <Card variant="surface">
                <Text style={{ fontStyle: 'italic' }}>
                  {feedback.userInput || '(empty)'}
                </Text>
              </Card>
            </Flex>

            {/* Correct answer */}
            <Flex direction="column" gap="2">
              <Text weight="bold">
                Correct Answer:
              </Text>
              <Card variant="surface">
                <Text style={{ fontStyle: 'italic', color: 'var(--green-11)' }}>
                  {feedback.correctText}
                </Text>
                {ipaText && (
                  <Text size="2" style={{ color: 'var(--gray-11)', marginTop: '4px' }}>
                    /{ipaText}/
                  </Text>
                )}
              </Card>
            </Flex>

            <Separator />

            {/* Word breakdown */}
            {feedback.correctWords.length > 0 && (
              <Flex direction="column" gap="2">
                <Flex align="center" gap="2">
                  <CheckCircledIcon width="20" height="20" />
                  <Text weight="bold">
                    Correct Words ({feedback.correctWords.length}):
                  </Text>
                </Flex>
                <Flex wrap="wrap" gap="1">
                  {feedback.correctWords.map((word, idx) => (
                    <Badge key={idx} variant="soft" color="green">
                      {word}
                    </Badge>
                  ))}
                </Flex>
              </Flex>
            )}

            {feedback.missedWords.length > 0 && (
              <Flex direction="column" gap="2">
                <Flex align="center" gap="2">
                  <CrossCircledIcon width="20" height="20" />
                  <Text weight="bold">
                    Missed Words ({feedback.missedWords.length}):
                  </Text>
                </Flex>
                <Flex wrap="wrap" gap="1">
                  {feedback.missedWords.map((word, idx) => (
                    <Badge key={idx} variant="soft" color="red">
                      {word}
                    </Badge>
                  ))}
                </Flex>
              </Flex>
            )}

            {feedback.extraWords.length > 0 && (
              <Flex direction="column" gap="2">
                <Flex align="center" gap="2">
                  <CrossCircledIcon width="20" height="20" />
                  <Text weight="bold">
                    Extra Words ({feedback.extraWords.length}):
                  </Text>
                </Flex>
                <Flex wrap="wrap" gap="1">
                  {feedback.extraWords.map((word, idx) => (
                    <Badge key={idx} variant="soft" color="orange">
                      {word}
                    </Badge>
                  ))}
                </Flex>
              </Flex>
            )}

            <Separator />

            {/* Tips */}
            <Flex direction="column" gap="2">
              <Text weight="bold">
                💡 Tips:
              </Text>
              <ul style={{ marginLeft: '20px' }}>
                {feedback.isExactMatch ? (
                  <li>
                    <Text>Excellent! Perfect spelling. Keep it up! 🎉</Text>
                  </li>
                ) : feedback.accuracy === 100 ? (
                   <li>
                    <Text>Almost there! Check for capitalization and punctuation differences.</Text>
                  </li>
                ) : feedback.accuracy >= 80 ? (
                  <>
                    <li>
                      <Text>Good effort! Pay attention to spelling details.</Text>
                    </li>
                  </>
                ) : (
                  <>
                    <li>
                      <Text>Listen to the audio more times before typing.</Text>
                    </li>
                    <li>
                      <Text>Focus on each word carefully.</Text>
                    </li>
                  </>
                )}
              </ul>
            </Flex>

            {/* Retry button */}
            <Button
              variant="soft"
              onClick={handleRetry}
            >
              <CounterClockwiseClockIcon />
              Try Again
            </Button>
          </Flex>
        </Card>
      )}

      {/* Navigation */}
      <Flex gap="2" justify="between">
        <Button
          variant="soft"
          onClick={handlePrevious}
          disabled={!onPrevious}
        >
          <ChevronLeftIcon />
          Previous
        </Button>
        <Button
          variant="solid"
          onClick={handleNext}
          disabled={!onNext}
        >
          Next
          <ChevronRightIcon />
        </Button>
      </Flex>
    </Flex>
  );
};

export default VocabTypingInterface;
