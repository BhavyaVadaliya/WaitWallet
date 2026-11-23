import {
  createGroupSchema,
  createRequestSchema,
  editProfileSchema,
  passwordSchema,
  signInSchema,
  signUpSchema,
  usernameSchema,
} from '../validation';

const validRequest = {
  title: 'Noise-cancelling headphones',
  description: '',
  price: '279.99',
  currency: 'USD',
  budget: '',
  categoryId: null,
  reason: 'My old pair broke and I commute 90 minutes a day.',
  currentAlternative: '',
  urgency: 'medium' as const,
  visibility: 'public' as const,
  groupId: null,
  blindVoting: false,
  votingHours: 72,
  imageUris: [],
};

describe('usernameSchema', () => {
  it.each(['ada', 'ada_lovelace', 'ada.l', 'user123'])('accepts %s', (value) => {
    expect(usernameSchema.safeParse(value).success).toBe(true);
  });

  it.each([
    ['ab', 'too short'],
    ['a'.repeat(25), 'too long'],
    ['ada lovelace', 'contains a space'],
    ['ada-lovelace', 'contains a hyphen'],
    ['ada@home', 'contains a symbol'],
  ])('rejects %s (%s)', (value) => {
    expect(usernameSchema.safeParse(value).success).toBe(false);
  });
});

describe('passwordSchema', () => {
  it('accepts a long password with a letter and a digit', () => {
    expect(passwordSchema.safeParse('correct-horse-9').success).toBe(true);
  });

  it('rejects anything under ten characters', () => {
    expect(passwordSchema.safeParse('short1!').success).toBe(false);
  });

  it('rejects letters alone', () => {
    expect(passwordSchema.safeParse('abcdefghijkl').success).toBe(false);
  });

  it('accepts a symbol in place of a digit', () => {
    expect(passwordSchema.safeParse('abcdefghij!').success).toBe(true);
  });
});

describe('signUpSchema', () => {
  const base = {
    email: 'Ada@Example.COM',
    username: 'ada',
    password: 'correct-horse-9',
    confirmPassword: 'correct-horse-9',
    acceptedTerms: true as const,
  };

  it('accepts a valid sign-up and normalises the email', () => {
    const result = signUpSchema.safeParse(base);
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.email).toBe('ada@example.com');
  });

  it('rejects mismatched passwords, pointing at the confirm field', () => {
    const result = signUpSchema.safeParse({ ...base, confirmPassword: 'something-else-1' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((issue) => issue.path.includes('confirmPassword'))).toBe(
        true,
      );
    }
  });

  it('rejects an unaccepted terms checkbox', () => {
    const result = signUpSchema.safeParse({ ...base, acceptedTerms: false });
    expect(result.success).toBe(false);
  });

  it('rejects a malformed email', () => {
    expect(signUpSchema.safeParse({ ...base, email: 'not-an-email' }).success).toBe(false);
  });
});

describe('signInSchema', () => {
  it('requires a password but does not impose sign-up rules on it', () => {
    // An existing account may predate the current password policy.
    expect(signInSchema.safeParse({ email: 'a@b.com', password: 'old' }).success).toBe(true);
    expect(signInSchema.safeParse({ email: 'a@b.com', password: '' }).success).toBe(false);
  });
});

describe('createRequestSchema', () => {
  it('accepts a valid request and coerces the price to a number', () => {
    const result = createRequestSchema.safeParse(validRequest);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.price).toBeCloseTo(279.99);
      expect(typeof result.data.price).toBe('number');
    }
  });

  it('accepts a comma as the decimal separator', () => {
    const result = createRequestSchema.safeParse({ ...validRequest, price: '1299,50' });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.price).toBeCloseTo(1299.5);
  });

  it('rejects a negative price', () => {
    expect(createRequestSchema.safeParse({ ...validRequest, price: '-10' }).success).toBe(false);
  });

  it('rejects a price that is not a number', () => {
    expect(createRequestSchema.safeParse({ ...validRequest, price: 'free' }).success).toBe(false);
  });

  it('rejects a title under three characters', () => {
    expect(createRequestSchema.safeParse({ ...validRequest, title: 'TV' }).success).toBe(false);
  });

  it('requires a reason', () => {
    expect(createRequestSchema.safeParse({ ...validRequest, reason: '' }).success).toBe(false);
  });

  /**
   * Mirrors the purchase_requests_group_consistency CHECK constraint:
   * a group-visible request must name its group.
   */
  it('rejects group visibility without a group', () => {
    const result = createRequestSchema.safeParse({
      ...validRequest,
      visibility: 'group',
      groupId: null,
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((issue) => issue.path.includes('groupId'))).toBe(true);
    }
  });

  it('accepts group visibility with a group', () => {
    const result = createRequestSchema.safeParse({
      ...validRequest,
      visibility: 'group',
      groupId: '0b2f4e2a-0000-4000-8000-000000000000',
    });
    expect(result.success).toBe(true);
  });

  it('turns an empty budget into null rather than zero', () => {
    const result = createRequestSchema.safeParse({ ...validRequest, budget: '' });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.budget).toBeNull();
  });

  it('caps the number of images at four', () => {
    const result = createRequestSchema.safeParse({
      ...validRequest,
      imageUris: ['a', 'b', 'c', 'd', 'e'],
    });
    expect(result.success).toBe(false);
  });

  it('rejects an unsupported currency', () => {
    expect(createRequestSchema.safeParse({ ...validRequest, currency: 'XYZ' }).success).toBe(false);
  });
});

describe('editProfileSchema', () => {
  it('accepts a complete profile', () => {
    const result = editProfileSchema.safeParse({
      username: 'ada',
      displayName: 'Ada Lovelace',
      bio: 'I think before I buy.',
      countryCode: 'GB',
      defaultCurrency: 'GBP',
      visibility: 'public',
    });
    expect(result.success).toBe(true);
  });

  it('rejects a bio over 280 characters', () => {
    const result = editProfileSchema.safeParse({
      username: 'ada',
      displayName: '',
      bio: 'x'.repeat(281),
      countryCode: '',
      defaultCurrency: 'USD',
      visibility: 'public',
    });
    expect(result.success).toBe(false);
  });

  it('rejects a three-letter country code', () => {
    const result = editProfileSchema.safeParse({
      username: 'ada',
      displayName: '',
      bio: '',
      countryCode: 'GBR',
      defaultCurrency: 'USD',
      visibility: 'public',
    });
    expect(result.success).toBe(false);
  });
});

describe('createGroupSchema', () => {
  it('accepts a named group', () => {
    expect(
      createGroupSchema.safeParse({ name: 'Flatmates', description: '', isPrivate: true }).success,
    ).toBe(true);
  });

  it('rejects a one-character name', () => {
    expect(
      createGroupSchema.safeParse({ name: 'F', description: '', isPrivate: true }).success,
    ).toBe(false);
  });
});
