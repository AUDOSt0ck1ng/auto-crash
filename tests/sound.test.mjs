import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import ts from 'typescript'

const source=readFileSync(new URL('../src/audio/sound.ts',import.meta.url),'utf8')
  .replace(/import\.meta\.glob[^;]+?eager:true\}\)/g,'{}')
const code=ts.transpile(source,{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022})
for(const blocked of [false,true])test('menu startup, autoplay blocked='+blocked,async()=>{
  const starts=[]
  let active
  const ctx={
    state:blocked?'suspended':'running',currentTime:0,
    resume(){this.state='running'},
    async decodeAudioData(){return {duration:76.8}},
    createGain:()=>({gain:{setTargetAtTime(){}},connect(){}}),
    createBufferSource:()=>({
      connect:gain=>gain,disconnect(){},
      start(_,offset){active=this;starts.push(offset)},
      stop(){active=undefined}
    })
  }
  class AudioContext{constructor(){return ctx}}
  const fetch=async()=>({arrayBuffer:async()=>new ArrayBuffer(0)})
  // The button's parts are kept: rebuilding them on pointerdown would swallow the click.
  const parts=new Map()
  let builds=0
  const button={setAttribute(){},click(){this.onclick()},contains:node=>node===button,
    set innerHTML(_){builds++},
    querySelector:selector=>parts.get(selector)??parts.set(selector,{textContent:'',setAttribute(){}}).get(selector)}
  const label=()=>button.querySelector('.label').textContent
  const state=()=>button.querySelector('.state').textContent
  const exports={}
  const window=Object.assign(new EventTarget(),{AudioContext})
  const document=Object.assign(new EventTarget(),{createElement:()=>button})
  runInNewContext(code,{exports,require:()=>({}),window,document,AudioContext,fetch,console})
  exports.enterGarage()
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(label(),blocked?'點擊開啟聲音':'聲音 開')
  // The menu's switch row shows the short form.
  assert.equal(state(),blocked?'點擊開啟':'開')
  assert.equal(!active,blocked)
  if(blocked){
    button.click()
    await new Promise(resolve=>setImmediate(resolve))
    assert.equal(!active,false)
    assert.equal(label(),'聲音 開')
  }
  assert.equal(active.loop,true)
  assert.equal(active.buffer.duration,76.8)
  ctx.currentTime=78.8
  button.click()
  assert.equal(!active,true)
  button.click()
  assert.equal(!active,false)
  assert.deepEqual(starts,[0,2])
  document.hidden=true
  document.dispatchEvent(new Event('visibilitychange'))
  assert.equal(active,undefined)
  document.hidden=false
  document.dispatchEvent(new Event('visibilitychange'))
  assert.equal(starts.at(-1),2)
  window.dispatchEvent(new Event('pointerdown'))
  assert.equal(builds,1)
  exports.beginSound()
  assert.equal(active,undefined)
  exports.enterGarage()
  assert.equal(starts.at(-1),0)
})
