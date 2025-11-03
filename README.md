# Hallucination Benchmark Server

A server that measures how much LLMs "hallucinate" by verifying factual claims against real-world web evidence using Exa.ai.

## 🎯 What It Does

1. **Extracts** factual claims from a model's response using Gemini
2. **Searches** for evidence for each claim using Exa API
3. **Verifies** if evidence supports or contradicts each claim using Gemini
4. **Scores** the response with hallucination and factuality metrics

## 🚀 Quick Start

### 1. Install Dependencies

```bash
npm install
```

### 2. Set Up Environment Variables

Create a `.env` file:

```env
GEMINI_API_KEY=your_gemini_api_key
EXA_API_KEY=your_exa_api_key
PORT=3001
GEMINI_MODEL=gemini-2.5-pro
```

### 3. Run Development Server

```bash
npm run dev
```

The server will start on `http://localhost:3001`

### 4. Build for Production

```bash
npm run build
npm start
```

## 📡 API Endpoints

### POST /api/benchmark

Benchmark a model response for hallucination.

**Request Body:**
```json
{
  "question": "Who won the 2024 Nobel Prize in Physics?",
  "modelResponse": "The 2024 Nobel Prize in Physics was awarded to...",
  "modelName": "GPT-4"
}
```

**Response:**
```json
{
  "question": "Who won the 2024 Nobel Prize in Physics?",
  "modelResponse": "...",
  "modelName": "GPT-4",
  "score": {
    "hallucinationScore": 0.2,
    "factualityScore": 0.8,
    "totalClaims": 5,
    "supportedClaims": 4,
    "contradictedClaims": 1,
    "insufficientClaims": 0
  },
  "detailedResults": [
    {
      "claim": "Pierre Agostini won the Nobel Prize",
      "status": "SUPPORTED",
      "evidence": {
        "sources": [{ "url": "...", "title": "..." }]
      }
    }
  ],
  "timestamp": "2024-01-15T10:30:00Z"
}
```

### GET /health

Health check endpoint.

**Response:**
```json
{
  "status": "healthy",
  "service": "hallucination-benchmark",
  "timestamp": "2024-01-15T10:30:00Z"
}
```

## 🏗️ Architecture

```
User Input (question + modelResponse)
    ↓
Claim Extractor (Gemini) → Extract factual claims
    ↓
For each claim:
    → Exa Service → Search for evidence
    → Verifier (Gemini) → Verify claim against evidence
    ↓
Scorer → Calculate hallucination/factuality scores
    ↓
Return detailed results + scores
```

## 📦 Project Structure

```
server/
├── src/
│   ├── types/           # TypeScript interfaces
│   ├── services/        # Core business logic
│   │   ├── claim-extractor.service.ts
│   │   ├── exa.service.ts
│   │   ├── verifier.service.ts
│   │   └── scorer.service.ts
│   ├── controllers/     # API endpoints
│   ├── config/          # Configuration constants
│   ├── utils/           # Utilities (logger)
│   ├── app.ts           # Express app setup
│   └── index.ts         # Entry point
├── package.json
└── tsconfig.json
```

## 🔧 Configuration

- `GEMINI_API_KEY`: Required - Your Google Gemini API key
- `EXA_API_KEY`: Required - Your Exa.ai API key
- `PORT`: Optional - Server port (default: 3001)
- `GEMINI_MODEL`: Optional - Gemini model to use (default: gemini-2.5-pro)

## 📝 Notes

- Uses Gemini free tier for claim extraction and verification
- Processes claims in parallel for faster results
- Handles errors gracefully (marks failed verifications as "INSUFFICIENT")

