import type { Meta, StoryObj } from '@storybook/angular';
import { PaymentQr } from './payment-qr';

const meta: Meta<PaymentQr> = {
  title: 'Shared/PaymentQr',
  component: PaymentQr,
};

export default meta;

/** A test network and an invented contract: scanning it cannot move funds. */
export const Default: StoryObj<PaymentQr> = {
  args: {
    uri: 'ethereum:0x00000000000000000000000000000000de300002@80002/transfer?address=0x1111222233334444555566667777888899990000&uint256=125500000',
  },
};
