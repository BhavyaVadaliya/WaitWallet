import { describeError, toError } from '../errors';

describe('describeError', () => {
  it('passes through a plain string', () => {
    expect(describeError('Something specific')).toBe('Something specific');
  });

  it('falls back when given nothing', () => {
    expect(describeError(null)).toBe('Something went wrong.');
    expect(describeError(undefined, 'Custom fallback')).toBe('Custom fallback');
  });

  /**
   * The database raises deliberate, human-readable messages for business
   * rules. Those are the most useful thing we can show, so they must
   * survive intact (bar capitalisation).
   */
  it('surfaces our own business-rule messages verbatim', () => {
    expect(
      describeError({ code: '42501', message: 'you cannot vote on your own purchase request' }),
    ).toBe('You cannot vote on your own purchase request');

    expect(describeError({ code: '23514', message: 'voting on this request is closed' })).toBe(
      'Voting on this request is closed',
    );
  });

  it('hides raw Postgres internals behind a friendly message', () => {
    expect(
      describeError({
        code: '42501',
        message: 'new row violates row-level security policy for relation "votes"',
      }),
    ).toBe('You do not have permission to do that.');
  });

  it('maps a unique violation to something a person understands', () => {
    expect(
      describeError({ code: '23505', message: 'duplicate key value violates unique constraint' }),
    ).toBe('That already exists.');
  });

  it('recognises a network failure', () => {
    expect(describeError({ message: 'Network request failed' })).toMatch(/no connection/i);
  });

  it('translates common auth errors', () => {
    expect(describeError({ message: 'Invalid login credentials' })).toMatch(/not right/i);
    expect(describeError({ message: 'Email not confirmed' })).toMatch(/confirm your email/i);
    expect(describeError({ message: 'User already registered' })).toMatch(/already exists/i);
  });

  it('recognises rate limiting', () => {
    expect(describeError({ message: 'Request rate limit reached' })).toMatch(/too many attempts/i);
  });

  it('does not leak a very long internal message', () => {
    const long = 'relation "x" '.repeat(50);
    expect(describeError({ message: long })).toBe('Something went wrong.');
  });
});

describe('toError', () => {
  it('passes an Error through unchanged', () => {
    const error = new Error('boom');
    expect(toError(error)).toBe(error);
  });

  it('wraps anything else', () => {
    expect(toError('boom')).toBeInstanceOf(Error);
    expect(toError({ a: 1 }).message).toContain('object');
  });
});
