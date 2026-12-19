import { expect, test } from 'vitest';
import { parseGithubUrl } from './github';
test.each([
  ['https://github.com/example/demo', { owner: 'example', repo: 'demo' }],
  ['https://github.com/example/demo.git/', { owner: 'example', repo: 'demo' }],
  [' https://github.com/Example/demo.v2 ', { owner: 'Example', repo: 'demo.v2' }],
])('normalizes %s', (url, expected) => expect(parseGithubUrl(url)).toEqual(expected));
test.each([
  'http://github.com/example/demo', 'https://github.com.evil.invalid/example/demo',
  'https://github.com/example/demo/tree/main', 'https://github.com/example/demo?x=1',
  'https://github.com/example/demo#main', 'https://user@github.com/example/demo',
  'https://github.com:443/example/demo', 'https://github.com/example/../demo',
  'https://github.com/example/%2e%2e', 'https://github.com/example', 'not a URL',
  'https://github.com/example/repo\\extra', 'https://github.com//demo',
])('rejects %s', (url) => expect(parseGithubUrl(url)).toBeNull());
