import {riders} from '../../src/garage/riders.ts'

// Where an animal's files are: the built-in ones ship with the game, everybody else's become cards in example/, outside Git.
export function petFolder(id){
  if(typeof id!=='string'||!/^[a-z0-9-]{1,64}$/.test(id))throw Error('動物 ID 限用小寫英數與連字號')
  return new URL(Object.hasOwn(riders,id)?'../../public/pets/':`../../example/animals/${id}/`,import.meta.url)
}
