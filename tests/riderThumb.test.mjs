import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {riders} from '../src/garage/riders.ts'
import {thumbCell,thumbColumns,thumbRows} from '../src/garage/riderThumb.ts'

test('the sheet has a picture for every built-in animal',()=>{
  const file=readFileSync(new URL('../public/pets/thumbs.webp',import.meta.url)),kind=file.toString('ascii',12,16)
  assert.equal(file.toString('ascii',8,12),'WEBP')
  // The canvas writes the extended form as soon as there is transparency.
  assert.equal(kind,'VP8X')
  assert.deepEqual([1+file.readUIntLE(24,3),1+file.readUIntLE(27,3)],[128*thumbColumns,128*thumbRows])
  assert.ok(file.length<150*1024)
  assert.deepEqual([thumbColumns,thumbRows],[8,Math.ceil(Object.keys(riders).length/8)])
  const cells=Object.keys(riders).map(thumbCell)
  assert.equal(new Set(cells.map(c=>c.x+','+c.y)).size,cells.length)
  assert.ok(cells.every(({x,y})=>x>=0&&x<thumbColumns&&y>=0&&y<thumbRows))
})
