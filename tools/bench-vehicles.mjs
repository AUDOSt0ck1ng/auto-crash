import {existsSync} from 'node:fs'
import {cpus} from 'node:os'
import {chromium} from 'playwright-core'
import {createServer} from 'vite'

// Capture the actual map callback in memory, keeping scene initialization intact.
const server=await createServer({
  configFile:false,appType:'custom',server:{host:'127.0.0.1',port:0},
  plugins:[{
    name:'vehicle-benchmark',enforce:'pre',
    transform(code,id){
      if(!id.endsWith('/src/rendering/scene.ts'))return
      const start='const cars=colors.map('
      if(!code.includes(start))throw Error('Vehicle factory changed. Review benchmark instrumentation.')
      return code.replace(start,'export let createCar; export const cars=colors.map(createCar=')+'\nexport {scene}'
    }
  }]
})
try{
  await server.listen()
  const edge='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
  const browser=await chromium.launch({
    executablePath:process.env.CHROMIUM_PATH||(existsSync(edge)?edge:undefined),
    args:['--enable-unsafe-swiftshader']
  })
  try{
    const page=await browser.newPage()
    await page.route('**/bench.html',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><canvas></canvas>'}))
    await page.goto(server.resolvedUrls.local[0]+'bench.html')
    const results=await page.evaluate(async()=>{
      const {cars,createCar,scene,applyPaint}=await import('/src/rendering/scene.ts')
      const {defaultPaint}=await import('/src/garage/paint.ts')
      const {modelIds}=await import('/src/game/modelIds.ts')
      const rows=modelIds.map(model=>({model,paint:defaultPaint(model),samples:[]}))
      const base=scene.children.length
      for(let round=0;round<25;round++){
        for(let i=0;i<rows.length;i++){
          const row=rows[(i+round)%rows.length]
          const start=performance.now()
          const car=cars[0]=createCar(row.paint.colors.body,0)
          applyPaint(0,row.paint)
          car.showModel(row.model)
          const elapsed=performance.now()-start
          if(round>=5)row.samples.push(elapsed)
          let meshes=0,triangles=0
          car.root.traverseVisible(node=>{
            if(!node.isMesh)return
            meshes++
            const g=node.geometry
            const count=g.index?.count??g.attributes.position.count
            const vertices=Math.min(count-g.drawRange.start,g.drawRange.count)
            triangles+=Math.floor(vertices/3)*(node.isInstancedMesh?node.count:1)
          })
          if(!triangles||round&&(row.meshes!==meshes||row.triangles!==triangles))throw Error(row.model+' invalid geometry counts')
          Object.assign(row,{meshes,triangles})
          car.shadow.dispose()
          scene.remove(...scene.children.slice(base))
        }
      }
      return rows.map(({model,samples,meshes,triangles})=>{
        samples.sort((a,b)=>a-b)
        return {model,meshes,triangles,medianMs:+((samples[9]+samples[10])/2).toFixed(2),p95Ms:+samples[18].toFixed(2)}
      })
    })
    console.log(process.version,browser.version(),cpus()[0].model)
    console.table(results)
  }finally{await browser.close()}
}finally{await server.close()}
