import './instrument.js';
import { createApp } from './app.js';
import { config } from './config/unifiedConfig.js';
import { captureException } from './instrument.js';

const app = createApp();

const server = app.listen(config.server.port, () => {
  process.stdout.write(
    `sep-tools-pdf backend listening on port ${config.server.port} (${config.server.nodeEnv})\n`,
  );
});

server.on('error', (error) => {
  captureException(error, { context: 'server.listen' });
  process.exitCode = 1;
});

function shutdown(): void {
  server.close(() => {
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
