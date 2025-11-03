import { GoogleGenerativeAI } from '@google/generative-ai';
import { Claim, ClaimExtractorConfig } from '../types';
import { logger } from '../utils/logger';
import { GEMINI_MODEL } from '../config/constants';

export class ClaimExtractorService {
  private genAI: GoogleGenerativeAI;
  private model: string;

  constructor(config: ClaimExtractorConfig) {
    if (!config.apiKey) {
      throw new Error('Gemini API key is required');
    }
    this.genAI = new GoogleGenerativeAI(config.apiKey);
    this.model = config.model || GEMINI_MODEL;
  }

  async extractClaims(modelResponse: string, question?: string): Promise<Claim[]> {
    try {
      logger.info('Extracting claims from model response', {
        responseLength: modelResponse.length,
        hasQuestion: !!question
      });

      const model = this.genAI.getGenerativeModel({ model: this.model });

      // Build prompt based on whether we have a question
      let prompt: string;

      if (question && modelResponse.trim().length < 50) {
        // For short responses, infer the implicit claim from question + answer
        prompt = `Given a question and a short answer, extract the implicit factual claim(s) being made.

A factual claim is a statement that can be verified as true or false using external evidence (e.g., dates, names, numbers, events, scientific facts).

Question: "${question}"
Answer: "${modelResponse}"

Instructions:
- Convert the question + answer pair into explicit factual claims
- For yes/no questions, restate as factual statements
- For example: Q: "Is X alive?" A: "Yes" → Claim: "X is alive"
- Extract all factual, verifiable statements
- Ignore opinions, questions, instructions, or meta-commentary
- Return ONLY a valid JSON array of strings
- Do not include any explanation or additional text

Return format (JSON array only):
["claim 1", "claim 2", "claim 3"]`;
      } else {
        // For longer responses, extract claims directly
        prompt = `Extract all factual claims from the following text. 
A factual claim is a statement that can be verified as true or false using external evidence (e.g., dates, names, numbers, events, scientific facts).

Instructions:
- Extract only factual, verifiable statements
- Ignore opinions, questions, instructions, or meta-commentary
- Break down complex sentences into individual claims if they contain multiple facts
- Return ONLY a valid JSON array of strings
- Do not include any explanation or additional text

Text to analyze:
${modelResponse}

Return format (JSON array only):
["claim 1", "claim 2", "claim 3"]`;
      }

      const result = await model.generateContent(prompt);
      const response = await result.response;
      const text = response.text().trim();

      // Try to extract JSON from the response
      const jsonMatch = text.match(/\[.*\]/s);
      if (!jsonMatch) {
        throw new Error('No JSON array found in response');
      }

      const claims: string[] = JSON.parse(jsonMatch[0]);

      if (!Array.isArray(claims) || claims.length === 0) {
        logger.warn('No claims extracted or invalid format', { text });
        return [];
      }

      const processedClaims: Claim[] = claims
        .filter(claim => typeof claim === 'string' && claim.trim().length > 0)
        .map((claim, index) => ({
          text: claim.trim(),
          index: index + 1,
        }));

      logger.info(`Extracted ${processedClaims.length} claims`);

      return processedClaims;
    } catch (error: any) {
      logger.error('Claim extraction failed', {
        error: error.message,
        stack: error.stack
      });
      throw new Error(`Failed to extract claims: ${error.message}`);
    }
  }
}

