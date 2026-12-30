import { HoldReason } from '../../data-access/api/models/hold-reason';
import { PayinStatus } from '../../data-access/api/models/payin-status';

/** Drawn with strokes on a 24 x 24 grid. */
export const STATUS_ICONS = {
  spinner: 'M21 12a9 9 0 1 1-6.2-8.6',
  clock: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18M12 7v5l3 2',
  search: 'M11 4a7 7 0 1 0 0 14a7 7 0 0 0 0-14M16 16l5 5',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  'double-check': 'M2 12.5l4.5 4.5L15 8M11 16l1 1L21.5 7.5',
  'clock-off': 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18M12 7v5l3 2M4 4l16 16',
  pause: 'M9 5v14M15 5v14',
  alert: 'M12 4L2.5 20h19zM12 10v4M12 17v.01',
} as const;

export interface StatusPresentation {
  readonly label: string;
  readonly icon: keyof typeof STATUS_ICONS;
  /** Written in full, because Tailwind only generates the classes that it finds in the code. */
  readonly colors: string;
  /** What the payer reads. */
  readonly message: string;
}

const NEUTRAL = 'bg-status-neutral-soft text-status-neutral';
const WAITING = 'bg-status-waiting-soft text-status-waiting';
const PROGRESS = 'bg-status-progress-soft text-status-progress';
const SUCCESS = 'bg-status-success-soft text-status-success';
const WARNING = 'bg-status-warning-soft text-status-warning';
const ERROR = 'bg-status-error-soft text-status-error';

/**
 * Protected: changing it requires approval. Source: docs/diagramas.md. `Record` makes the compiler
 * fail when a state has no representation.
 */
export const STATUS_PRESENTATION: Readonly<Record<PayinStatus, StatusPresentation>> = {
  CREATED: {
    label: 'Preparando',
    icon: 'spinner',
    colors: NEUTRAL,
    message: 'Estamos preparando tu dirección de pago.',
  },
  AWAITING_PAYMENT: {
    label: 'Esperando pago',
    icon: 'clock',
    colors: WAITING,
    message: 'Envía el monto exacto por la red indicada.',
  },
  DETECTED: {
    label: 'Pago detectado',
    icon: 'search',
    colors: PROGRESS,
    message: 'Vimos tu transferencia. Aún no está confirmada.',
  },
  CONFIRMED: {
    label: 'Confirmado, por acreditar',
    icon: 'check',
    colors: PROGRESS,
    message: 'La red confirmó tu pago. Falta acreditarlo al comercio.',
  },
  SETTLED: {
    label: 'Pago completado',
    icon: 'double-check',
    colors: SUCCESS,
    message: 'El pago fue acreditado al comercio.',
  },
  EXPIRED: {
    label: 'Vencida',
    icon: 'clock-off',
    colors: NEUTRAL,
    message:
      'La orden venció. No envíes fondos. Si ya enviaste, contacta a soporte con esta referencia.',
  },
  ON_HOLD: {
    label: 'En revisión',
    icon: 'pause',
    colors: WARNING,
    // The payer reads the one of `HOLD_MESSAGES`, which has the reason.
    message: 'Tu pago está en revisión.',
  },
  FAILED: {
    label: 'Error',
    icon: 'alert',
    colors: ERROR,
    message: 'No pudimos procesar la orden. Contacta a soporte.',
  },
};

/** What the payer reads while `ON_HOLD`. Protected, as the table above. */
export const HOLD_MESSAGES: Readonly<Record<HoldReason, string>> = {
  UNDERPAID:
    'Tu pago está en revisión: recibimos menos del monto indicado. Contacta a soporte con esta referencia.',
  OVERPAID:
    'Tu pago está en revisión: recibimos más del monto indicado. Contacta a soporte con esta referencia.',
  LATE:
    'Tu pago está en revisión: llegó después del vencimiento. Contacta a soporte con esta referencia.',
  REVERTED:
    'Tu pago está en revisión: la red revirtió la transferencia. No vuelvas a pagar todavía: contacta a soporte con esta referencia.',
};

/** What the merchant reads while `ON_HOLD`. Protected, as the table above. */
export const HOLD_REASON_LABELS: Readonly<Record<HoldReason, string>> = {
  UNDERPAID: 'Pago insuficiente',
  OVERPAID: 'Pago en exceso',
  LATE: 'Pago tardío',
  REVERTED: 'Pago revertido',
};

/** What the payer reads while `AWAITING_PAYMENT` after a reorg. Protected, as the table above. */
export const REORG_MESSAGE =
  'La red revirtió la transferencia que habíamos detectado. No vuelvas a pagar todavía: revisa tu wallet o contacta a soporte.';
