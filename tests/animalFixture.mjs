import {readFileSync} from 'node:fs'
import {packAnimal} from '../src/garage/animalModel.ts'

// Animal cards made from the built-in animals.
export const petBytes=(id='shiba')=>new Uint8Array(readFileSync(new URL('../public/pets/'+id+'.glb',import.meta.url)))
export const animal=(fields={},id='shiba')=>packAnimal(petBytes(id),{id:'corgi',revision:1,name:'柯基',author:'',description:'',...fields})
// The same model with its JSON changed.
export function editGlb(bytes,change){
  const file=Buffer.from(bytes),length=file.readUInt32LE(12),json=JSON.parse(file.subarray(20,20+length))
  change(json)
  let text=Buffer.from(JSON.stringify(json))
  text=Buffer.concat([text,Buffer.alloc((4-text.length%4)%4,' ')])
  const out=Buffer.concat([file.subarray(0,20),text,file.subarray(20+length)])
  out.writeUInt32LE(out.length,8)
  out.writeUInt32LE(text.length,12)
  return new Uint8Array(out)
}
