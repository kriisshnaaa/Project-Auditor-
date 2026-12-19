import { expect, test } from 'vitest';
import { CONTRACT_VERSION } from './index';
test('shared contract is importable', () => expect(CONTRACT_VERSION).toBe('0.1.0'));
