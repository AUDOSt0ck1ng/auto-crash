import {githubLoginPlugin} from './server/github.mjs'
import {carCardsPlugin} from './server/carCards.mjs'
import {defineConfig} from 'vite'
import {favoritesPlugin} from './server/favoritesDb.mjs'
import {commentaryPlugin} from './server/commentary.mjs'
import {roomsPlugin} from './server/rooms.mjs'
import {ownerPlugin} from './server/owner.mjs'

// The dev and preview servers keep favourites in data/auto-crash.db and live commentary in
// data/commentary/; static builds fall back to browser storage and play races without commentary.
export default defineConfig({
  plugins:[ownerPlugin(),githubLoginPlugin(),carCardsPlugin(),favoritesPlugin(),commentaryPlugin(),roomsPlugin()],
  // Windows editors may lock the original assets. Only the exported game assets need HMR.
  server:{watch:{ignored:['**/origin/**','**/.wrangler/**']}}
})
