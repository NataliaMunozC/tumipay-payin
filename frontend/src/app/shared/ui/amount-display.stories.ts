import type { Meta, StoryObj } from '@storybook/angular';
import { AmountDisplay } from './amount-display';

const meta: Meta<AmountDisplay> = {
  title: 'Shared/AmountDisplay',
  component: AmountDisplay,
};

export default meta;

type Story = StoryObj<AmountDisplay>;

export const Default: Story = {
  args: { amount: 1250500000n, decimals: 6, asset: 'USDC' },
};

export const Colombia: Story = {
  args: { amount: 1250500000n, decimals: 6, asset: 'USDC', locale: 'es-CO' },
};

export const EighteenDecimals: Story = {
  args: { amount: 1234567123456789012345678n, decimals: 18, asset: 'USDT' },
};

export const Copyable: Story = {
  args: { amount: 1250500000n, decimals: 6, asset: 'USDC', copyable: true },
};
