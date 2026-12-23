import {existsSync} from 'node:fs'
import {cpus} from 'node:os'
import {chromium} from 'playwright-core'
import {createServer} from 'vite'

export async function benchmark(rounds=25){
  // Capture the actual map callback in memory, keeping scene initialization intact.
  const server=await createServer({
    configFile:false,appType:'custom',server:{host:'127.0.0.1',port:0},
    plugins:[{
      name:'vehicle-benchmark',enforce:'pre',
      transform(code,id){
        if(!id.includes('/src/rendering/'))return
        // Count the concrete builders, including calls from unused slots.
        code=code.replace(/function (carShell|duckBody|jeepBody|buildShell)\([^)]*\)\s*\{/g,(header,name)=>{
          const key={carShell:'model',duckBody:"'duck'",jeepBody:"'jeep'",buildShell:'globalThis.shellId(parts)'}[name]
          return header+'globalThis.built.push('+key+');'
        })
        if(!id.endsWith('/src/rendering/scene.ts'))return code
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
      const requests=[]
      page.on('request',request=>{
        if(request.resourceType()!=='script'&&/\.glb(?:\?|$)/i.test(request.url()))requests.push(new URL(request.url()).pathname)
      })
      await page.exposeFunction('duckDownloads',()=>requests.filter(path=>path.endsWith('/duck.glb')).length)
      await page.route('**/bench.html',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><canvas></canvas>'}))
      await page.goto(server.resolvedUrls.local[0]+'bench.html')
      const results=await page.evaluate(async rounds=>{
        const built=globalThis.built=[]
        const {bodyShell}=await import('/src/garage/looks.ts')
        globalThis.shellId=parts=>Object.keys(bodyShell).find(key=>bodyShell[key]===parts)??'unknown'
        const {cars,createCar,scene,applyPaint}=await import('/src/rendering/scene.ts')
        const {defaultPaint}=await import('/src/garage/paint.ts')
        const {modelIds}=await import('/src/game/modelIds.ts')
        const rows=modelIds.map(model=>({model,paint:defaultPaint(model),samples:[],switches:[],paints:[]}))
        const base=scene.children.length
        const startup=built.splice(0)
        const slot=cars[0]
        function display(paint){
          applyPaint(0,paint)
          cars[0].showModel(paint.model)
        }
        display(defaultPaint('standard'))
        await new Promise(resolve=>setTimeout(resolve,0))
        const earlyGlb=await globalThis.duckDownloads()
        display(defaultPaint('duck'))
        // Allow a deferred duck to replace its placeholder outside timed samples.
        const deadline=performance.now()+10000
        while(geometry(slot).triangles!==19362){
          if(performance.now()>deadline)throw Error('Duck geometry did not reach the 2e5fab4 baseline')
          await new Promise(resolve=>setTimeout(resolve,25))
          display(defaultPaint('duck'))
        }
        built.length=0
        const warmup=rounds>5?5:0
        function geometry(car){
          let meshes=0,triangles=0
          car.root.traverseVisible(node=>{
            if(!node.isMesh)return
            meshes++
            const g=node.geometry
            const count=g.index?.count??g.attributes.position.count
            const vertices=Math.min(count-g.drawRange.start,g.drawRange.count)
            triangles+=Math.floor(vertices/3)*(node.isInstancedMesh?node.count:1)
          })
          return {meshes,triangles}
        }
        for(let round=0;round<rounds;round++){
          for(let i=0;i<rows.length;i++){
            const row=rows[(i+round)%rows.length]
            const start=performance.now()
            const car=cars[0]=createCar(row.paint.colors.body,0)
            display(row.paint)
            const elapsed=performance.now()-start
            if(round>=warmup)row.samples.push(elapsed)
            const builders=built.splice(0).sort().join(',')
            if(round && builders!==row.builders)throw Error(row.model+' inconsistent builders')
            row.builders=builders
            row.unused=builders.split(',').filter(key=>key&&key!==row.model).length
            const {meshes,triangles}=geometry(car)
            if(!triangles||round&&(row.meshes!==meshes||row.triangles!==triangles))throw Error(row.model+' invalid geometry counts')
            Object.assign(row,{meshes,triangles})
            car.shadow.dispose()
            scene.remove(...scene.children.slice(base))
          }
        }
        cars[0]=slot
        const seen=new Set(),disposed=new Set()
        function resources(){
          const attached=new Set()
          slot.root.traverse(node=>{
            for(const item of [node.geometry,...[node.material].flat()]){
              if(!item)continue
              attached.add(item)
              if(seen.has(item))continue
              seen.add(item)
              item.addEventListener('dispose',()=>disposed.add(item))
            }
          })
          return attached.size
        }
        function summary(samples){
          samples.sort((a,b)=>a-b)
          const n=samples.length
          return [+(0.5*(samples[Math.floor((n-1)/2)]+samples[Math.floor(n/2)])).toFixed(2),+samples[Math.ceil(.95*n)-1].toFixed(2)]
        }
        const cycles=[]
        resources()
        for(let round=0;round<rounds;round++){
          for(const row of rows){
            const start=performance.now()
            display(row.paint)
            const switched=performance.now()-start
            built.length=0
            const repaint={...row.paint,colors:{...row.paint.colors,body:'#123456'}}
            const before=performance.now()
            display(repaint)
            const painted=performance.now()-before
            if(built.length)throw Error(row.model+' rebuilt on repaint')
            const {meshes,triangles}=geometry(slot)
            if(meshes!==row.meshes||triangles!==row.triangles)throw Error(row.model+' changed geometry on reuse')
            if(round>=warmup){
              row.switches.push(switched)
              row.paints.push(painted)
            }
            resources()
          }
          cycles.push({attached:resources(),seen:seen.size,disposed:disposed.size,live:seen.size-disposed.size})
        }
        return {startup,earlyGlb,cycles,rows:rows.map(({model,samples,meshes,triangles,builders,unused,switches,paints})=>{
          const [medianMs,p95Ms]=summary(samples)
          const [switchMs,switchP95]=summary(switches)
          const [paintMs,paintP95]=summary(paints)
          return {model,meshes,triangles,builders,unused,medianMs,p95Ms,switchMs,switchP95,paintMs,paintP95}
        })}
      },rounds)
      return {...results,requests,environment:[process.version,browser.version(),cpus()[0].model]}
    }finally{await browser.close()}
  }finally{await server.close()}
}
if(import.meta.main){
  const {environment,rows,startup,earlyGlb,requests,cycles}=await benchmark()
  console.log(...environment)
  console.table(rows)
  console.log({startup,earlyGlb,requests})
  console.table([cycles[0],cycles.at(-1)])
}
