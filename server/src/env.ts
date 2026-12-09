// Loads the repo-root .env (if present) before any other module reads process.env.
import { fileURLToPath } from 'node:url';

try {
  process.loadEnvFile(fileURLToPath(new URL('../../.env', import.meta.url)));
} catch {
  // No .env file: defaults apply.
}
