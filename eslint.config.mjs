import tseslint from 'typescript-eslint';
export default [
  { ignores: ['**/.next/**', '**/node_modules/**', '**/next-env.d.ts', '**/coverage/**'] },
  ...tseslint.configs.recommended,
  { files: ['**/*.ts', '**/*.tsx'], rules: { '@typescript-eslint/no-explicit-any': 'error' } }
];
