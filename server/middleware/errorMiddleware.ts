import type { NextFunction, Request, Response } from 'express';

export function notFoundApiHandler(req: Request, res: Response): void {
  res.status(404).json({ error: `API route not found: ${req.method} ${req.originalUrl}` });
}

export function errorMiddleware(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  const statusCode =
    typeof (err as { status?: number })?.status === 'number'
      ? (err as { status: number }).status
      : 500;

  const message =
    statusCode < 500 && err instanceof Error
      ? err.message
      : 'An unexpected server error occurred. Please try again.';

  if (statusCode >= 500) {
    console.error('[ServerError]', err);
  }

  res.status(statusCode).json({ error: message });
}
