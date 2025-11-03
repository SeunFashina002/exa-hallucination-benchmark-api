import express, { Express } from 'express';
import cors from 'cors';
import { BenchmarkController } from './controllers/benchmark.controller';
import { ClaimExtractorService } from './services/claim-extractor.service';
import { ExaService } from './services/exa.service';
import { VerifierService } from './services/verifier.service';
import { ScorerService } from './services/scorer.service';
import { EvidenceSummarizerService } from './services/evidence-summarizer.service';
import { GEMINI_MODEL, DEFAULT_EXA_RESULTS } from './config/constants';
import { logger } from './utils/logger';

export function createApp(): Express {
  const app = express();

  app.use(cors());
  app.use(express.json());

  const geminiApiKey = process.env.GEMINI_API_KEY;
  const exaApiKey = process.env.EXA_API_KEY;

  if (!geminiApiKey) {
    throw new Error('GEMINI_API_KEY environment variable is required');
  }

  if (!exaApiKey) {
    throw new Error('EXA_API_KEY environment variable is required');
  }

  const claimExtractor = new ClaimExtractorService({
    apiKey: geminiApiKey,
    model: GEMINI_MODEL,
  });

  const exaService = new ExaService({
    apiKey: exaApiKey,
    numResults: DEFAULT_EXA_RESULTS,
  });

  const verifier = new VerifierService({
    apiKey: geminiApiKey,
    model: GEMINI_MODEL,
  });

  const evidenceSummarizer = new EvidenceSummarizerService({
    apiKey: geminiApiKey,
    model: GEMINI_MODEL,
  });

  const scorer = new ScorerService();

  const benchmarkController = new BenchmarkController(
    claimExtractor,
    exaService,
    verifier,
    evidenceSummarizer,
    scorer
  );

  app.post('/api/benchmark', (req, res) => benchmarkController.benchmark(req, res));
  app.get('/health', (req, res) => benchmarkController.healthCheck(req, res));

  app.get('/', (req, res) => {
    res.json({
      service: 'Hallucination Benchmark API',
      version: '1.0.0',
      endpoints: {
        benchmark: 'POST /api/benchmark',
        health: 'GET /health',
      },
    });
  });

  logger.info('App initialized successfully');

  return app;
}

