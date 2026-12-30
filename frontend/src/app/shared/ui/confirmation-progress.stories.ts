import type { Meta, StoryObj } from '@storybook/angular';
import { ConfirmationProgress } from './confirmation-progress';

const meta: Meta<ConfirmationProgress> = {
  title: 'Shared/ConfirmationProgress',
  component: ConfirmationProgress,
};

export default meta;

type Story = StoryObj<ConfirmationProgress>;

export const None: Story = { args: { current: 0, required: 12 } };
export const Partial: Story = { args: { current: 5, required: 12 } };
export const Complete: Story = { args: { current: 12, required: 12 } };
export const SinglePending: Story = { args: { current: 0, required: 1 } };
export const SingleReceived: Story = { args: { current: 1, required: 1 } };
export const Compact: Story = {
  args: { current: 5, required: 12, compact: true },
};
