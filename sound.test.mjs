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
  const button={setAttribute(){},click(){this.onclick()}}
  const label=()=>button.innerHTML.replace(/<[^>]*>/g,'')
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
  exports.beginSound()
  assert.equal(audio.paused,true)
})
