import test from 'node:test'
import assert from 'node:assert/strict'
import {Race,solo} from '../src/game/race.ts'
import {modelCatalog,bodyShell} from '../src/garage/looks.ts'
import {carPaint,packCar,unpackCar} from '../src/garage/carCard.ts'
import {buildShell} from '../src/rendering/vehicles/inflatableShell.ts'

test('motorcycle is a distinct race model with a narrow body and two rolling wheels',()=>{
  const cfg=solo(42,0,4)
  cfg.cars[0].model='motorcycle'
  cfg.cars[1].model='agile'
  const [bike,agile]=new Race(cfg).cars
  assert.ok(bike.box.width<agile.box.width&&bike.box.length<agile.box.length)
  const shell=buildShell(bodyShell.motorcycle)
  assert.ok(shell.bounds.max.x-shell.bounds.min.x<=bike.box.width)
  assert.ok(shell.bounds.max.z-shell.bounds.min.z<=bike.box.length)
  shell.roll(1)
  assert.equal(new Set(shell.mesh.children.map(w=>w.position.z)).size,2)
  shell.dispose()
})

test('stock motorcycle cards keep the optional driver without embedding the model',()=>{
  const {skin}=modelCatalog.motorcycle
  assert.equal(skin.rider.pose,'motorcycle')
  const plain={version:2,name:'夜隼',model:'motorcycle',skin:{id:skin.id}}
  const fox={...plain,rider:'fox'}
  assert.deepEqual(unpackCar(packCar(fox)),{card:fox})
  assert.deepEqual(carPaint(fox),{...carPaint(plain),rider:'fox'})
})
