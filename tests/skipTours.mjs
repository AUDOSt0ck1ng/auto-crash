// For browser tests that are not about the guided tour: opens the game as somebody who has seen it all.
export function skipTours(page){
  return page.addInitScript(()=>{
    // Blank pages have no storage.
    if(globalThis.location.host)localStorage.setItem('autoCrash.tours','["garage","hangar","race"]')
  })
}
