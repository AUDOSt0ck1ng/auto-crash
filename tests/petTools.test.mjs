import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {parseAnimalCard} from '../src/garage/animalCard.ts'
import {openAnimal} from '../src/garage/animalModel.ts'
import {petFolder} from '../tools/pets/folder.mjs'
import {petBytes} from './animalFixture.mjs'

const root=new URL('../',import.meta.url).href
test('built-in animals live in the game, the others in the examples',()=>{
  assert.equal(petFolder('shiba').href,root+'public/pets/')
  assert.equal(petFolder('corgi').href,root+'example/animals/corgi/')
  for(const id of ['../x','A','',undefined])assert.throws(()=>petFolder(id),/ID/)
})
test('a model becomes a card the game takes',async t=>{
  const folder=mkdtempSync(join(tmpdir(),'auto-crash-pet-'))
  t.after(()=>rmSync(folder,{recursive:true}))
  writeFileSync(join(folder,'corgi.glb'),petBytes())
  const run=(...args)=>spawnSync(process.execPath,['tools/pets/card.mjs','corgi','--folder',folder,...args],{encoding:'utf8',cwd:new URL('..',import.meta.url)})
  const made=run('--name','柯基','--author','小明','--revision','2','--sway')
  assert.equal(made.status,0,made.stderr)
  const card=parseAnimalCard(JSON.parse(readFileSync(join(folder,'corgi.json'),'utf8')))
  assert.deepEqual([card.id,card.name,card.author,card.revision,card.sway],['corgi','柯基','小明',2,true])
  assert.deepEqual(Buffer.from(await openAnimal(card)),Buffer.from(petBytes()))
  const nameless=run()
  assert.notEqual(nameless.status,0)
  assert.match(nameless.stderr,/--name/)
})
