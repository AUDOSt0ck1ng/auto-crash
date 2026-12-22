import {defineConfig} from 'vite'
import {favoritesPlugin} from './server/favoritesDb.mjs'
import {commentaryPlugin} from './server/commentary.mjs'

// The dev and preview servers keep favourites in data/auto-crash.db and live commentary in
// data/commentary/; static builds fall back to browser storage and play races without commentary.
export default defineConfig({
  plugins:[favoritesPlugin(),commentaryPlugin()],
  // Windows editors may lock the original assets. Only the exported game assets need HMR.
  server:{watch:{ignored:['**/origin/**']}}
})
