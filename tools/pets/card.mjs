// Packs <id>.glb into the animal card <id>.json beside it, checked the way the game checks an import.
// Run with: node tools/pets/card.mjs corgi --name 柯基 [--author A] [--description D] [--revision 1] [--sway] [--folder F]
import {readFileSync,writeFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {parseArgs} from 'node:util'
import {packAnimal} from '../../src/garage/animalModel.ts'
import {petFolder} from './folder.mjs'

const text={type:'string'}
const {values,positionals:[id]}=parseArgs({allowPositionals:true,options:{name:text,author:text,description:text,revision:text,sway:{type:'boolean'},folder:text}})
try{
  if(!id||!values.name)throw Error('用法：node tools/pets/card.mjs <id> --name <名稱>')
  const folder=values.folder?pathToFileURL(values.folder+'/'):petFolder(id)
  const card=await packAnimal(new Uint8Array(readFileSync(new URL(id+'.glb',folder))),{id,revision:Number(values.revision??1),
    name:values.name,author:values.author??'',description:values.description??'',...(values.sway&&{sway:true})})
  const json=JSON.stringify(card)
  writeFileSync(new URL(id+'.json',folder),json)
  console.log(`${id}.json ${(Buffer.byteLength(json)/1024).toFixed(0)} KB（上限 80 KB）`)
}catch(error){
  console.error(error.message)
  process.exitCode=1
}
