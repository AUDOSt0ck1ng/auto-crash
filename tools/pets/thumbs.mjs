// Draws every built-in animal into public/pets/thumbs.webp, in the order of src/garage/riders.ts. Run it after changing one.
// Run with: node tools/pets/thumbs.mjs   (CHROMIUM_PATH=<chrome> to use another browser)
import {writeFileSync} from 'node:fs'
import {chromium} from 'playwright-core'
import {createServer} from 'vite'
import {riders} from '../../src/garage/riders.ts'
import {thumbCell,thumbColumns,thumbRows} from '../../src/garage/riderThumb.ts'

const cells=Object.keys(riders).map(id=>({id,...thumbCell(id)}))
const server=await createServer({configFile:false,server:{host:'127.0.0.1',port:0},logLevel:'error'})
await server.listen()
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:process.platform==='win32'?['--enable-gpu','--use-angle=d3d11']:[]})
try{
  const page=await browser.newPage()
  await page.route('**/pet-thumbs',route=>route.fulfill({contentType:'text/html',body:`<script type="module">
import * as T from '/node_modules/three/build/three.module.js'
import {GLTFLoader} from '/node_modules/three/examples/jsm/loaders/GLTFLoader.js'
import {drawThumb,thumbSize} from '/src/rendering/vehicles/animalThumbs.ts'
window.draw=async cells=>{
  const renderer=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true}),loader=new GLTFLoader()
  renderer.setSize(thumbSize,thumbSize)
  const sheet=document.createElement('canvas')
  sheet.width=${thumbColumns}*thumbSize
  sheet.height=${thumbRows}*thumbSize
  for(const {id,x,y} of cells){
    drawThumb(renderer,(await loader.loadAsync('/pets/'+id+'.glb')).scene)
    sheet.getContext('2d').drawImage(renderer.domElement,x*thumbSize,y*thumbSize)
  }
  return sheet.toDataURL('image/webp',.85)
}
</script>`}))
  await page.goto(server.resolvedUrls.local[0]+'pet-thumbs')
  await page.waitForFunction(()=>globalThis.draw)
  const picture=Buffer.from((await page.evaluate(cells=>globalThis.draw(cells),cells)).split(',')[1],'base64')
  writeFileSync(new URL('../../public/pets/thumbs.webp',import.meta.url),picture)
  console.log(`thumbs.webp ${(picture.length/1024).toFixed(0)} KB`)
}finally{
  await browser.close()
  await server.close()
}
