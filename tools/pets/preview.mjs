// Renders pets from four sides, one row each, then the first one seated in the hangar. An animal of our own is imported there.
// Run with: CHROMIUM_PATH=<chrome> node tools/pets/preview.mjs shiba fox dog
import {mkdirSync,readFileSync} from 'node:fs'
import {chromium} from 'playwright-core'
import {createServer} from 'vite'
import {packAnimal} from '../../src/garage/animalModel.ts'
import {riders} from '../../src/garage/riders.ts'
import {petFolder} from './folder.mjs'

const ids=process.argv.slice(2)
if(!ids.length)throw Error('請指定動物 ID，例如 shiba fox dog')
const size=300,folder='.cache/pets/'
mkdirSync(folder,{recursive:true})

const page3d=`<body style="margin:0"><script type="module">
import * as T from '/node_modules/three/build/three.module.js'
import {GLTFLoader} from '/node_modules/three/examples/jsm/loaders/GLTFLoader.js'
const ids=${JSON.stringify(ids)},size=${size},views=[[0,.25],[.65,.35],[1.57,.2],[3.5,.35]]
const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true})
renderer.setSize(size*views.length,size*ids.length)
renderer.setScissorTest(true)
document.body.append(renderer.domElement)
const camera=new T.PerspectiveCamera(28,1,.1,50)
for(const [row,id] of ids.entries()){
  const scene=new T.Scene()
  scene.background=new T.Color(0x8fa7bd)
  const sun=new T.DirectionalLight(0xffffff,2.6)
  sun.position.set(3,6,5)
  scene.add(sun,new T.HemisphereLight(0xf5faff,0x979cba,1.65))
  scene.add((await new GLTFLoader().loadAsync('/pets/'+id+'.glb')).scene)
  views.forEach(([turn,tilt],column)=>{
    camera.position.setFromSphericalCoords(4.9,Math.PI/2-tilt,turn).add(new T.Vector3(0,.85,0))
    camera.lookAt(0,.8,0)
    const box=[column*size,(ids.length-1-row)*size,size,size]
    renderer.setViewport(...box)
    renderer.setScissor(...box)
    renderer.render(scene,camera)
  })
}
document.title='ready'
</script>`

const server=await createServer({configFile:false,server:{host:'127.0.0.1',port:0},logLevel:'error'})
await server.listen()
const home=server.resolvedUrls.local[0]
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--enable-unsafe-swiftshader']})
try{
  const page=await browser.newPage({viewport:{width:size*4,height:size*ids.length}})
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  await page.route('**/pet-preview',route=>route.fulfill({contentType:'text/html',body:page3d}))
  const model=id=>readFileSync(new URL(id+'.glb',petFolder(id)))
  for(const id of ids)await page.route('**/pets/'+id+'.glb',route=>route.fulfill({contentType:'model/gltf-binary',body:model(id)}))
  await page.goto(home+'pet-preview')
  await page.waitForFunction(()=>globalThis.document.title==='ready').catch(error=>{throw Error(errors.join('\n')||error.message)})
  await page.screenshot({path:folder+ids[0]+'.png'})
  console.log(folder+ids[0]+'.png')

  await page.setViewportSize({width:1100,height:700})
  // Skip the tours and the title screen, and leave the collection on this computer alone.
  await page.addInitScript(()=>globalThis.localStorage.setItem('autoCrash.tours','["garage","hangar"]'))
  await page.route('**/api/**',route=>route.fulfill({status:404}))
  await page.goto(home)
  await page.getByText('自己開',{exact:true}).click()
  await page.click('#paint')
  await page.locator('.fleet button',{hasText:'微型'}).click()
  await page.getByRole('button',{name:'外觀造型'}).click()
  await page.click('#crewFold > summary')
  await page.click('.crewAdd:visible')
  if(Object.hasOwn(riders,ids[0]))await page.click(`[data-rider=${ids[0]}]`)
  else{
    const card=process.env.PET_CARD?JSON.parse(readFileSync(process.env.PET_CARD,'utf8')):await packAnimal(new Uint8Array(model(ids[0])),{id:ids[0],revision:1,name:ids[0],author:'',description:''})
    const chooser=page.waitForEvent('filechooser')
    await page.click('.animalAdd')
    await (await chooser).setFiles({name:ids[0]+'.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(card))})
    await page.click('.cardImport .go')
  }
  for(let i=0;i<3;i++)await page.click('[aria-label=放大]')
  await page.waitForTimeout(1500)
  await page.locator('.turntable').screenshot({path:folder+ids[0]+'-seat.png'})
  console.log(folder+ids[0]+'-seat.png')
  if(errors.length)throw Error(errors.join('\n'))
}finally{
  await browser.close()
  await server.close()
}
