export interface BenchmarkRequest {
  question: string;
  modelResponse: string;
  modelName?: string;
}

export interface Claim {
  text: string;
  index: number;
}

export interface Evidence {
  snippets: string[];
  sources: Array<{
    url: string;
    title: string;
  }>;
}

export type VerificationStatus = 'SUPPORTED' | 'CONTRADICTED' | 'INSUFFICIENT';

export interface VerificationResult {
  claim: string;
  status: VerificationStatus;
  evidence: Evidence;
}

export interface Score {
  hallucinationScore: number; // 0-1, higher = more hallucination
  factualityScore: number; // 0-1, higher = more factual
  totalClaims: number;
  supportedClaims: number;
  contradictedClaims: number;
  insufficientClaims: number;
}

export interface BenchmarkResponse {
  question: string;
  modelResponse: string;
  modelName?: string;
  score: Score;
  detailedResults: VerificationResult[];
  timestamp: string;
}

export interface ExaSearchResult {
  id: string;
  url: string;
  title: string;
  text: string;
  score?: number;
}

export interface ClaimExtractorConfig {
  apiKey: string;
  model?: string;
}

export interface ExaServiceConfig {
  apiKey: string;
  numResults?: number;
}

export interface VerifierConfig {
  apiKey: string;
  model?: string;
}

