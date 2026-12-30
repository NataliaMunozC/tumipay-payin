import type { Meta, StoryObj } from '@storybook/angular';
import { StatusBadge } from './status-badge';

const meta: Meta<StatusBadge> = {
  title: 'Shared/StatusBadge',
  component: StatusBadge,
};

export default meta;

type Story = StoryObj<StatusBadge>;

export const Created: Story = { args: { status: 'CREATED' } };
export const AwaitingPayment: Story = { args: { status: 'AWAITING_PAYMENT' } };
export const Detected: Story = { args: { status: 'DETECTED' } };
export const Confirmed: Story = { args: { status: 'CONFIRMED' } };
export const Settled: Story = { args: { status: 'SETTLED' } };
export const Expired: Story = { args: { status: 'EXPIRED' } };
export const OnHold: Story = { args: { status: 'ON_HOLD' } };
export const Failed: Story = { args: { status: 'FAILED' } };
