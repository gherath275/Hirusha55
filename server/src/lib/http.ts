import type { Response } from 'express';

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public code = 'error',
    public details?: unknown,
  ) {
    super(message);
  }
}

export function assert(condition: unknown, status: number, message: string, code = 'error', details?: unknown) {
  if (!condition) throw new HttpError(status, message, code, details);
}

export function ok<T>(res: Response, data: T, status = 200) {
  res.status(status).json(data);
}

export function clientIp(req: { ip?: string; headers: Record<string, any> }): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string') return forwarded.split(',')[0].trim();
  return req.ip || '';
}
