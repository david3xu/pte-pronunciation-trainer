/**
 * AI Recommendations API Route (Vercel Serverless Function)
 *
 * Uses Google Gemini (FREE) to analyze user progress and generate
 * personalized learning recommendations.
 *
 * Endpoint: /api/ai-recommendations
 * Method: POST
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { GoogleGenAI } from '@google/genai';
import { AI_CONFIG, LIMITS, getGeminiApiKey } from './config.js';
import { requireUser } from './_handlers/requireUser.js';

// Initialize Gemini client using centralized config
const getGeminiClient = () => {
  const apiKey = getGeminiApiKey();

  if (!apiKey) {
    return null;
  }

  return new GoogleGenAI({ apiKey });
};

interface RequestBody {
  userId: string;
  currentAccuracy: number;
  completedCount: number;
  totalItems: number;
  currentMode: string;
}

interface Recommendation {
  word: string;
  reason: string;
  difficulty: 'easy' | 'normal' | 'hard';
  category: string;
}

export default async function handler(
  req: VercelRequest,
  res: VercelResponse
) {
  // Only allow POST requests
  if (req.method !== 'POST') {
    return res.status(405).json({
      success: false,
      error: 'Method not allowed',
    });
  }

  const auth = await requireUser(req.headers, req.query);
  if (!auth.ok) {
    return res.status(auth.status).json({ success: false, error: auth.error });
  }

  try {
    const { userId, currentAccuracy, completedCount, totalItems, currentMode }: RequestBody = req.body;

    // Validate request
    if (!userId) {
      return res.status(400).json({
        success: false,
        error: 'userId is required',
      });
    }

    // Check if Gemini API key is configured
    const genAI = getGeminiClient();
    if (!genAI) {
      console.warn('Gemini API key not configured - returning mock recommendations');
      return res.status(200).json({
        success: true,
        data: getMockRecommendations(currentAccuracy),
      });
    }

    // Build AI prompt
    const prompt = `You are a PTE pronunciation coach. Analyze the user's learning progress and recommend 5 vocabulary words they should practice next.

User Progress:
- Current Accuracy: ${currentAccuracy}%
- Completed Items: ${completedCount} of ${totalItems} items
- Current Mode: ${currentMode}

Based on this progress:
1. Identify weak areas (low accuracy suggests need for easier words)
2. Recommend appropriate difficulty level
3. Suggest specific words with reasoning
4. Provide category information

Return ONLY a JSON array of 5 recommendations in this exact format:
[
  {
    "word": "ubiquitous",
    "reason": "Common PTE word with challenging pronunciation",
    "difficulty": "hard",
    "category": "pte-advanced"
  }
]

Return only valid JSON array, no additional text.`;

    // Call Gemini API using centralized config
    const response = await genAI.models.generateContent({
      model: AI_CONFIG.gemini.defaultModel,
      contents: prompt,
    });
    const responseText = response.text;

    // Check if response is valid
    if (!responseText) {
      console.error('Empty response from Gemini API');
      res.status(200).json({
        success: true,
        data: getMockRecommendations(currentAccuracy),
      });
      return;
    }

    let recommendations = parseRecommendationsResponse(responseText) ?? getMockRecommendations(currentAccuracy);

    // Ensure we have valid recommendations
    if (!Array.isArray(recommendations) || recommendations.length === 0) {
      recommendations = getMockRecommendations(currentAccuracy);
    }

    // Return recommendations using centralized limit
    return res.status(200).json({
      success: true,
      data: recommendations.slice(0, LIMITS.recommendations),
    });
  } catch (error: any) {
    console.error('AI Recommendations error:', error);

    // Fallback to mock recommendations on error
    const mockRecommendations = getMockRecommendations(req.body.currentAccuracy || 70);

    return res.status(200).json({
      success: true,
      data: mockRecommendations,
      warning: 'Using fallback recommendations due to API error',
    });
  }
}

function parseRecommendationsResponse(responseText: string): Recommendation[] | null {
  const fencedMatch = responseText.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const jsonText = (fencedMatch?.[1] ?? responseText).trim();

  try {
    return extractRecommendations(JSON.parse(jsonText));
  } catch {
    const arrayMatch = jsonText.match(/\[[\s\S]*\]/);
    if (!arrayMatch) {
      console.error('Failed to parse Gemini response:', responseText);
      return null;
    }

    try {
      return extractRecommendations(JSON.parse(arrayMatch[0]));
    } catch {
      console.error('Failed to parse Gemini response:', responseText);
      return null;
    }
  }
}

function extractRecommendations(parsed: unknown): Recommendation[] | null {
  if (Array.isArray(parsed)) {
    return parsed.filter(isRecommendation);
  }

  if (parsed && typeof parsed === 'object') {
    const wrapper = parsed as { recommendations?: unknown; data?: unknown };
    const wrappedRecommendations = Array.isArray(wrapper.recommendations)
      ? wrapper.recommendations
      : Array.isArray(wrapper.data)
        ? wrapper.data
        : null;

    return wrappedRecommendations ? wrappedRecommendations.filter(isRecommendation) : null;
  }

  return null;
}

function isRecommendation(item: unknown): item is Recommendation {
  if (!item || typeof item !== 'object') {
    return false;
  }

  const candidate = item as Partial<Recommendation>;
  return (
    typeof candidate.word === 'string' &&
    typeof candidate.reason === 'string' &&
    typeof candidate.category === 'string' &&
    (candidate.difficulty === 'easy' ||
      candidate.difficulty === 'normal' ||
      candidate.difficulty === 'hard')
  );
}

/**
 * Generate mock recommendations (fallback when Gemini is unavailable)
 */
function getMockRecommendations(accuracy: number): Recommendation[] {
  // Determine difficulty based on accuracy
  const difficulty: 'easy' | 'normal' | 'hard' =
    accuracy >= 80 ? 'hard' : accuracy >= 60 ? 'normal' : 'easy';

  const recommendations = {
    easy: [
      {
        word: 'happy',
        reason: 'Basic word to build confidence',
        difficulty: 'easy' as const,
        category: 'pte-beginner',
      },
      {
        word: 'student',
        reason: 'Common PTE topic word',
        difficulty: 'easy' as const,
        category: 'pte-beginner',
      },
      {
        word: 'education',
        reason: 'Frequently appears in PTE',
        difficulty: 'easy' as const,
        category: 'pte-beginner',
      },
      {
        word: 'practice',
        reason: 'Essential for improvement',
        difficulty: 'easy' as const,
        category: 'pte-beginner',
      },
      {
        word: 'important',
        reason: 'Common adjective in academic contexts',
        difficulty: 'easy' as const,
        category: 'pte-beginner',
      },
    ],
    normal: [
      {
        word: 'analyze',
        reason: 'Common academic verb',
        difficulty: 'normal' as const,
        category: 'pte-intermediate',
      },
      {
        word: 'significant',
        reason: 'Frequently used in PTE reading',
        difficulty: 'normal' as const,
        category: 'pte-intermediate',
      },
      {
        word: 'demonstrate',
        reason: 'Important for academic writing',
        difficulty: 'normal' as const,
        category: 'pte-intermediate',
      },
      {
        word: 'perspective',
        reason: 'Useful for opinion expression',
        difficulty: 'normal' as const,
        category: 'pte-intermediate',
      },
      {
        word: 'essential',
        reason: 'Common in PTE essays',
        difficulty: 'normal' as const,
        category: 'pte-intermediate',
      },
    ],
    hard: [
      {
        word: 'ubiquitous',
        reason: 'Advanced vocabulary with complex pronunciation',
        difficulty: 'hard' as const,
        category: 'pte-advanced',
      },
      {
        word: 'phenomenon',
        reason: 'Challenging pronunciation patterns',
        difficulty: 'hard' as const,
        category: 'pte-advanced',
      },
      {
        word: 'methodology',
        reason: 'Academic term with multiple syllables',
        difficulty: 'hard' as const,
        category: 'pte-advanced',
      },
      {
        word: 'contemporary',
        reason: 'Complex stress patterns',
        difficulty: 'hard' as const,
        category: 'pte-advanced',
      },
      {
        word: 'infrastructure',
        reason: 'Long word with varying stress',
        difficulty: 'hard' as const,
        category: 'pte-advanced',
      },
    ],
  };

  return recommendations[difficulty];
}
