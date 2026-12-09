import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

// Every query inside connection.transaction() picks up the session automatically.
mongoose.set('transactionAsyncLocalStorage', true);

let replSet: MongoMemoryReplSet | undefined;

/** Returns a MongoDB URI: MONGODB_URI if set, else a fresh in-process single-node replica set. */
export async function startDb(): Promise<string> {
  if (process.env.MONGODB_URI) return process.env.MONGODB_URI;
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  return replSet.getUri('appening');
}

export async function stopDb(): Promise<void> {
  await replSet?.stop();
}
