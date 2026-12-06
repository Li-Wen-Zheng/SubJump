export type SubJumpErrorCode =
  | 'NO_VIDEO'
  | 'NO_CAPTIONS'
  | 'FETCH_FAILED'
  | 'LOGIN_REQUIRED'
  | 'RATE_LIMITED'
  | 'SIGN_FAILED'
  | 'RISK_CONTROL'
  | 'OWNERSHIP_MISMATCH'
  | 'UNSUPPORTED'
  | 'NO_AUDIO_TRACK'
  | 'CAPTURE_FAILED'
  | 'TRANSLATE_FAILED';

/** 带可读文案与可重试标记的面向上层错误。 */
export class SubJumpError extends Error {
  readonly code: SubJumpErrorCode;
  readonly retryable: boolean;
  readonly detail?: string;

  constructor(code: SubJumpErrorCode, message: string, options: { retryable?: boolean; detail?: string } = {}) {
    super(message);
    this.name = 'SubJumpError';
    this.code = code;
    this.retryable = options.retryable ?? false;
    if (options.detail) this.detail = options.detail;
  }
}

export function toError(error: unknown): Error {
  if (error instanceof Error) return error;
  return new Error(typeof error === 'string' ? error : '未知错误');
}

export function describeError(error: unknown): { code: SubJumpErrorCode | 'UNKNOWN'; message: string; retryable: boolean } {
  const err = toError(error);
  if (err instanceof SubJumpError) {
    return { code: err.code, message: err.message, retryable: err.retryable };
  }
  return { code: 'UNKNOWN', message: err.message || '未知错误', retryable: true };
}
