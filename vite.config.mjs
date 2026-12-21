import {defineConfig} from 'vite'
import {favoritesPlugin} from './favoritesDb.mjs'

// The dev and preview servers keep favourites in data/auto-crash.db; static builds fall back to browser storage.
export default defineConfig({plugins:[favoritesPlugin()]})
