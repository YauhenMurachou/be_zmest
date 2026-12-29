import dotenv from 'dotenv';
import { createServer } from 'node:http';
import { attachChatSocket } from './chat.socket';
import { createApp } from './app';
import { testConnection } from './database/connection';

dotenv.config();

const PORT = process.env.PORT ? Number(process.env.PORT) : 3000;
const HOST = process.env.HOST || '0.0.0.0';

const startServer = async (): Promise<void> => {
  try {
    await testConnection();
    console.log('Database connection established');

    const app = createApp();
    const server = createServer(app);
    attachChatSocket(server, app);
    server.listen(PORT, HOST, () => {
      console.log(`Server is running on ${HOST}:${PORT}`);
    });
  } catch (error) {
    const code = error instanceof Error && 'code' in error ? error.code : 'unknown';
    console.error('Failed to start server', { code });
    process.exit(1);
  }
};

startServer();

