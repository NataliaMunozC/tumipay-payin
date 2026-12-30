import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { Loadable } from './loadable';

/** Says whether the data of a view are loading, empty, failed or outdated, and offers the retry. */
@Component({
  selector: 'app-load-status',
  imports: [DatePipe],
  template: `
    <!-- It exists from the start: screen readers only announce what changes in it. -->
    <div role="status" class="grid gap-2">
      @if (state().failed && state().data !== null) {
        <p class="rounded-card bg-status-warning-soft p-4 font-medium text-status-warning">
          <span aria-hidden="true">⚠</span>
          No pudimos actualizar. Los datos pueden estar desactualizados.
        </p>
      }
      <!-- These replace each other, so a second failure is announced too. -->
      @if (state().loading) {
        <p>Cargando…</p>
      } @else if (state().failed && state().data === null) {
        <p class="font-medium text-status-error">
          <span aria-hidden="true">⚠</span>
          No pudimos cargar los datos.
        </p>
      } @else if (state().data !== null) {
        @if (empty(); as message) {
          <p>{{ message }}</p>
        }
        @if (updatedAt(); as time) {
          <p class="text-sm text-muted">
            Actualizado:
            <time [attr.datetime]="time">{{ time | date: 'dd/MM/yyyy HH:mm:ss' }}</time>
          </p>
        }
      }
    </div>
    <!-- Stays during the retry, so that it does not lose the focus. -->
    @if (state().failed && state().data === null) {
      <button type="button" class="btn-primary mt-4" (click)="retry.emit()">Reintentar</button>
    }
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoadStatus {
  readonly state = input.required<Loadable<unknown>>();
  /** What to say when the data have nothing to show. */
  readonly empty = input<string | null>(null);
  /** The time of the server in the last response. */
  readonly updatedAt = input<string | null>(null);
  readonly retry = output();
}
