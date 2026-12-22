import {loadFavorites,saveFavorite,removeFavorite,setFavoriteMemo,favoriteText,type FavoriteEntry} from './history'

// Where favourites live. Every call reports failure instead of throwing.
export type FavoriteStore={
  kind:'sqlite'|'browser',
  list():Promise<FavoriteEntry[]|null>,
  text(id:string):Promise<string|null>,
  save(entry:FavoriteEntry,text:string):Promise<boolean>,
  remove(id:string):Promise<boolean>,
  memo(id:string,memo:string):Promise<boolean>
}

const browser:FavoriteStore={
  kind:'browser',
  list:async()=>loadFavorites(),
  text:async id=>favoriteText(id),
  save:async(entry,text)=>saveFavorite(entry,text),
  remove:async id=>removeFavorite(id),
  memo:async(id,memo)=>setFavoriteMemo(id,memo)
}

const api='/api/favorites'
const json=(method:string,body:unknown)=>({method,headers:{'content-type':'application/json'},body:JSON.stringify(body)})
const ok=(request:Promise<Response>)=>request.then(r=>r.ok,()=>false)
const sqlite:FavoriteStore={
  kind:'sqlite',
  list:()=>fetch(api).then(r=>r.ok?r.json():null).catch(()=>null),
  text:id=>fetch(`${api}/${id}`).then(r=>r.ok?r.text():null).catch(()=>null),
  save:(entry,text)=>ok(fetch(`${api}/${entry.id}`,json('PUT',{entry,text}))),
  remove:id=>ok(fetch(`${api}/${id}`,{method:'DELETE'})),
  memo:(id,memo)=>ok(fetch(`${api}/${id}`,json('PATCH',{memo})))
}

// The dev and preview servers answer with JSON and keep favourites in SQLite. A static build
// has no such server (it answers with the page, or not at all), so favourites stay in the browser.
let chosen:Promise<FavoriteStore>|undefined
export const favorites=()=>chosen??=fetch(api)
  .then(r=>r.ok && r.headers.get('content-type')?.startsWith('application/json')?sqlite:browser,()=>browser)
