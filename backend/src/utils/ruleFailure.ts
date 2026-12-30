import type { Response } from 'express';

const STATUS: Record<string, number> = {
  NOT_FOUND: 404,
  MATCH_NOT_FOUND: 404,
  FORBIDDEN: 403,
  PLAYER_UNAVAILABLE: 403,
  INVALID_MESSAGE: 400,
  INVALID_ACTION: 400,
  INVALID_REASON: 400,
  DATE_OUT_OF_RANGE: 400,
  INVALID_SLOTS: 400,
  NOT_IN_A_ROW: 400,
  DECISION_MISSING: 400,
  REASON_MISSING: 400,
  CAPTAIN_REQUIRED: 403,
  OWN_VENUE: 403,
  SUPPORT_LIMIT: 429,
  INVITE_EXPIRED: 410,
  SERVER_ERROR: 500,
  OPERATION_FAILED: 500,
};

/** Sends a refused rule as a clear message plus a code the app can act on. */
export function sendRuleFailure(res: Response, failure: { code?: string; error?: string }): void {
  const status = STATUS[failure.code || ''] ?? 409;
  res.status(status).json({
    error: status === 500 ? 'Something went wrong. Please try again.' : failure.error || 'This action is not available.',
    code: failure.code,
  });
}
