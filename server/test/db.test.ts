import mongoose from 'mongoose';
import { expect, it } from 'vitest';

it('runs a transaction on the single-node replica set', async () => {
  await expect(mongoose.connection.transaction(async () => {})).resolves.not.toThrow();
});
