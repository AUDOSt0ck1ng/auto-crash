import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readdirSync,readFileSync} from 'node:fs'
import {guidePage,pictures} from '../tools/guidePage.mjs'

test('the picture guide matches the guided tour',()=>{
  const text=readFileSync('docs/guide.md','utf8').replaceAll('\r\n','\n')
  assert.equal(text,guidePage(),'the tour changed: run npm run guide')
  for(const file of pictures)assert.ok(existsSync('docs/'+file),file+' is missing: run npm run guide')
  assert.equal(readdirSync('docs/images/guide').length,pictures.length,'pictures nobody uses')
})
