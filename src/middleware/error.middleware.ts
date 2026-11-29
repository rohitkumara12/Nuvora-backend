import { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../errors/appError';

// VALIDATION ERROR: Zod
function handleZodError(error: ZodError, res: Response) {
  return res.status(400).json({
    success: false,
    message: 'Validation failed',
    errors: error.issues.map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message,
    })),
    data: {},
  });
}

// APPLICATION ERROR
function handleAppError(error: AppError, res: Response) {
  return res.status(error.status).json({
    success: false,
    message: error.message,
    data: {},
  });
}

// INTERNAL SERVER ERROR
function handleInternalError(res: Response) {
  return res.status(500).json({
    success: false,
    message: 'Internal server error',
    data: {},
  });
}

// MAIN ERROR MIDDLEWARE
export const errorMiddleware = (
  error: unknown,
  _: Request,
  res: Response,
  __: NextFunction,
) => {
  if (error instanceof ZodError) {
    return handleZodError(error, res);
  }
  if (error instanceof AppError) {
    return handleAppError(error, res);
  }
  return handleInternalError(res);
};
