import { z } from 'zod';

import { CURRENCIES } from '@/constants';

/**
 * Validation schemas shared by the forms and the tests.
 *
 * These mirror the CHECK constraints in the migrations. The database is
 * still the authority - a client can be modified - but matching the
 * rules here means a user sees a helpful message instead of a raw
 * constraint violation.
 */

const currencyCodes = CURRENCIES.map((c) => c.code) as [string, ...string[]];

export const emailSchema = z
  .email({ message: 'Enter a valid email address.' })
  .max(254, 'That email address is too long.')
  .transform((value) => value.trim().toLowerCase());

/**
 * Password rules.
 *
 * Length is the requirement that actually matters, so the minimum is
 * 10 rather than the usual 8, and we do not demand a zoo of symbol
 * classes that mostly produce "Password1!".
 */
export const passwordSchema = z
  .string()
  .min(10, 'Use at least 10 characters.')
  .max(72, 'Passwords can be at most 72 characters.')
  .refine((value) => /[a-zA-Z]/.test(value), 'Include at least one letter.')
  .refine((value) => /[0-9]|[^a-zA-Z0-9]/.test(value), 'Include a number or a symbol.');

export const usernameSchema = z
  .string()
  .min(3, 'At least 3 characters.')
  .max(24, 'At most 24 characters.')
  .regex(/^[a-zA-Z0-9_.]+$/, 'Letters, numbers, underscore and full stop only.');

export const signUpSchema = z
  .object({
    email: emailSchema,
    username: usernameSchema,
    password: passwordSchema,
    confirmPassword: z.string(),
    acceptedTerms: z.literal(true, {
      message: 'Please accept the terms to continue.',
    }),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Those passwords do not match.',
    path: ['confirmPassword'],
  });

export type SignUpValues = z.infer<typeof signUpSchema>;

export const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Enter your password.'),
});

export type SignInValues = z.infer<typeof signInSchema>;

export const resetPasswordSchema = z.object({ email: emailSchema });
export type ResetPasswordValues = z.infer<typeof resetPasswordSchema>;

export const newPasswordSchema = z
  .object({
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Those passwords do not match.',
    path: ['confirmPassword'],
  });

/**
 * Money arrives from a TextInput as a string. Accepting both comma and
 * full stop as the decimal mark avoids a frustrating failure for users
 * in locales that type "1,99".
 */
const moneyField = (label: string) =>
  z
    .union([z.string(), z.number()])
    .transform((value) =>
      typeof value === 'number' ? value : Number(value.replace(/\s/g, '').replace(',', '.')),
    )
    .refine((value) => Number.isFinite(value), `Enter ${label} as a number.`)
    .refine((value) => value >= 0, `${label} cannot be negative.`)
    .refine((value) => value < 1e12, `That ${label} is unrealistically large.`);

export const createRequestSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(3, 'Give it a name of at least 3 characters.')
      .max(120, 'Keep the name under 120 characters.'),
    description: z.string().trim().max(4000, 'That is too long.').optional().or(z.literal('')),
    price: moneyField('the price'),
    currency: z.enum(currencyCodes),
    budget: z
      .union([z.string(), z.number()])
      .optional()
      .transform((value) => {
        if (value === undefined || value === '' || value === null) return null;
        const parsed = typeof value === 'number' ? value : Number(String(value).replace(',', '.'));
        return Number.isFinite(parsed) ? parsed : null;
      }),
    categoryId: z.string().nullable().optional(),
    reason: z
      .string()
      .trim()
      .min(3, 'Tell people why you want it.')
      .max(1000, 'Keep the reason under 1000 characters.'),
    currentAlternative: z.string().trim().max(500).optional().or(z.literal('')),
    urgency: z.enum(['low', 'medium', 'high']),
    visibility: z.enum(['public', 'followers', 'group']),
    groupId: z.string().nullable().optional(),
    blindVoting: z.boolean(),
    votingHours: z.number().int().min(1).max(720),
    imageUris: z.array(z.string()).max(4, 'You can add up to 4 images.'),
  })
  // Mirrors the purchase_requests_group_consistency CHECK constraint.
  .refine((data) => data.visibility !== 'group' || Boolean(data.groupId), {
    message: 'Choose which group can see this.',
    path: ['groupId'],
  });

export type CreateRequestValues = z.input<typeof createRequestSchema>;
export type CreateRequestParsed = z.output<typeof createRequestSchema>;

export const editProfileSchema = z.object({
  username: usernameSchema,
  displayName: z
    .string()
    .trim()
    .max(60, 'Keep it under 60 characters.')
    .optional()
    .or(z.literal('')),
  bio: z
    .string()
    .trim()
    .max(280, 'Bios are limited to 280 characters.')
    .optional()
    .or(z.literal('')),
  countryCode: z
    .string()
    .trim()
    .regex(/^[A-Za-z]{2}$/, 'Use a two-letter country code.')
    .optional()
    .or(z.literal('')),
  defaultCurrency: z.enum(currencyCodes),
  visibility: z.enum(['public', 'followers', 'private']),
});

export type EditProfileValues = z.infer<typeof editProfileSchema>;

export const commentSchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, 'Write something first.')
    .max(2000, 'Comments are limited to 2000 characters.'),
});

export const createGroupSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Give the group a name.')
    .max(60, 'Keep the name under 60 characters.'),
  description: z.string().trim().max(500, 'That is too long.').optional().or(z.literal('')),
  isPrivate: z.boolean(),
});

export type CreateGroupValues = z.infer<typeof createGroupSchema>;

export const reportSchema = z.object({
  reasonCode: z.string().min(1, 'Choose a reason.'),
  details: z
    .string()
    .trim()
    .max(1000, 'Keep it under 1000 characters.')
    .optional()
    .or(z.literal('')),
});

export type ReportValues = z.infer<typeof reportSchema>;

export const voteReasonSchema = z.object({
  reason: z.string().trim().max(500, 'Keep it under 500 characters.').optional().or(z.literal('')),
});
