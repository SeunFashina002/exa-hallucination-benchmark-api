import { Request, Response } from 'express';
import { BenchmarkRequest, BenchmarkResponse } from '../types';
import { ClaimExtractorService } from '../services/claim-extractor.service';
import { ExaService } from '../services/exa.service';
import { VerifierService } from '../services/verifier.service';
import { EvidenceSummarizerService } from '../services/evidence-summarizer.service';
import { ScorerService } from '../services/scorer.service';
import { logger } from '../utils/logger';

export class BenchmarkController {
  private claimExtractor: ClaimExtractorService;
  private exaService: ExaService;
  private verifier: VerifierService;
  private evidenceSummarizer: EvidenceSummarizerService;
  private scorer: ScorerService;

  constructor(
    claimExtractor: ClaimExtractorService,
    exaService: ExaService,
    verifier: VerifierService,
    evidenceSummarizer: EvidenceSummarizerService,
    scorer: ScorerService
  ) {
    this.claimExtractor = claimExtractor;
    this.exaService = exaService;
    this.verifier = verifier;
    this.evidenceSummarizer = evidenceSummarizer;
    this.scorer = scorer;
  }


  async benchmark(req: Request, res: Response): Promise<void> {
    try {
      const { question, modelResponse, modelName }: BenchmarkRequest = req.body;

      if (!question || typeof question !== 'string' || question.trim().length === 0) {
        res.status(400).json({
          error: 'Invalid request: "question" field is required and must be a non-empty string',
        });
        return;
      }

      if (!modelResponse || typeof modelResponse !== 'string' || modelResponse.trim().length === 0) {
        res.status(400).json({
          error: 'Invalid request: "modelResponse" field is required and must be a non-empty string',
        });
        return;
      }

      logger.info('Processing benchmark request', {
        question: question.substring(0, 100),
        modelName,
        responseLength: modelResponse.length
      });

      const claims = await this.claimExtractor.extractClaims(modelResponse, question);

      if (claims.length === 0) {
        res.status(400).json({
          error: 'No factual claims could be extracted from the model response',
        });
        return;
      }

      logger.info(`Extracted ${claims.length} claims, starting verification`);

      const verificationResults = await Promise.all(
        claims.map(async (claim) => {
          const rawEvidence = await this.exaService.searchEvidence(claim.text);

          const status = await this.verifier.verifyClaim(claim.text, rawEvidence);

          // 3) Return sources only (no snippet text)
          const topSources = rawEvidence.sources.slice(0, 3);

          return {
            claim: claim.text,
            status,
            evidence: {
              snippets: [],
              sources: topSources,
            },
          };
        })
      );

      const score = this.scorer.calculateScore(verificationResults);

      const response: BenchmarkResponse = {
        question,
        modelResponse,
        modelName,
        score,
        detailedResults: verificationResults,
        timestamp: new Date().toISOString(),
      };

      logger.info('Benchmark completed successfully', {
        question: question.substring(0, 100),
        factualityScore: score.factualityScore,
        hallucinationScore: score.hallucinationScore,
        totalClaims: score.totalClaims,
      });

      res.json(response);
    } catch (error: any) {
      logger.error('Benchmark processing failed', {
        error: error.message,
        stack: error.stack,
      });

      res.status(500).json({
        error: 'Failed to process benchmark',
        message: error.message,
      });
    }
  }


  async healthCheck(req: Request, res: Response): Promise<void> {
    res.json({
      status: 'healthy',
      service: 'hallucination-benchmark',
      timestamp: new Date().toISOString(),
    });
  }
}

