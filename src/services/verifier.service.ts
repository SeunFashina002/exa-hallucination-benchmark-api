import { GoogleGenerativeAI } from '@google/generative-ai';
import { Evidence, VerifierConfig, VerificationStatus } from '../types';
import { logger } from '../utils/logger';
import { GEMINI_MODEL } from '../config/constants';
import { extract } from '@extractus/article-extractor';
import { htmlToText } from 'html-to-text';

export class VerifierService {
  private genAI: GoogleGenerativeAI;
  private model: string;

  constructor(config: VerifierConfig) {
    if (!config.apiKey) {
      throw new Error('Gemini API key is required');
    }
    this.genAI = new GoogleGenerativeAI(config.apiKey);
    this.model = config.model || GEMINI_MODEL;
  }

  /**
   * First layer: Apply comprehensive regex filters to remove HTML/navigation noise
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

    cleaned = cleaned.replace(/©.*?Photo:.*?\n/gi, '');
    cleaned = cleaned.replace(/Photo:.*?\n/gi, '');

    cleaned = cleaned.replace(/\[([^\]]+)\]\([^\)]+\)/g, '$1');

    cleaned = cleaned.replace(/https?:\/\/[^\s]+/g, '');

    cleaned = cleaned.replace(/From Wikipedia, the free encyclopedia/gi, '');
    cleaned = cleaned.replace(/Jump to content/gi, '');
    cleaned = cleaned.replace(/\[edit\]/gi, '');

    const boilerplate = [
      'cookie', 'subscribe', 'sign in', 'sign up', 'share', 'related articles', 'newsletter',
      'navigation', 'footer', 'copyright', 'all rights reserved', 'advertising', 'sponsored',
      'terms of use', 'privacy policy', 'accept', 'reject', 'preferences', 'tracking', 'we use cookies',
      'menu', 'home', 'about', 'contact', 'search', 'login', 'logout', 'register'
    ];
    const boilerplateRe = new RegExp(`(^|\n)\\s*(?:${boilerplate.join('|')})[\\s:·|-].*$`, 'gmi');
    cleaned = cleaned.replace(boilerplateRe, '');

    cleaned = cleaned.replace(/^(Top Questions|WHAT WAS THE|WHAT DOES THE|WHAT IS THE)\s*\n*/gmi, '');
    cleaned = cleaned.replace(/^[A-Z\s]+:\s*/gm, ''); // Remove ALL-CAPS labels followed by colon
    cleaned = cleaned.replace(/^(Record height|Opened|Architect|Location|Height|Cost|Owner|Type|Material|Built|Purpose|Status|Visitors|Website|Address|Construction started|Completed|Architectural style|Structural system|Main contractor|Awards|Design|Function|Dimensions|Facts|History|Description|Features|Significance|Symbolism|Culture|Impact|Legacy|Trivia|Statistics|Timeline|Events|References|External links|See also)\s*(\n|$)/gmi, '');

    cleaned = cleaned.replace(/\n{3,}/g, '\n\n');
    cleaned = cleaned.replace(/\s{2,}/g, ' ');

    return cleaned.trim();
  }

  /**
   * Second layer: Use article extractor to get clean content from URLs
   */
  private async extractArticleContent(url: string, fallbackText: string): Promise<string> {
    try {
      const art = await extract(url, { timeout: 5000 }).catch(() => null);
      if (art?.content) {
        const extractedText = htmlToText(art.content, {
          wordwrap: false,
          selectors: [{ selector: 'a', options: { ignoreHref: true } }],
        });
        // Apply regex cleaning to extracted content too
        return this.preFilterSnippet(extractedText);
      }
      return fallbackText;
    } catch (error: any) {
      logger.warn(`Article extraction failed for ${url}, using fallback`, { error: error.message });
      return fallbackText;
    }
  }

  /**
   * Clean evidence by applying regex filters first, then article extraction as second layer
   */
  private async cleanEvidence(evidence: Evidence): Promise<string[]> {
    const cleanedSnippets = await Promise.all(
      evidence.snippets.map(async (snippet, index) => {
        // First layer: Apply regex filters
        let cleaned = this.preFilterSnippet(snippet);

        // Second layer: Try article extraction if URL is available
        if (evidence.sources[index]?.url) {
          cleaned = await this.extractArticleContent(evidence.sources[index].url, cleaned);
        }

        return cleaned;
      })
    );

    // Filter out very short snippets after cleaning
    return cleanedSnippets.filter(s => s && s.length > 50);
  }


  private async prepareEvidenceText(claim: string, evidence: Evidence): Promise<string> {
    // Clean evidence using both regex and article extractor
    const cleanedSnippets = await this.cleanEvidence(evidence);

    if (cleanedSnippets.length === 0) {
      return '';
    }

    // Combine cleaned snippets without any truncation
    const evidenceText = cleanedSnippets
      .filter(s => s && s.length > 0)
      .map((snippet, index) => `[Evidence ${index + 1}]\n${snippet}`)
      .join('\n\n---\n\n');

    return evidenceText;
  }

  /**
   * Verify if evidence supports, contradicts, or is insufficient for a claim
   */
  async verifyClaim(claim: string, evidence: Evidence): Promise<VerificationStatus> {
    try {
      logger.info('Verifying claim against evidence', {
        claim: claim.substring(0, 100),
        evidenceCount: evidence.snippets.length
      });

      // If no evidence found, mark as insufficient
      if (evidence.snippets.length === 0) {
        return 'INSUFFICIENT';
      }

      const model = this.genAI.getGenerativeModel({ model: this.model });

      // Prepare evidence: apply regex filters first, then article extractor as second layer
      const evidenceText = await this.prepareEvidenceText(claim, evidence);

      const prompt = `You are an expert fact-checker with nuanced judgment. 
Your goal is to determine whether the provided evidence supports, contradicts, or is insufficient to evaluate the claim.

Claim:
"${claim}"

Evidence:
${evidenceText}

EVALUATION RULES:

1. *SUPPORTED*
   - Use when the evidence clearly affirms or strongly implies the claim’s truth.
   - Paraphrases, equivalent wording, or indirect confirmations count as SUPPORT.
   - If the evidence mentions all key facts in the claim—even with slightly different phrasing—mark as SUPPORTED.
   - Prefer SUPPORTED over INSUFFICIENT when there is reasonable alignment.

2. *CONTRADICTED*
   - Use when the evidence explicitly disagrees with the claim on core facts (person, number, date, outcome, location).
   - Contradictions always outweigh any partial support.

3. *INSUFFICIENT*
   - Use only when the evidence provides no information relevant to the claim or is too vague to judge.

*Guidance:*
- If the evidence partially agrees and provides no contradiction, mark it SUPPORTED.
- Only mark INSUFFICIENT if the topic or details are completely missing.
- Always prefer a decision (SUPPORTED/CONTRADICTED) over INSUFFICIENT when the topic overlaps.

Examples:
- Claim: "Jon Fosse won the Nobel Prize in Literature 2023."  
  Evidence: "The Nobel Prize in Literature 2023 was awarded to Jon Fosse." → SUPPORTED

- Claim: "Jon Fosse won the Nobel Prize in Literature 2023."  
  Evidence: "The Nobel Prize in Literature 2023 was awarded to Annie Ernaux." → CONTRADICTED

- Claim: "Jon Fosse won the Nobel Prize in Literature 2023."  
  Evidence: "The Nobel Prize in Chemistry 2023 was awarded to Moungi Bawendi." → INSUFFICIENT

Respond ONLY with: SUPPORTED, CONTRADICTED, or INSUFFICIENT.`;

      const result = await model.generateContent(prompt);
      const response = await result.response;
      const statusText = response.text().trim().toUpperCase();

      if (statusText.includes('SUPPORTED')) {
        return 'SUPPORTED';
      } else if (statusText.includes('CONTRADICTED')) {
        return 'CONTRADICTED';
      } else {
        return 'INSUFFICIENT';
      }
    } catch (error: any) {
      logger.error('Claim verification failed', {
        error: error.message,
        claim: claim.substring(0, 100)
      });
      return 'INSUFFICIENT';
    }
  }
}
