let asked:Promise<boolean>|undefined
// Whether the game runs from its owner's computer, which adds the caster and the GitHub login. The public site has neither.
export const localServer=()=>asked??=fetch('/api/github/device')
  .then(res=>!!res.headers.get('content-type')?.includes('application/json'),()=>false)
