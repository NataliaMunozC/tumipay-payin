import type { Meta, StoryObj } from '@storybook/angular';
import { AddressDisplay } from './address-display';

// Invented values: they belong to no real wallet or transaction.
const ADDRESS = '0x1111222233334444555566667777888899990000';
const HASH = '0xaaaabbbbccccddddeeeeffff0000111122223333444455556666777788889999';

const meta: Meta<AddressDisplay> = {
  title: 'Shared/AddressDisplay',
  component: AddressDisplay,
};

export default meta;

type Story = StoryObj<AddressDisplay>;

export const Full: Story = {
  args: { value: ADDRESS, label: 'Dirección de depósito' },
};

export const Truncated: Story = {
  args: { value: HASH, label: 'Hash de la transacción', truncate: true },
};

export const WithExplorerLink: Story = {
  args: {
    value: HASH,
    label: 'Hash de la transacción',
    explorerUrl: `https://etherscan.io/tx/${HASH}`,
  },
};

export const Navigable: Story = {
  args: { value: 'http://localhost:4200/pay/demo-link', label: 'Enlace de pago', navigable: true },
};
