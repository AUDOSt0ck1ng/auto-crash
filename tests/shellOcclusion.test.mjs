import {test} from 'node:test'
import assert from 'node:assert/strict'
import {ShaderLib} from 'three'
import {buildShell} from '../src/rendering/vehicles/inflatableShell.ts'

const plate={at:[0,0,0],rotate:[0,0,0],mirror:false,
  rings:[[-.1,0,0,0,'body'],[-.1,0,1,1,'body'],[0,0,1,1,'body'],[0,0,0,0,'body']]}
const block={...plate,at:[0,.2,0],rings:[[0,0,0,0,'rim'],[0,0,.4,.4,'rim'],[.3,0,.4,.4,'rim'],[.3,0,0,0,'rim']]}
function uniforms(mesh){
  const program={...ShaderLib.standard,uniforms:{}}
  mesh.material.onBeforeCompile(program)
  return program.uniforms
}

test('a nearby opaque surface darkens a plate, while glass leaves the field unchanged',()=>{
  const bare=buildShell([plate]),together=buildShell([plate,block]),glass=buildShell([plate,{...block,opacity:.3}])
  try{
    const read=car=>{
      const {shellVolume,shellSpace}=uniforms(car.mesh)
      const {width,data}=shellVolume.value.image
      const {x,y,z}=shellSpace.value
      // Sample at the centre of the top face with the shader's two offsets.
      const sample=offset=>{
        const v=y*width+offset-.5,t=v-Math.floor(v)
        const i=Math.floor(x*width)+width*Math.floor(v)+width*width*Math.floor(z*width)
        return data[i]*(1-t)+data[i+width]*t
      }
      return sample(2.4)+.55*sample(3.8)
    }
    assert.ok(read(together)>read(bare)+20)
    assert.ok(uniforms(bare.mesh).shellVolume.value===uniforms(glass.mesh).shellVolume.value)
    assert.equal(uniforms(glass.mesh.children[0]).shellVolume,undefined)
  }finally{bare.dispose();together.dispose();glass.dispose()}
})

test('repaints and rotating wheels reuse the same volume until the final car is released',()=>{
  const parts=[plate,{...block,motion:{kind:'wheel',radius:.4}}]
  const a=buildShell(parts),b=buildShell(structuredClone(parts))
  const map=uniforms(a.mesh).shellVolume.value
  let releases=0
  map.addEventListener('dispose',()=>releases++)
  try{
    const wheel=a.mesh.children[0],u=uniforms(wheel)
    assert.ok(u.shellVolume.value===map)
    assert.equal(u.shellLocal.value,wheel.matrix)
    assert.ok(uniforms(b.mesh).shellVolume.value===map)
    a.repaint({body:'#ffaaaa',rim:'#abcdef'})
    a.roll(.5)
    wheel.updateMatrix()
    assert.notEqual(u.shellLocal.value.elements[5],1)
    assert.ok(uniforms(a.mesh).shellVolume.value===map)
    a.dispose()
    assert.equal(releases,0)
  }finally{a.dispose();b.dispose()}
  assert.equal(releases,1)
})

test('empty casters and entirely animated shells need no occlusion volume',()=>{
  const car=buildShell([{...block,motion:{kind:'wheel',radius:.4}}])
  try{assert.ok(!uniforms(car.mesh.children[0]).shellVolume)}finally{car.dispose()}
})
