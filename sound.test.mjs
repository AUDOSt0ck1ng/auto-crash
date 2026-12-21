import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import ts from 'typescript'

const source=readFileSync(new URL('./sound.ts',import.meta.url),'utf8')
  .replace(/import\.meta\.glob[^;]+?eager:true\}\)/,'{}')
const code=ts.transpile(source,{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022})
for(const blocked of [false,true])test('menu startup, autoplay blocked='+blocked,async()=>{
  let allowed=!blocked
  const audio={paused:true,pause(){this.paused=true},async play(){
    if(!allowed)throw {name:'NotAllowedError'}
    this.paused=false
  }}
  // The button's parts are kept: rebuilding them on pointerdown would swallow the click.
  const parts=new Map()
  let builds=0
  const button={setAttribute(){},click(){this.onclick()},contains:node=>node===button,
    set innerHTML(_){builds++},
    querySelector:selector=>parts.get(selector)??parts.set(selector,{textContent:'',setAttribute(){}}).get(selector)}
  const label=()=>button.querySelector('span').textContent
  const exports={}
  const window=new EventTarget()
  const document=Object.assign(new EventTarget(),{createElement:()=>button})
  runInNewContext(code,{exports,require:()=>({}),window,document,Audio:class{constructor(){return audio}},console})
  exports.enterGarage()
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(label(),blocked?'點擊開啟聲音':'聲音 開')
  assert.equal(audio.paused,blocked)
  if(blocked){
    allowed=true
    button.click()
    await new Promise(resolve=>setImmediate(resolve))
    assert.equal(audio.paused,false)
    assert.equal(label(),'聲音 開')
  }
  button.click()
  assert.equal(audio.paused,true)
  button.click()
  assert.equal(audio.paused,false)
  window.dispatchEvent(new Event('pointerdown'))
  assert.equal(builds,1)
  exports.beginSound()
  assert.equal(audio.paused,true)
})
