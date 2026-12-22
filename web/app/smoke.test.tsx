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

test('website target leads to authorization rather than a pretend scan', () => {
  const html=renderToStaticMarkup(createElement(Home));
  expect(html).toContain('href="/dashboard#website-scope"');
  expect(html).toContain('Manage website access');
  expect(html).toContain('href="/sample-report"');
  expect(html).toContain('ILLUSTRATION');
  expect(html).not.toContain('Active website scanning is not enabled');
});
