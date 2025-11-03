import { Exa } from 'exa-js';
import { ExaSearchResult, ExaServiceConfig, Evidence } from '../types';
import { logger } from '../utils/logger';
import { DEFAULT_EXA_RESULTS } from '../config/constants';

export class ExaService {
  private client: Exa;
  private defaultNumResults: number;

  constructor(config: ExaServiceConfig) {
    if (!config.apiKey) {
      throw new Error('Exa API key is required');
    }
    this.client = new Exa(config.apiKey);
    this.defaultNumResults = config.numResults || DEFAULT_EXA_RESULTS;
  }

  async searchEvidence(claim: string): Promise<Evidence> {
    try {
      logger.info('Searching Exa for evidence', { claim: claim.substring(0, 100) });

      const searchOptions: any = {
        numResults: this.defaultNumResults,
        useAutoprompt: true,
        contents: { text: true },
      };

      const response = await this.client.search(claim, searchOptions);

      const results: ExaSearchResult[] = response.results.map((result: any) => ({
        id: result.id,
        url: result.url,
        title: result.title || result.url,
        text: result.text || '',
        score: result.score,
      }));

      const snippets = results
        .filter(r => r.text && r.text.length > 0)
        .map(r => r.text); // Return raw text, no cleaning

      const sources = results.map(r => ({
        url: r.url,
        title: r.title,
      }));

      logger.info(`Retrieved ${results.length} evidence results from Exa`);

      return {
        snippets,
        sources,
      };
    } catch (error: any) {
      logger.error('Exa API search failed', {
        error: error.message,
        claim: claim.substring(0, 100)
      });
      return {
        snippets: [],
        sources: [],
      };
    }
  }
}

