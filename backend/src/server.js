const app = require('./app');
const env = require('./config/env');
const { connectDB, disconnectDB } = require('./config/db');

let server;

async function startServer() {
  try {
    await connectDB();
    console.log('[MongoDB] Connected successfully');

    server = app.listen(env.port, () => {
      console.log(`[Server] Running in ${env.nodeEnv} mode on port ${env.port}`);
    });
  } catch (err) {
    console.error('[Startup Error]', err);
    process.exit(1);
  }
}

async function shutdown(signal) {
  console.log(`[Server] Received ${signal}. Shutting down gracefully...`);
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await disconnectDB();
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

startServer();
