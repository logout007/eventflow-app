import cookieParser from 'cookie-parser';
import express from 'express';
import { errorHandler, notFound } from './errors';
import { api } from './routes';

export function createApp() {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api', api);
  app.use('/api', (_req, _res, next) => next(notFound('That endpoint')));
  app.use(errorHandler);
  return app;
}
