import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { LearnScreen } from './LearnScreen';

// Learn is the home tab: it replaced the F0 placeholder home.
it('renders the Learn placeholder with its heading', () => {
  const html = renderToStaticMarkup(createElement(LearnScreen));
  expect(html).toContain('<h1');
  expect(html).toContain('Learn');
});
