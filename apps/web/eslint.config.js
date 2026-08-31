import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist'] },
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      ...tseslint.configs.recommended,
      reactHooks.configs['recommended-latest'],
      reactRefresh.configs.vite,
      prettier,
    ],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
  },
  {
    // shadcn-generated components export cva variants alongside components;
    // the settings and auth providers export their hooks alongside the
    // provider, which is the standard React context shape.
    files: ['src/components/ui/**', 'src/settings.tsx', 'src/auth/AuthProvider.tsx'],
    rules: {
      'react-refresh/only-export-components': 'off',
    },
  },
);
