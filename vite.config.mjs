import {defineConfig} from 'vite'
import {favoritesPlugin} from './favoritesDb.mjs'
import {commentaryPlugin} from './commentary.mjs'

// The dev and preview servers keep favourites in data/auto-crash.db and live commentary in
// data/commentary/; static builds fall back to browser storage and play races without commentary.
export default defineConfig({plugins:[favoritesPlugin(),commentaryPlugin()]})
