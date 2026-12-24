import js from '@eslint/js'
import {defineConfig,globalIgnores} from 'eslint/config'
import globals from 'globals'
import ts from 'typescript-eslint'

export default defineConfig([
  globalIgnores(['balance_check/**','dist/**','.wrangler/**','data/**','origin/**','graft/**','.cache/**','.superpowers/**','.venv/**','rulesets/v*/**']),
  {
    files:['src/**/*.ts','rulesets/index.ts'],
    extends:[js.configs.recommended,ts.configs.recommended],
    languageOptions:{globals:globals.browser}
  },
  {
    files:['worker/**/*.ts'],
    extends:[js.configs.recommended,ts.configs.recommended]
  },
  {
    files:['**/*.mjs'],
    extends:[js.configs.recommended],
    languageOptions:{globals:globals.node}
  },
  {
    files:['forest-review/*.mjs'],
    languageOptions:{globals:globals.browser}
  },
  {
    files:['**/*.{ts,mjs}'],
    rules:{
      'no-empty':['error',{allowEmptyCatch:true}],
      'no-irregular-whitespace':['error',{skipTemplates:true}]
    }
  },
  {
    files:['tools/balance.mjs'],
    rules:{'no-unused-vars':['error',{ignoreRestSiblings:true}]}
  }
])
