import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, it } from 'vitest';
import { LearnScreen } from './LearnScreen';

// Learn is the home tab: it replaced the F0 placeholder home. Since F9.2 it opens lessons, so it
// renders inside a router like every other route.
it('renders the Learn placeholder with its heading', () => {
  const html = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(LearnScreen)));
  expect(html).toContain('<h1');
  expect(html).toContain('Learn');
});
