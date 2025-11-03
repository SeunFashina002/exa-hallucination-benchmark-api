import dotenv from 'dotenv';
import { createApp } from './app';
import { logger } from './utils/logger';

dotenv.config();

const PORT = process.env.PORT || 3001;

async function startServer() {
  try {
    const app = createApp();

    app.listen(PORT, () => {
      logger.info(`Hallucination Benchmark server running on port ${PORT}`);
      logger.info(`Health check: http://localhost:${PORT}/health`);
      logger.info(`Benchmark endpoint: POST http://localhost:${PORT}/api/benchmark`);
    });
  } catch (error: any) {
    logger.error('Failed to start server', { error: error.message });
    process.exit(1);
  }
}

startServer();

