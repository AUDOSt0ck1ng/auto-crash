import {test} from 'node:test'
import assert from 'node:assert/strict'
import {visualSlot,paintedBody} from '../src/rendering/vehicles/vehicleVisual.ts'

test('visual changes release the previous mount exactly once before applying paint',()=>{
  const calls=[]
  const mount=visualSlot()
  const custom={dress:()=>calls.push('dress'),undress:()=>calls.push('release')}
  const stock=paintedBody({repaint:colors=>calls.push(colors.body)})
  mount(custom,[],{})
  mount(custom,[],{})
  mount(stock,undefined,{body:'blue'})
  mount(stock,undefined,{body:'red'})
  assert.deepEqual(calls,['dress','dress','release','blue','red'])
})
