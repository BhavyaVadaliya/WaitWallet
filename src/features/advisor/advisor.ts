/**
 * The offline purchase advisor.
 *
 * This is a transparent, rule-based scorer that runs entirely on the
 * device. There is no API call, no key to configure, and no cost. The
 * whole model is visible in this file, which is the point: a user can
 * be told exactly why it said what it said.
 *
 * It is DECISION SUPPORT, not financial advice. Nothing here accounts
 * for anyone's actual finances, debts, or circumstances, and the UI
 * must always show the accompanying disclaimer.
 */

export type AdvisorAnswers = {
  /** Is this a need rather than a want? */
  necessary: 'yes' | 'somewhat' | 'no';
  /** Does it fit the budget the user set? */
  fitsBudget: 'comfortably' | 'tight' | 'no' | 'unsure';
  /** Do they already own something that does the job? */
  ownsSimilar: 'yes' | 'sort_of' | 'no';
  /** Is there a cheaper option they have found? */
  cheaperAlternative: 'yes' | 'maybe' | 'no';
  /** Could the purchase wait a month without real cost? */
  canWait: 'yes' | 'maybe' | 'no';
  /** How long have they wanted it? */
  wantedFor: 'days' | 'weeks' | 'months';
};

export type RequestAdvisorContext = {
  price?: number | null;
  currency?: string | null;
  budget?: number | null;
  urgency?: 'low' | 'medium' | 'high' | null;
  buyVotes?: number | null;
  waitVotes?: number | null;
};

export type AdvisorVerdict = 'BUY' | 'WAIT' | 'COMPARE';

export type AdvisorResult = {
  verdict: AdvisorVerdict;
  /** 0-100. Higher means the case for buying is stronger. */
  score: number;
  headline: string;
  emoji: string;
  /** Points in favour of buying. */
  pros: string[];
  /** Points against, or things to check first. */
  cons: string[];
  /** One concrete next step. */
  suggestion: string;
  disclaimer: string;
};

export const ADVISOR_DISCLAIMER =
  'This is general decision support, not professional financial advice. ' +
  'It does not know your income, debts or circumstances. For decisions that matter ' +
  'to your finances, speak to a qualified advisor.';

export function deriveDefaultAnswersFromContext(
  context?: RequestAdvisorContext,
): Partial<AdvisorAnswers> {
  if (!context) return {};
  const defaults: Partial<AdvisorAnswers> = {};

  if (
    typeof context.price === 'number' &&
    typeof context.budget === 'number' &&
    context.budget > 0
  ) {
    if (context.price <= context.budget * 0.8) {
      defaults.fitsBudget = 'comfortably';
    } else if (context.price <= context.budget) {
      defaults.fitsBudget = 'tight';
    } else {
      defaults.fitsBudget = 'no';
    }
  }

  if (context.urgency) {
    if (context.urgency === 'high') {
      defaults.canWait = 'no';
      defaults.necessary = 'yes';
    } else if (context.urgency === 'medium') {
      defaults.canWait = 'maybe';
      defaults.necessary = 'somewhat';
    } else if (context.urgency === 'low') {
      defaults.canWait = 'yes';
      defaults.necessary = 'no';
    }
  }

  return defaults;
}

/** Each answer contributes a signed weight to the buy-case score. */
const WEIGHTS: {
  [K in keyof AdvisorAnswers]: Record<AdvisorAnswers[K], number>;
} = {
  necessary: { yes: 26, somewhat: 8, no: -14 },
  fitsBudget: { comfortably: 22, tight: -6, no: -28, unsure: -8 },
  ownsSimilar: { no: 14, sort_of: -6, yes: -22 },
  cheaperAlternative: { no: 10, maybe: -8, yes: -18 },
  canWait: { no: 16, maybe: -4, yes: -16 },
  wantedFor: { months: 16, weeks: 4, days: -10 },
};

const REASONS: {
  [K in keyof AdvisorAnswers]: Partial<Record<AdvisorAnswers[K], string>>;
} = {
  necessary: {
    yes: 'You described this as something you genuinely need.',
    somewhat: 'This sits between a need and a want.',
    no: 'You said this is a want rather than a need.',
  },
  fitsBudget: {
    comfortably: 'It fits comfortably within the budget you set.',
    tight: 'It would stretch your budget.',
    no: 'It does not fit the budget you set.',
    unsure: 'You are not sure whether this fits your budget.',
  },
  ownsSimilar: {
    no: 'You do not already own anything that does this job.',
    sort_of: 'You own something that partly does this job already.',
    yes: 'You already own something similar.',
  },
  cheaperAlternative: {
    no: 'You have not found a cheaper option that works.',
    maybe: 'There may be a cheaper option worth checking.',
    yes: 'You have already found a cheaper alternative.',
  },
  canWait: {
    no: 'Waiting would cost you something real.',
    maybe: 'Waiting might be inconvenient.',
    yes: 'This could wait a month without real cost.',
  },
  wantedFor: {
    months: 'You have wanted this for months, so it is not an impulse.',
    weeks: 'You have been thinking about this for a few weeks.',
    days: 'This is a very recent want, which is often an impulse.',
  },
};

/** Weights are symmetric around a neutral 50. */
const MAX_POSITIVE = Object.values(WEIGHTS)
  .flatMap((group) => Object.values(group) as number[])
  .filter((value) => value > 0)
  .reduce((sum, value) => sum + value, 0);

export function runAdvisor(
  answers: AdvisorAnswers,
  context?: RequestAdvisorContext,
): AdvisorResult {
  let raw = 0;
  const pros: string[] = [];
  const cons: string[] = [];

  (Object.keys(WEIGHTS) as (keyof AdvisorAnswers)[]).forEach((key) => {
    const answer = answers[key];
    const weight = (WEIGHTS[key] as Record<string, number>)[answer] ?? 0;
    raw += weight;

    const reason = (REASONS[key] as Record<string, string | undefined>)[answer];
    if (!reason) return;
    if (weight > 0) pros.push(reason);
    else if (weight < 0) cons.push(reason);
  });

  if (context) {
    if (
      typeof context.price === 'number' &&
      typeof context.budget === 'number' &&
      context.budget > 0
    ) {
      const cur = context.currency ? `${context.currency} ` : '';
      if (context.price > context.budget) {
        cons.push(
          `The asking price (${cur}${context.price}) exceeds your planned budget (${cur}${context.budget}).`,
        );
        raw -= 14;
      } else if (context.price <= context.budget * 0.8) {
        pros.push(
          `The asking price (${cur}${context.price}) is well within your budget (${cur}${context.budget}).`,
        );
        raw += 10;
      }
    }

    const buy = context.buyVotes ?? 0;
    const wait = context.waitVotes ?? 0;
    if (buy + wait >= 2) {
      if (wait > buy) {
        cons.push(`Community feedback leans WAIT (${wait} wait vs ${buy} buy votes).`);
        raw -= 10;
      } else if (buy > wait) {
        pros.push(`Community feedback leans BUY (${buy} buy vs ${wait} wait votes).`);
        raw += 10;
      }
    }
  }

  // Map the signed total onto 0-100, with 50 as "genuinely balanced".
  const score = Math.max(0, Math.min(100, Math.round(50 + (raw / MAX_POSITIVE) * 50)));

  let verdict: AdvisorVerdict;
  let headline: string;
  let emoji: string;
  let suggestion: string;

  if (answers.cheaperAlternative === 'yes' && score < 72) {
    // A known cheaper option dominates: comparing is the obvious step.
    verdict = 'COMPARE';
    emoji = '⚖️';
    headline = 'Compare it against the cheaper option first';
    suggestion =
      'Put the two side by side. If the cheaper one does the job, the difference is money you keep.';
  } else if (score >= 66) {
    verdict = 'BUY';
    emoji = '👍';
    headline = 'The case for buying looks reasonable';
    suggestion =
      'Your answers point one way. Post it to the community anyway if you want a second opinion.';
  } else if (score <= 44) {
    verdict = 'WAIT';
    emoji = '⏳';
    headline = 'This one looks worth waiting on';
    suggestion =
      'Give it a week and see whether you still want it. Most impulse wants fade; real needs do not.';
  } else {
    verdict = 'COMPARE';
    emoji = '🤔';
    headline = 'It is genuinely balanced';
    suggestion =
      'There is no clear answer from your answers alone. This is a good one to put to the community.';
  }

  return {
    verdict,
    score,
    headline,
    emoji,
    pros,
    cons,
    suggestion,
    disclaimer: ADVISOR_DISCLAIMER,
  };
}

export const ADVISOR_QUESTIONS = [
  {
    key: 'necessary' as const,
    emoji: '🤔',
    question: 'Do you actually need this?',
    help: 'Be honest with yourself here.',
    options: [
      { value: 'yes' as const, label: 'Yes, I need it' },
      { value: 'somewhat' as const, label: 'Somewhere in between' },
      { value: 'no' as const, label: 'No, I just want it' },
    ],
  },
  {
    key: 'fitsBudget' as const,
    emoji: '💰',
    question: 'Does it fit your budget?',
    help: 'Your budget, not what you could stretch to.',
    options: [
      { value: 'comfortably' as const, label: 'Comfortably' },
      { value: 'tight' as const, label: 'It would be tight' },
      { value: 'no' as const, label: 'No, it does not' },
      { value: 'unsure' as const, label: 'I am not sure' },
    ],
  },
  {
    key: 'ownsSimilar' as const,
    emoji: '📦',
    question: 'Do you already own something similar?',
    help: 'Something that does the same job, even imperfectly.',
    options: [
      { value: 'no' as const, label: 'No, nothing like it' },
      { value: 'sort_of' as const, label: 'Sort of' },
      { value: 'yes' as const, label: 'Yes, I do' },
    ],
  },
  {
    key: 'cheaperAlternative' as const,
    emoji: '🔍',
    question: 'Is there a cheaper option?',
    help: 'A different brand, a used one, or repairing what you have.',
    options: [
      { value: 'no' as const, label: 'No, I have looked' },
      { value: 'maybe' as const, label: 'Maybe, I have not checked' },
      { value: 'yes' as const, label: 'Yes, I found one' },
    ],
  },
  {
    key: 'canWait' as const,
    emoji: '⏳',
    question: 'Could this wait a month?',
    help: 'Would waiting actually cost you anything?',
    options: [
      { value: 'no' as const, label: 'No, waiting costs me' },
      { value: 'maybe' as const, label: 'It would be inconvenient' },
      { value: 'yes' as const, label: 'Yes, easily' },
    ],
  },
  {
    key: 'wantedFor' as const,
    emoji: '📅',
    question: 'How long have you wanted this?',
    help: 'Time is the cheapest test of whether a want is real.',
    options: [
      { value: 'months' as const, label: 'Months' },
      { value: 'weeks' as const, label: 'A few weeks' },
      { value: 'days' as const, label: 'Days, or less' },
    ],
  },
];
