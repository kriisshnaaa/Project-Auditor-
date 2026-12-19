import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import Home from './page';
test('web renders explicit scaffold status using shared app name', () => {
  const html = renderToStaticMarkup(createElement(Home));
  expect(html).toContain('AI App Security Auditor');
  expect(html).toContain('scanning is not enabled yet');
});
