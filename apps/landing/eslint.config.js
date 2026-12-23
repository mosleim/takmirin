import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  { ignores: ['dist', 'node_modules'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser } },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'no-restricted-globals': [
        'error',
        { name: 'fetch', message: 'fetch hanya boleh di src/api.ts.' },
        { name: 'XMLHttpRequest', message: 'fetch hanya boleh di src/api.ts.' },
      ],
    },
  },
  { files: ['src/api.ts'], rules: { 'no-restricted-globals': 'off' } },
  { files: ['*.config.{ts,js}'], languageOptions: { globals: { ...globals.node } } },
)
