export * from './config';

/**
 * Category emoji and labels used before the server list loads, and as a
 * fallback if a category slug is missing from the database.
 */
export const CATEGORY_FALLBACKS: Record<string, { label: string; emoji: string }> = {
  technology: { label: 'Technology', emoji: '📱' },
  fashion: { label: 'Fashion', emoji: '👕' },
  home: { label: 'Home & Living', emoji: '🛋️' },
  food: { label: 'Food & Drink', emoji: '🍕' },
  travel: { label: 'Travel', emoji: '✈️' },
  fitness: { label: 'Fitness', emoji: '🏃' },
  beauty: { label: 'Beauty', emoji: '💄' },
  gaming: { label: 'Gaming', emoji: '🎮' },
  books: { label: 'Books & Media', emoji: '📚' },
  kids: { label: 'Kids & Baby', emoji: '🧸' },
  auto: { label: 'Auto', emoji: '🚗' },
  other: { label: 'Other', emoji: '🛍️' },
};

export const DEFAULT_CATEGORY_EMOJI = '🛍️';

/**
 * A deliberately short currency list: these cover the overwhelming
 * majority of users and keep the picker scannable. `decimals` matters
 * for formatting - JPY and KRW have no minor unit.
 */
export const CURRENCIES = [
  { code: 'USD', symbol: '$', name: 'US Dollar', decimals: 2 },
  { code: 'EUR', symbol: '€', name: 'Euro', decimals: 2 },
  { code: 'GBP', symbol: '£', name: 'British Pound', decimals: 2 },
  { code: 'INR', symbol: '₹', name: 'Indian Rupee', decimals: 2 },
  { code: 'CAD', symbol: 'CA$', name: 'Canadian Dollar', decimals: 2 },
  { code: 'AUD', symbol: 'A$', name: 'Australian Dollar', decimals: 2 },
  { code: 'JPY', symbol: '¥', name: 'Japanese Yen', decimals: 0 },
  { code: 'KRW', symbol: '₩', name: 'South Korean Won', decimals: 0 },
  { code: 'BRL', symbol: 'R$', name: 'Brazilian Real', decimals: 2 },
  { code: 'MXN', symbol: 'MX$', name: 'Mexican Peso', decimals: 2 },
  { code: 'ZAR', symbol: 'R', name: 'South African Rand', decimals: 2 },
  { code: 'NGN', symbol: '₦', name: 'Nigerian Naira', decimals: 2 },
  { code: 'TRY', symbol: '₺', name: 'Turkish Lira', decimals: 2 },
  { code: 'AED', symbol: 'AED', name: 'UAE Dirham', decimals: 2 },
  { code: 'SGD', symbol: 'S$', name: 'Singapore Dollar', decimals: 2 },
] as const;

export type CurrencyCode = (typeof CURRENCIES)[number]['code'];

export const URGENCY_OPTIONS = [
  { value: 'low', label: 'No rush', emoji: '🐢', hint: 'I can think about it for a while' },
  { value: 'medium', label: 'Soon', emoji: '🙂', hint: 'Within the next week or two' },
  { value: 'high', label: 'Urgent', emoji: '⚡', hint: 'I need to decide quickly' },
] as const;

export const VISIBILITY_OPTIONS = [
  { value: 'public', label: 'Everyone', emoji: '🌍', hint: 'Anyone on WaitWallet can vote' },
  { value: 'followers', label: 'Followers', emoji: '👥', hint: 'Only people who follow you' },
  { value: 'group', label: 'A group', emoji: '🔒', hint: 'Only members of one private group' },
] as const;

export const DECISION_OPTIONS = [
  { value: 'purchased', label: 'I bought it', emoji: '🛍️' },
  { value: 'not_purchased', label: 'I skipped it', emoji: '⏳' },
  { value: 'considering', label: 'Still thinking', emoji: '🤔' },
] as const;

export const REPORT_REASONS = [
  { value: 'spam', label: 'Spam or advertising' },
  { value: 'harassment', label: 'Harassment or bullying' },
  { value: 'hate', label: 'Hate speech' },
  { value: 'violence', label: 'Violence or threats' },
  { value: 'nudity', label: 'Nudity or sexual content' },
  { value: 'scam', label: 'Scam or fraud' },
  { value: 'self_harm', label: 'Self-harm' },
  { value: 'misinformation', label: 'Misleading information' },
  { value: 'other', label: 'Something else' },
] as const;

/** Sorting and filtering offered on the feed and explore screens. */
export const SORT_OPTIONS = [
  { value: 'active', label: 'Voting Open', emoji: '🗳️' },
  { value: 'trending', label: 'Hot Debates', emoji: '🔥' },
  { value: 'recent', label: 'Newest', emoji: '🕒' },
  { value: 'closing', label: 'Closing Soon', emoji: '⏰' },
  { value: 'budget', label: 'Under $100', emoji: '🏷️' },
  { value: 'priciest', label: 'Big Ticket', emoji: '💎' },
] as const;

export type SortOption = (typeof SORT_OPTIONS)[number]['value'];
