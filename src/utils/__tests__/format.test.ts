import {
  formatCount,
  formatMoney,
  initials,
  plural,
  timeAgo,
  timeRemaining,
  truncate,
  voteSplit,
} from '../format';

describe('voteSplit', () => {
  it('returns zeroes when nobody has voted', () => {
    expect(voteSplit(0, 0)).toEqual({ buyPct: 0, waitPct: 0, total: 0 });
  });

  it('splits evenly at a tie', () => {
    expect(voteSplit(5, 5)).toEqual({ buyPct: 50, waitPct: 50, total: 10 });
  });

  /**
   * The important property: percentages must always add to exactly 100,
   * otherwise the bar renders with a visible gap or overlap.
   */
  it('always sums to 100 for any non-empty tally', () => {
    for (let buy = 0; buy <= 20; buy += 1) {
      for (let wait = 0; wait <= 20; wait += 1) {
        if (buy + wait === 0) continue;
        const { buyPct, waitPct } = voteSplit(buy, wait);
        expect(buyPct + waitPct).toBe(100);
      }
    }
  });

  it('handles the classic 1/3 rounding case without drifting', () => {
    const { buyPct, waitPct, total } = voteSplit(1, 2);
    expect(total).toBe(3);
    expect(buyPct + waitPct).toBe(100);
    expect(buyPct).toBe(33);
    expect(waitPct).toBe(67);
  });

  it('treats negative input as zero rather than producing nonsense', () => {
    expect(voteSplit(-5, 10).total).toBe(10);
  });
});

describe('formatMoney', () => {
  it('formats a normal amount', () => {
    expect(formatMoney(1234.5, 'USD', { locale: 'en-US' })).toContain('1,234.50');
  });

  it('renders an em dash for missing values rather than NaN', () => {
    expect(formatMoney(null)).toBe('—');
    expect(formatMoney(undefined)).toBe('—');
    expect(formatMoney(Number.NaN)).toBe('—');
  });

  it('omits minor units for zero-decimal currencies', () => {
    const result = formatMoney(1500, 'JPY', { locale: 'en-US' });
    expect(result).not.toContain('.00');
  });

  it('does not throw on an unknown currency code', () => {
    expect(() => formatMoney(10, 'ZZZ')).not.toThrow();
  });
});

describe('formatCount', () => {
  it.each([
    [0, '0'],
    [999, '999'],
    [1000, '1k'],
    [1500, '1.5k'],
    [12_000, '12k'],
    [1_500_000, '1.5m'],
  ])('formats %s as %s', (input, expected) => {
    expect(formatCount(input)).toBe(expected);
  });
});

describe('timeRemaining', () => {
  const now = new Date('2026-01-01T12:00:00Z');

  it('reports an expired window', () => {
    const result = timeRemaining('2025-12-31T12:00:00Z', now);
    expect(result.expired).toBe(true);
    expect(result.label).toBe('Voting closed');
  });

  it('marks the last hour as urgent', () => {
    const result = timeRemaining('2026-01-01T12:30:00Z', now);
    expect(result.urgent).toBe(true);
    expect(result.expired).toBe(false);
    expect(result.label).toBe('30m left');
  });

  it('does not mark a multi-day window as urgent', () => {
    const result = timeRemaining('2026-01-04T12:00:00Z', now);
    expect(result.urgent).toBe(false);
    expect(result.label).toBe('3d left');
  });

  it('handles a malformed date without throwing', () => {
    expect(() => timeRemaining('not-a-date', now)).not.toThrow();
    expect(timeRemaining('not-a-date', now).label).toBe('');
  });
});

describe('timeAgo', () => {
  const now = new Date('2026-01-01T12:00:00Z');

  it.each([
    ['2026-01-01T11:59:50Z', 'just now'],
    ['2026-01-01T11:30:00Z', '30m ago'],
    ['2026-01-01T09:00:00Z', '3h ago'],
    ['2025-12-29T12:00:00Z', '3d ago'],
  ])('renders %s as %s', (iso, expected) => {
    expect(timeAgo(iso, now)).toBe(expected);
  });

  it('returns an empty string for null', () => {
    expect(timeAgo(null, now)).toBe('');
  });
});

describe('small helpers', () => {
  it('derives initials from one or two names', () => {
    expect(initials('Ada Lovelace')).toBe('AL');
    expect(initials('ada')).toBe('AD');
    expect(initials('')).toBe('?');
    expect(initials(null)).toBe('?');
  });

  it('truncates only when needed', () => {
    expect(truncate('short', 10)).toBe('short');

    // "At most max", not "exactly max": trailing whitespace is trimmed
    // before the ellipsis is appended, so a cut landing after a space
    // comes back one character shorter.
    const cut = truncate('a much longer string', 8);
    expect(cut.length).toBeLessThanOrEqual(8);
    expect(cut.endsWith('…')).toBe(true);
    expect(cut).toBe('a much…');
  });

  it('pluralises', () => {
    expect(plural(1, 'vote')).toBe('vote');
    expect(plural(2, 'vote')).toBe('votes');
    expect(plural(0, 'vote')).toBe('votes');
  });
});
