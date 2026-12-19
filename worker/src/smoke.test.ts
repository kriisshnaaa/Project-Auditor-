import { expect, test } from 'vitest';
import { workerHealth } from './index';
test('worker consumes shared package', () => expect(workerHealth()).toEqual({ component: 'worker', contract: '0.1.0', status: 'scaffold' }));
