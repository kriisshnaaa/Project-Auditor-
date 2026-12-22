import { expect, test } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import SampleReport from './page';
test('sample report is explicitly illustrative, shows real report components and links to the audit form',()=>{
 const html=renderToStaticMarkup(createElement(SampleReport));
 expect(html).toContain('Illustrative findings only');
 expect(html).toContain('No repository was scanned');
 expect(html).toContain('3 total findings');
 expect(html).toContain('Potential credential committed to source');
 expect(html).toContain('href="/#scan"');
});
