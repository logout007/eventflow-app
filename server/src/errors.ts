import type { ErrorRequestHandler } from 'express';
import mongoose from 'mongoose';
import { ZodError } from 'zod';

export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'ALREADY_REGISTERED'
  | 'EVENT_FULL'
  | 'EVENT_STARTED'
  | 'EVENT_NOT_AVAILABLE'
  | 'CAPACITY_BELOW_REGISTRATIONS';

export class AppError extends Error {
  constructor(
    public status: number,
    public code: ErrorCode,
    message: string,
    public fields?: Record<string, string>,
  ) {
    super(message);
  }
}

export const notFound = (what = 'That item') => new AppError(404, 'NOT_FOUND', `${what} was not found.`);

export const validationError = (fields: Record<string, string>) =>
  new AppError(400, 'VALIDATION_ERROR', 'Please fix the highlighted fields.', fields);

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof ZodError) {
    const fields: Record<string, string> = {};
    for (const issue of err.issues) {
      const key = issue.path.length ? issue.path.join('.') : 'body';
      fields[key] ??= issue.message;
    }
    err = validationError(fields);
  } else if (err instanceof mongoose.Error.CastError) {
    err = notFound();
  } else if (err?.type === 'entity.parse.failed') {
    err = new AppError(400, 'VALIDATION_ERROR', 'The request body is not valid JSON.');
  } else if (err?.type === 'entity.too.large') {
    err = new AppError(413, 'VALIDATION_ERROR', 'That request is too large.');
  }

  if (err instanceof AppError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message, fields: err.fields } });
    return;
  }
  console.error(err);
  res.status(500).json({ error: { code: 'INTERNAL', message: 'Something went wrong. Please try again.' } });
};
