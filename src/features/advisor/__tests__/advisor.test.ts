import { ADVISOR_QUESTIONS, runAdvisor, type AdvisorAnswers } from '../advisor';

const strongBuy: AdvisorAnswers = {
  necessary: 'yes',
  fitsBudget: 'comfortably',
  ownsSimilar: 'no',
  cheaperAlternative: 'no',
  canWait: 'no',
  wantedFor: 'months',
};

const strongWait: AdvisorAnswers = {
  necessary: 'no',
  fitsBudget: 'no',
  ownsSimilar: 'yes',
  cheaperAlternative: 'yes',
  canWait: 'yes',
  wantedFor: 'days',
};

const balanced: AdvisorAnswers = {
  necessary: 'somewhat',
  fitsBudget: 'comfortably',
  ownsSimilar: 'sort_of',
  cheaperAlternative: 'maybe',
  canWait: 'maybe',
  wantedFor: 'weeks',
};

describe('runAdvisor', () => {
  it('recommends BUY when every signal points that way', () => {
    const result = runAdvisor(strongBuy);
    expect(result.verdict).toBe('BUY');
    expect(result.score).toBeGreaterThanOrEqual(66);
    expect(result.pros.length).toBeGreaterThan(0);
  });

  it('recommends WAIT when every signal points that way', () => {
    const result = runAdvisor(strongWait);
    // A known cheaper alternative short-circuits to COMPARE, which is
    // the more useful answer than a flat WAIT.
    expect(['WAIT', 'COMPARE']).toContain(result.verdict);
    expect(result.score).toBeLessThan(45);
    expect(result.cons.length).toBeGreaterThan(0);
  });

  it('keeps the score inside 0-100 for every possible answer set', () => {
    // Exhaustively walk the answer space rather than spot-checking.
    const keys = ADVISOR_QUESTIONS.map((question) => question.key);
    const optionsByKey = Object.fromEntries(
      ADVISOR_QUESTIONS.map((question) => [
        question.key,
        question.options.map((option) => option.value),
      ]),
    ) as Record<string, string[]>;

    const walk = (index: number, partial: Record<string, string>) => {
      if (index === keys.length) {
        const result = runAdvisor(partial as unknown as AdvisorAnswers);
        expect(result.score).toBeGreaterThanOrEqual(0);
        expect(result.score).toBeLessThanOrEqual(100);
        expect(['BUY', 'WAIT', 'COMPARE']).toContain(result.verdict);
        return;
      }
      const key = keys[index]!;
      for (const value of optionsByKey[key]!) {
        walk(index + 1, { ...partial, [key]: value });
      }
    };

    walk(0, {});
  });

  it('steers to COMPARE when a cheaper alternative is already known', () => {
    const result = runAdvisor({ ...balanced, cheaperAlternative: 'yes' });
    expect(result.verdict).toBe('COMPARE');
  });

  it('always returns the disclaimer', () => {
    const result = runAdvisor(balanced);
    expect(result.disclaimer).toMatch(/not professional financial advice/i);
  });

  it('never claims to be financial advice in the headline or suggestion', () => {
    for (const answers of [strongBuy, strongWait, balanced]) {
      const result = runAdvisor(answers);
      expect(result.headline).not.toMatch(/financial advice/i);
      expect(result.suggestion).not.toMatch(/guarantee|certain|will save you/i);
    }
  });

  it('scores a stronger case higher than a weaker one', () => {
    expect(runAdvisor(strongBuy).score).toBeGreaterThan(runAdvisor(balanced).score);
    expect(runAdvisor(balanced).score).toBeGreaterThan(runAdvisor(strongWait).score);
  });

  it('incorporates price, budget, urgency and existing votes context when provided', () => {
    const withOverBudget = runAdvisor(balanced, {
      price: 150,
      budget: 100,
      currency: 'USD',
      urgency: 'low',
      buyVotes: 1,
      waitVotes: 5,
    });
    expect(withOverBudget.cons.some((c) => /exceeds your planned budget/i.test(c))).toBe(true);
    expect(withOverBudget.cons.some((c) => /leans WAIT/i.test(c))).toBe(true);
    expect(withOverBudget.score).toBeLessThan(runAdvisor(balanced).score);

    const withUnderBudget = runAdvisor(balanced, {
      price: 50,
      budget: 100,
      currency: 'USD',
      urgency: 'high',
      buyVotes: 8,
      waitVotes: 1,
    });
    expect(withUnderBudget.pros.some((p) => /well within your budget/i.test(p))).toBe(true);
    expect(withUnderBudget.pros.some((p) => /leans BUY/i.test(p))).toBe(true);
    expect(withUnderBudget.score).toBeGreaterThan(runAdvisor(balanced).score);
  });
});
