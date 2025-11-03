import { VerificationResult, Score } from '../types';
import { logger } from '../utils/logger';

export class ScorerService {
  calculateScore(verificationResults: VerificationResult[]): Score {
    logger.info('Calculating scores', {
      totalResults: verificationResults.length
    });

    const totalClaims = verificationResults.length;

    if (totalClaims === 0) {
      return {
        hallucinationScore: 0,
        factualityScore: 0,
        totalClaims: 0,
        supportedClaims: 0,
        contradictedClaims: 0,
        insufficientClaims: 0,
      };
    }

    const supportedCount = verificationResults.filter(
      r => r.status === 'SUPPORTED'
    ).length;

    const contradictedCount = verificationResults.filter(
      r => r.status === 'CONTRADICTED'
    ).length;

    const insufficientCount = verificationResults.filter(
      r => r.status === 'INSUFFICIENT'
    ).length;

    // Factuality score: proportion of supported claims
    const factualityScore = supportedCount / totalClaims;

    // Hallucination score: proportion of contradicted or insufficient claims
    // We count contradicted as full hallucination, insufficient as partial
    const hallucinationScore = (contradictedCount + insufficientCount * 0.5) / totalClaims;

    // Ensure scores are between 0 and 1
    const normalizedFactualityScore = Math.max(0, Math.min(1, factualityScore));
    const normalizedHallucinationScore = Math.max(0, Math.min(1, hallucinationScore));

    logger.info('Scores calculated', {
      factualityScore: normalizedFactualityScore,
      hallucinationScore: normalizedHallucinationScore,
    });

    return {
      hallucinationScore: normalizedHallucinationScore,
      factualityScore: normalizedFactualityScore,
      totalClaims,
      supportedClaims: supportedCount,
      contradictedClaims: contradictedCount,
      insufficientClaims: insufficientCount,
    };
  }
}

