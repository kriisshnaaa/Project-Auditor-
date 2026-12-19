import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import Home from './page';
test('web renders repository scan form using shared app name', () => {
  const html = renderToStaticMarkup(createElement(Home));
  expect(html).toContain('AI App Security Auditor');
  expect(html).toContain('Start scan');
});

test('form cannot submit before hydration', () => {
  expect(renderToStaticMarkup(createElement(Home))).toMatch(/<button[^>]*disabled/);
});
