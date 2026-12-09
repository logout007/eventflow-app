import './env';
import mongoose from 'mongoose';
import { createApp } from './app';
import { startDb, stopDb } from './db';
import { seedIfEmpty } from './seed';

const port = Number(process.env.API_PORT) || 4000;

const uri = await startDb();
await mongoose.connect(uri);
await mongoose.connection.syncIndexes();
await seedIfEmpty();

const server = createApp().listen(port, () => {
  console.log(`API listening on http://localhost:${port}`);
});

async function shutdown() {
  server.close();
  await mongoose.disconnect();
  await stopDb();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
