// Which car cards are favourites. Kept beside the cards, not in them, so sharing a card does not tell.
const key='auto-crash.favoriteCars'
export function readFavorites():Set<string>{
  try{
    const list:unknown=JSON.parse(localStorage.getItem(key)??'[]')
    return new Set(Array.isArray(list)?list.filter(id=>typeof id==='string'):[])
  }catch{return new Set()}
}
// Returns whether it is one now. Throws when the browser cannot store it.
export function toggleFavorite(id:string,on=!readFavorites().has(id)){
  const list=readFavorites()
  if(on)list.add(id)
  else list.delete(id)
  localStorage.setItem(key,JSON.stringify([...list]))
  return on
}
