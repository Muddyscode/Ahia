import hooks from 'eslint-plugin-react-hooks';
import ts from 'typescript-eslint';

/**
 * 0 is a real price, a real delivery charge and a real count, but `if (charge)` and `charge && …` treat it as "nothing given".
 * That lost a seller's free delivery once. This is the ready-made rule strict-boolean-expressions, kept to its one part about
 * numbers that may be missing.
 */
const strict = ts.plugin.rules['strict-boolean-expressions'];
const zeroIsANumber = {
  meta: { ...strict.meta, hasSuggestions: false, messages: { ...strict.meta.messages, zero: '0 is a real price, charge or count, and this treats it like a missing one. Compare with undefined or null, or with 0.' } },
  defaultOptions: strict.defaultOptions,
  create: (context) => strict.create(Object.create(context, {
    report: { value: (r) => { if (r.messageId === 'conditionErrorNullableNumber') context.report({ node: r.node, messageId: 'zero' }); } },
  })),
};

export default ts.config(
  { ignores: ['.next/**', 'public/**', 'next-env.d.ts'] },
  {
    files: ['**/*.{ts,tsx,mts}'],
    extends: [ts.configs.base],
    languageOptions: { parserOptions: { projectService: true } },
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    plugins: { 'react-hooks': hooks, ahia: { rules: { 'zero-is-a-number': zeroIsANumber } } },
    rules: {
      'ahia/zero-is-a-number': 'error',
      // The same for `charge || other`. Text may still use ||, since empty text does mean nothing given.
      '@typescript-eslint/prefer-nullish-coalescing': ['error', { ignorePrimitives: { string: true, boolean: true } }],
      // A new order status, or a new kind of change by message, has to be handled everywhere.
      '@typescript-eslint/switch-exhaustiveness-check': ['error', { considerDefaultExhaustiveForUnions: true }],
      // Work nobody waits for fails without a word, and then a buyer is left without an answer.
      '@typescript-eslint/no-floating-promises': ['error', { allowForKnownSafeCalls: [{ from: 'package', package: 'node:test', name: ['test', 'default'] }] }],
      '@typescript-eslint/no-misused-promises': ['error', { checksVoidReturn: { attributes: false } }],
      '@typescript-eslint/await-thenable': 'error',
      '@typescript-eslint/no-explicit-any': 'error',
      // Something left over is often half of an edit.
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
    },
  },
);
