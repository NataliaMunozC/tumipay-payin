import type { Meta, StoryObj } from '@storybook/angular';
import { ExpirationCountdown } from './expiration-countdown';

const meta: Meta<ExpirationCountdown> = {
  title: 'Shared/ExpirationCountdown',
  component: ExpirationCountdown,
};

export default meta;

type Story = StoryObj<ExpirationCountdown>;

const clock = { serverTime: Date.parse('2026-12-29T12:00:00Z'), receivedAt: performance.now() };

export const Minutes: Story = { args: { expiresAt: '2026-12-29T12:30:00Z', clock } };
export const Hours: Story = { args: { expiresAt: '2026-12-30T11:59:00Z', clock } };
/** Until the backend says whether the order expired. */
export const Zero: Story = { args: { expiresAt: '2026-12-29T12:00:00Z', clock } };
