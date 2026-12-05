import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { Home } from './Home';

it('renders the placeholder home with the app name', () => {
  const html = renderToStaticMarkup(createElement(Home));
  expect(html).toContain('<h1');
  expect(html).toContain('Open Strings');
});
