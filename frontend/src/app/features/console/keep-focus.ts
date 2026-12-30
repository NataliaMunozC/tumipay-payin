import { afterNextRender, effect, ElementRef, inject, Injector, Signal } from '@angular/core';

/**
 * When a change of `state` removes the control that has the focus, such as "Reintentar" or the link
 * to a page, gives the focus to the heading of the screen. Otherwise the keyboard would start again
 * from the top of the document. Call it in the constructor of the page.
 */
export function keepFocus(state: Signal<unknown>): void {
  const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  const injector = inject(Injector);

  // The effect of a component runs before its template is updated.
  effect(() => {
    state();
    const focused = host.ownerDocument.activeElement;
    if (!focused || !host.contains(focused)) {
      return;
    }
    afterNextRender(
      () => {
        if (!focused.isConnected) {
          const heading = host.querySelector<HTMLElement>('h1');
          heading?.setAttribute('tabindex', '-1');
          heading?.focus();
        }
      },
      { injector },
    );
  });
}
