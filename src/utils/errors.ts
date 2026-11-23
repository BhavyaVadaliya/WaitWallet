import type { PostgrestError } from '@supabase/supabase-js';

/**
 * Turn backend errors into something a person can act on.
 *
 * The database raises deliberate, human-readable messages for business
 * rules (for example "you cannot vote on your own purchase request").
 * Those are safe and useful to surface verbatim. Everything else gets a
 * generic message, because raw Postgres errors leak schema details and
 * mean nothing to a user.
 */

const FRIENDLY_BY_CODE: Record<string, string> = {
  '23505': 'That already exists.',
  '23503': 'That item no longer exists.',
  '23514': 'That value is not allowed.',
  '42501': 'You do not have permission to do that.',
  PGRST116: 'We could not find that.',
  PGRST301: 'Your session has expired. Please sign in again.',
};

/** Messages our own functions raise with RAISE EXCEPTION are plain prose. */
function looksLikeOurMessage(message: string): boolean {
  if (!message) return false;
  if (message.length > 200) return false;
  // Postgres internals tend to contain these; our messages never do.
  return !/relation |column |syntax error|function .*does not exist|violates /i.test(message);
}

export function describeError(error: unknown, fallback = 'Something went wrong.'): string {
  if (!error) return fallback;

  if (typeof error === 'string') return error;

  if (typeof error === 'object') {
    const err = error as Partial<PostgrestError> & { message?: string; status?: number };

    if (err.code && FRIENDLY_BY_CODE[err.code] && !looksLikeOurMessage(err.message ?? '')) {
      return FRIENDLY_BY_CODE[err.code]!;
    }

    if (err.message) {
      if (/Failed to fetch|Network request failed|fetch failed/i.test(err.message)) {
        return 'No connection. Check your internet and try again.';
      }
      if (/Invalid login credentials/i.test(err.message)) {
        return 'That email or password is not right.';
      }
      if (/Email not confirmed/i.test(err.message)) {
        return 'Please confirm your email address first. Check your inbox for the link.';
      }
      if (/User already registered/i.test(err.message)) {
        return 'An account with that email already exists. Try signing in.';
      }
      if (/rate limit|too many requests/i.test(err.message)) {
        return 'Too many attempts. Please wait a minute and try again.';
      }
      if (looksLikeOurMessage(err.message)) {
        // Capitalise the first letter of our lower-case SQL messages.
        return err.message.charAt(0).toUpperCase() + err.message.slice(1);
      }
    }
  }

  return fallback;
}

/** Narrow unknown to Error for logging without losing the original. */
export function toError(value: unknown): Error {
  return value instanceof Error ? value : new Error(String(value));
}

export class ConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigurationError';
  }
}
