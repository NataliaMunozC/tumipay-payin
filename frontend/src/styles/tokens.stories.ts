import type { Meta, StoryObj } from '@storybook/angular';

const meta: Meta = {
  title: 'Foundations/Tokens',
};

export default meta;

// Tailwind only generates the classes it finds written in full, so none is built from a variable.
export const Tokens: StoryObj = {
  render: () => ({
    template: `
      <div class="space-y-8 p-6">
        <section>
          <h2 class="text-2xl font-semibold text-brand-900">Colores</h2>
          <ul class="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
            <li><div class="h-16 rounded-card border border-brand-200 bg-brand-950"></div>brand-950</li>
            <li><div class="h-16 rounded-card border border-brand-200 bg-brand-900"></div>brand-900</li>
            <li><div class="h-16 rounded-card border border-brand-200 bg-brand-800"></div>brand-800</li>
            <li><div class="h-16 rounded-card border border-brand-200 bg-brand-600"></div>brand-600</li>
            <li><div class="h-16 rounded-card border border-brand-200 bg-brand-400"></div>brand-400</li>
            <li><div class="h-16 rounded-card border border-brand-200 bg-brand-200"></div>brand-200</li>
            <li><div class="h-16 rounded-card border border-brand-200 bg-brand-100"></div>brand-100</li>
            <li><div class="h-16 rounded-card border border-brand-200 bg-brand-50"></div>brand-50</li>
          </ul>
          <p class="mt-4 text-muted">text-muted: texto secundario</p>
        </section>

        <section>
          <h2 class="text-2xl font-semibold text-brand-900">Colores de estado</h2>
          <ul class="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3">
            <li class="rounded-card bg-status-neutral-soft p-4 text-status-neutral">status-neutral</li>
            <li class="rounded-card bg-status-waiting-soft p-4 text-status-waiting">status-waiting</li>
            <li class="rounded-card bg-status-progress-soft p-4 text-status-progress">status-progress</li>
            <li class="rounded-card bg-status-success-soft p-4 text-status-success">status-success</li>
            <li class="rounded-card bg-status-warning-soft p-4 text-status-warning">status-warning</li>
            <li class="rounded-card bg-status-error-soft p-4 text-status-error">status-error</li>
          </ul>
        </section>

        <section>
          <h2 class="text-2xl font-semibold text-brand-900">Tipografía</h2>
          <p class="mt-4 font-normal">Poppins 400: interfaz</p>
          <p class="font-medium">Poppins 500: etiquetas y botones</p>
          <p class="font-semibold">Poppins 600: títulos</p>
          <p class="font-mono">Monoespaciada: direcciones, hashes y memos</p>
        </section>

        <section>
          <h2 class="text-2xl font-semibold text-brand-900">Espaciado</h2>
          <p class="mt-4 text-muted">Escala de Tailwind: cada unidad equivale a 4 px (0.25rem).</p>
          <ul class="mt-4 space-y-2">
            <li class="flex items-center gap-4"><div class="h-4 w-1 bg-brand-600"></div>1: 4 px</li>
            <li class="flex items-center gap-4"><div class="h-4 w-2 bg-brand-600"></div>2: 8 px</li>
            <li class="flex items-center gap-4"><div class="h-4 w-3 bg-brand-600"></div>3: 12 px</li>
            <li class="flex items-center gap-4"><div class="h-4 w-4 bg-brand-600"></div>4: 16 px</li>
            <li class="flex items-center gap-4"><div class="h-4 w-6 bg-brand-600"></div>6: 24 px</li>
            <li class="flex items-center gap-4"><div class="h-4 w-8 bg-brand-600"></div>8: 32 px</li>
          </ul>
        </section>

        <section>
          <h2 class="text-2xl font-semibold text-brand-900">Formas</h2>
          <div class="mt-4 flex flex-wrap items-center gap-4">
            <button type="button" class="btn-primary">rounded-button</button>
            <div class="rounded-card border border-brand-200 bg-white p-6">rounded-card</div>
          </div>
        </section>
      </div>
    `,
  }),
};
