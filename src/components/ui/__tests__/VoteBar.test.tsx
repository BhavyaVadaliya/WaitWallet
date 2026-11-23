import React from 'react';

import { renderWithProviders } from '@/test-utils/render';
import { VoteBar } from '../VoteBar';

/**
 * These tests use the queries returned by render rather than the
 * `screen` global: with the Reanimated Jest resolver in play the
 * library can end up with more than one module instance, and the
 * global is not reliably the one our render populated.
 */
describe('VoteBar', () => {
  it('shows the split once there are votes', async () => {
    const { getByText } = await renderWithProviders(<VoteBar buy={7} wait={3} />);

    expect(getByText(/Buy 70%/)).toBeTruthy();
    expect(getByText(/Wait 30%/)).toBeTruthy();
    expect(getByText('10 votes')).toBeTruthy();
  });

  it('says so when nobody has voted, rather than showing 0%', async () => {
    const { getByText, queryByText } = await renderWithProviders(<VoteBar buy={0} wait={0} />);

    expect(getByText('No votes yet')).toBeTruthy();
    expect(queryByText(/0%/)).toBeNull();
  });

  /**
   * The whole point of blind voting: a viewer who has not voted must
   * not be able to read the tally off the screen.
   */
  it('withholds the percentages while blind voting is active', async () => {
    const { getByText, queryByText } = await renderWithProviders(
      <VoteBar buy={9} wait={1} hidden />,
    );

    expect(queryByText(/90%/)).toBeNull();
    expect(queryByText(/10%/)).toBeNull();
    expect(getByText(/Vote to see the results/)).toBeTruthy();
  });

  it('uses the singular for a single vote', async () => {
    const { getByText } = await renderWithProviders(<VoteBar buy={1} wait={0} />);
    expect(getByText('1 vote')).toBeTruthy();
  });

  it('describes itself to a screen reader', async () => {
    const { getByRole } = await renderWithProviders(<VoteBar buy={6} wait={4} />);

    const bar = getByRole('progressbar');
    expect(bar.props.accessibilityLabel).toBe('60 percent buy, 40 percent wait, 10 total votes');
  });

  it('does not leak the tally through the accessibility label when hidden', async () => {
    const { getByRole } = await renderWithProviders(<VoteBar buy={9} wait={1} hidden />);

    const bar = getByRole('progressbar');
    expect(bar.props.accessibilityLabel).not.toMatch(/90/);
    expect(bar.props.accessibilityLabel).not.toMatch(/percent/);
  });

  it('renders in dark mode without throwing', async () => {
    await expect(
      renderWithProviders(<VoteBar buy={5} wait={5} />, { scheme: 'dark' }),
    ).resolves.toBeDefined();
  });
});
