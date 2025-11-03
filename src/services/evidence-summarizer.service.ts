import { GoogleGenerativeAI } from '@google/generative-ai';
import { Evidence } from '../types';
import { logger } from '../utils/logger';
import { GEMINI_MODEL } from '../config/constants';

export interface CleaningConfig {
  apiKey: string;
  model?: string;
}

export class EvidenceSummarizerService {
  private genAI: GoogleGenerativeAI;
  private model: string;

  constructor(config: CleaningConfig) {
    if (!config.apiKey) {
      throw new Error('Gemini API key is required');
    }
    this.genAI = new GoogleGenerativeAI(config.apiKey);
    this.model = config.model || GEMINI_MODEL;
  }

  /**
   * Pre-filter raw evidence to remove obvious navigation/UI noise before LLM processing
   */
  private preFilterSnippet(snippet: string): string {
    let cleaned = snippet;

    // Remove common navigation patterns
    cleaned = cleaned.replace(/\[Skip to content\]/gi, '');
    cleaned = cleaned.replace(/\[Back to top\]/gi, '');
    cleaned = cleaned.replace(/\[Scroll to top\]/gi, '');
    cleaned = cleaned.replace(/Takes users back to the top/gi, '');
    cleaned = cleaned.replace(/Navigate to:.*?(?=\n|$)/gi, '');

    // Remove category filters and selectors
    cleaned = cleaned.replace(/Select the category.*?Economic Sciences/gs, '');
    cleaned = cleaned.replace(/Select category.*?Explore/gs, '');
    cleaned = cleaned.replace(/Physics.*?Economic Sciences.*?Explore/gs, '');

    // Remove copyright and photo credits
    cleaned = cleaned.replace(/©.*?Photo:.*?\n/gi, '');
    cleaned = cleaned.replace(/Photo:.*?\n/gi, '');

    // Remove markdown links but keep text: [text](url) -> text
    cleaned = cleaned.replace(/\[([^\]]+)\]\([^\)]+\)/g, '$1');

    // Remove standalone URLs
    cleaned = cleaned.replace(/https?:\/\/[^\s]+/g, '');

    // Remove Wikipedia navigation
    cleaned = cleaned.replace(/From Wikipedia, the free encyclopedia/gi, '');
    cleaned = cleaned.replace(/Jump to content/gi, '');
    cleaned = cleaned.replace(/\[edit\]/gi, '');

    // Normalize whitespace
    cleaned = cleaned.replace(/\n{3,}/g, '\n\n');
    cleaned = cleaned.replace(/\s{2,}/g, ' ');

    return cleaned.trim();
  }

  private async generateWithGemini(prompt: string): Promise<string> {
    const model = this.genAI.getGenerativeModel({ model: this.model });
    const result = await model.generateContent(prompt);
    const response = await result.response;
    return response.text();
  }

  async summarizeEvidence(claim: string, evidence: Evidence): Promise<Evidence> {
    try {
      logger.info('Summarizing evidence for display using Gemini', {
        claim: claim.substring(0, 100),
        snippetCount: evidence.snippets.length,
      });

      if (evidence.snippets.length === 0) {
        return evidence;
      }

      // Process each snippet individually with fresh context
      const summarizedSnippets = await Promise.all(
        evidence.snippets.map(async (snippet, index) => {
          try {
            // Pre-filter to remove obvious noise
            const preFiltered = this.preFilterSnippet(snippet);

            const prompt = `You are a factual summarizer. Read the web search results below and synthesize them into 3-4 concise paragraphs (200-300 words total).

            Requirements:
            - Include factual data only, avoid speculation
            - Each key statement must be traceable to a source
            - Maintain accuracy and objectivity
            - Focus on the most relevant and recent information
            - If information conflicts across sources, note the discrepancy
            
            Web Search Results:
            ${preFiltered.substring(0, 1500)}
            
            Please provide a well-structured summary that captures the key facts and insights from these sources.`;

            const result = await this.generateWithGemini(prompt);
            let cleaned = result.trim();

            // Post-process to ensure clean output
            cleaned = cleaned
              .replace(/^```[\w]*\n?/gm, '')
              .replace(/```$/gm, '')
              .replace(/\*\*([^\*]+)\*\*/g, '$1')
              .replace(/\*([^\*]+)\*/g, '$1')
              .replace(/\[([^\]]+)\]\([^\)]+\)/g, '$1')
              .replace(/\[\\?\[\\?\d+\]?\]?\]/g, '')
              .replace(/\[(\d+)\]/g, '')
              .trim();

            return cleaned;
          } catch (error: any) {
            logger.warn('Failed to summarize snippet, using original', {
              index,
              error: error.message,
            });
            // Fallback to original if summarization fails
            return snippet;
          }
        })
      );

      return {
        snippets: summarizedSnippets,
        sources: evidence.sources,
      };
    } catch (error: any) {
      logger.error('Evidence summarization failed, using original', {
        error: error.message,
        claim: claim.substring(0, 100),
      });
      // Fallback to original evidence if summarization fails
      return evidence;
    }
  }
}
