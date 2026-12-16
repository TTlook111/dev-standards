import hooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

/**
 * 检查 TypeScript、React Hook 和共享层的依赖方向。
 */
export default [
  // 生成目录无需参与手写代码检查。
  { ignores: ['dist/**', 'coverage/**'] },
  ...tseslint.configs.recommended,
  // Hook 的调用顺序和依赖列表均作为错误处理。
  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': hooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
      // 仅豁免签名中明确标记为忽略的参数。
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
  // 共享层不通过相对路径或常用源码别名反向导入业务模块，包括类型和转出。
  {
    files: ['src/shared/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '^(?:(?:\\.{1,2}/)+|@/|/?src/)modules(?:/|$)',
              message: '共用契约放在共享层，业务行为由调用方传入。',
            },
          ],
        },
      ],
    },
  },
];
