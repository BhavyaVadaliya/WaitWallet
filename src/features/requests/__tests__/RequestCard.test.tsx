import React from 'react';

import { renderWithProviders } from '@/test-utils/render';
import type { RequestWithRelations } from '@/types/models';
import { RequestCard } from '../RequestCard';

function makeRequest(overrides: Partial<RequestWithRelations> = {}): RequestWithRelations {
  return {
    id: 'req-1',
    author_id: 'author-1',
    title: 'Noise-cancelling headphones',
    description: null,
    price: 279,
    currency: 'GBP',
    budget: null,
    category_id: 'cat-1',
    reason: 'My old pair broke and I commute ninety minutes a day.',
    current_alternative: null,
    urgency: 'medium',
    visibility: 'public',
    group_id: null,
    blind_voting: false,
    status: 'open',
    moderation: 'visible',
    decision: null,
    decided_at: null,
    decision_note: null,
    closes_at: new Date(Date.now() + 86_400_000).toISOString(),
    buy_votes: 6,
    wait_votes: 4,
    comments_count: 3,
    saves_count: 0,
    views_count: 0,
    created_at: new Date(Date.now() - 3_600_000).toISOString(),
    updated_at: new Date().toISOString(),
    author: {
      id: 'author-1',
      username: 'thriftyowl',
      display_name: 'Robin Vale',
      avatar_url: null,
    },
    category: { id: 'cat-1', slug: 'technology', name: 'Technology', emoji: '📱', color: null },
    images: [],
    myVote: null,
    isSaved: false,
    ...overrides,
  };
}

describe('RequestCard', () => {
  it('shows the product, price, author and reason', async () => {
    const { getByText } = await renderWithProviders(
      <RequestCard request={makeRequest()} viewerId="viewer-1" />,
    );

    expect(getByText('Noise-cancelling headphones')).toBeTruthy();
    expect(getByText('Robin Vale')).toBeTruthy();
    expect(getByText(/My old pair broke/)).toBeTruthy();
    expect(getByText(/£2\d\d/)).toBeTruthy();
  });

  /**
   * Regression guard.
   *
   * The whole card used to be one Pressable with the author link and
   * the bookmark nested inside it. That is invalid on web (a button
   * cannot contain a button), it hands screen readers a button inside
   * a button, and on native the inner and outer press targets compete.
   *
   * The three tappable regions must be siblings.
   */
  it('does not nest one tappable region inside another', async () => {
    const { getByLabelText } = await renderWithProviders(
      <RequestCard request={makeRequest()} viewerId="viewer-1" onToggleSave={jest.fn()} />,
    );

    const body = getByLabelText(/Open to vote/);
    const authorLink = getByLabelText(/View Robin Vale's profile/);
    const bookmark = getByLabelText('Save to wishlist');

    // None of the three may sit inside either of the others. Walk the
    // parent chain rather than searching downward: RNTL v14 elements
    // expose `parent`, not `findAll`.
    type Node = { parent: Node | null };
    const isInside = (node: Node, maybeAncestor: Node) => {
      let current = node.parent;
      while (current) {
        if (current === maybeAncestor) return true;
        current = current.parent;
      }
      return false;
    };

    expect(isInside(authorLink as unknown as Node, body as unknown as Node)).toBe(false);
    expect(isInside(bookmark as unknown as Node, body as unknown as Node)).toBe(false);
    expect(isInside(bookmark as unknown as Node, authorLink as unknown as Node)).toBe(false);
  });

  it('exposes the body as one labelled button for screen readers', async () => {
    const { getByLabelText } = await renderWithProviders(
      <RequestCard request={makeRequest()} viewerId="viewer-1" />,
    );

    const body = getByLabelText(/Noise-cancelling headphones.*Open to vote/);
    expect(body.props.accessibilityRole).toBe('button');
  });

  it('withholds the split on a blind vote the viewer has not voted on', async () => {
    const { queryByText, getByText } = await renderWithProviders(
      <RequestCard
        request={makeRequest({ blind_voting: true, myVote: null })}
        viewerId="viewer-1"
      />,
    );

    expect(queryByText(/60%/)).toBeNull();
    expect(getByText(/Vote to reveal the split/)).toBeTruthy();
  });

  it('shows the split to the author of a blind vote', async () => {
    const { queryByText } = await renderWithProviders(
      <RequestCard request={makeRequest({ blind_voting: true })} viewerId="author-1" />,
    );

    // The author is never blinded to their own results.
    expect(queryByText(/Vote to reveal the split/)).toBeNull();
  });

  it('marks a decided request', async () => {
    const { getByText } = await renderWithProviders(
      <RequestCard request={makeRequest({ decision: 'not_purchased' })} viewerId="viewer-1" />,
    );

    expect(getByText('Skipped it')).toBeTruthy();
  });

  it('omits the author row when asked', async () => {
    const { queryByText } = await renderWithProviders(
      <RequestCard request={makeRequest()} viewerId="viewer-1" hideAuthor />,
    );

    expect(queryByText('Robin Vale')).toBeNull();
  });

  it('renders in dark mode', async () => {
    await expect(
      renderWithProviders(<RequestCard request={makeRequest()} viewerId="v" />, {
        scheme: 'dark',
      }),
    ).resolves.toBeDefined();
  });
});
