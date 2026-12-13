import { describe, expect, it } from 'vitest';
import { getTypingTerms } from './typingTerms';

describe('getTypingTerms', () => {
  it('returns each comma-separated term with the index of its first letter', () => {
    const target = 'climate change, people, global warming';
    expect(getTypingTerms(target)).toEqual([
      { start: 0, text: 'climate change' },
      { start: target.indexOf('people'), text: 'people' },
      { start: target.indexOf('global'), text: 'global warming' },
    ]);
  });

  it('treats text without commas as a single term', () => {
    expect(getTypingTerms('rising temperatures')).toEqual([{ start: 0, text: 'rising temperatures' }]);
  });

  it('skips empty segments and surrounding spaces', () => {
    const target = '  heat ,, drought ,';
    expect(getTypingTerms(target)).toEqual([
      { start: 2, text: 'heat' },
      { start: target.indexOf('drought'), text: 'drought' },
    ]);
  });

  it('returns nothing for empty text', () => {
    expect(getTypingTerms('')).toEqual([]);
  });
});
