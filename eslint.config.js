import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  // src-tauri/target 是 cargo 產物,裡面 tauri-codegen-assets 的 .js 不是原始碼,
  // 解析就會炸。它只被 src-tauri/.gitignore 忽略,而 flat config 不讀 .gitignore,
  // 所以本機跑過 tauri build 的人 lint 會紅(CI 是乾淨 checkout 才踩不到)。
  globalIgnores(['dist', 'src-tauri/target']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
    },
  },
])
