import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import Home from './page';
import {ScanForm} from '../components/ScanForm';
test('web renders repository scan form using shared app name', () => {
  const html = renderToStaticMarkup(createElement(Home));
  expect(html).toContain('AI App Security Auditor');
  expect(html).toContain('href="/dashboard"');
  expect(html).not.toContain('id="repo-url"');
});

test('form cannot submit before hydration', () => {
  expect(renderToStaticMarkup(createElement(ScanForm))).toMatch(/<button[^>]*disabled/);
});

test('website target leads to authorization rather than a pretend scan', () => {
  const html=renderToStaticMarkup(createElement(Home));
  expect(html).toContain('href="/dashboard#website-scope"');
  expect(html).toContain('Review website');
  expect(html).toContain('href="/sample-report"');
  expect(html).toContain('ILLUSTRATION');
  expect(html).not.toContain('Active website scanning is not enabled');
});
