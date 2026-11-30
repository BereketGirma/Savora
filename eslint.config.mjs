import { defineConfig } from 'eslint/config';
import expoConfig from 'eslint-config-expo/flat.js';

export default defineConfig([
  {
    ignores: [
      '**/node_modules/**',
      '**/.expo/**',
      '**/dist/**',
      '**/coverage/**',
      'apps/mobile/ios/**',
      'apps/mobile/android/**',
      '**/expo-env.d.ts',
    ],
  },
  // Expo's config covers TypeScript, React, and React Hooks rules for the whole monorepo.
  expoConfig,
  {
    files: ['**/*.{ts,tsx}'],
    settings: {
      'import/resolver': {
        typescript: { project: ['apps/mobile/tsconfig.json', 'packages/*/tsconfig.json'] },
      },
    },
    rules: {
      // Logs can leak financial data; use them only for local debugging and remove before commit.
      'no-console': 'error',
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      'import/no-cycle': 'error',
    },
  },
  {
    // Shared packages must stay platform-independent (see docs/decisions/0002).
    files: ['packages/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['react', 'react-native', 'react-native/*', 'expo', 'expo-*', '@expo/*'],
              message: 'Shared finance packages must not depend on React, React Native, or Expo.',
            },
          ],
        },
      ],
    },
  },
]);
