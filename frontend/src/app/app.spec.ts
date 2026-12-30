import { ChangeDetectionStrategy, Component } from '@angular/core';
import { render, screen, within } from '@testing-library/angular';
import { expectNoAxeViolations } from '../testing/axe';
import { App } from './app';

@Component({
  template: '<h1>Test page</h1>',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestPage {}

describe('App', () => {
  it('renders the routed page inside a main landmark without axe violations', async () => {
    const { container } = await render(App, {
      routes: [{ path: '', component: TestPage }],
      initialRoute: '',
    });

    const main = screen.getByRole('main');
    expect(await within(main).findByRole('heading', { name: 'Test page' })).toBeTruthy();
    await expectNoAxeViolations(container);
  });
});
