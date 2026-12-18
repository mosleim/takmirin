import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import tseslint from 'typescript-eslint'

const forbiddenLibs = ['zustand', 'redux', '@reduxjs/toolkit', 'react-redux', 'jotai', 'recoil', 'mobx', 'mobx-react', 'axios']

export default tseslint.config(
  { ignores: ['dist', 'src/lib/api-generated/**', 'node_modules'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser } },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'no-restricted-imports': [
        'error',
        {
          paths: forbiddenLibs.map((name) => ({ name, message: 'Library state/HTTP ini dilarang (00-OVERVIEW §6).' })),
          patterns: [
            {
              group: ['@/lib/api-generated', '@/lib/api-generated/*', '**/lib/api-generated', '**/lib/api-generated/*'],
              message: 'Impor hook Orval hanya dari src/hooks/** atau src/lib/**.',
            },
          ],
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: "CallExpression[callee.name='createContext'], CallExpression[callee.property.name='createContext']",
          message: 'createContext dilarang untuk state bisnis (00-OVERVIEW §6).',
        },
      ],
    },
  },
  {
    files: ['src/hooks/**', 'src/lib/**'],
    rules: { 'no-restricted-imports': ['error', { paths: forbiddenLibs.map((name) => ({ name })) }] },
  },
  { files: ['*.config.{ts,js}'], languageOptions: { globals: { ...globals.node } } },
)
