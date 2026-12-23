import {existsSync,mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {cpus} from 'node:os'
import {chromium} from 'playwright-core'
import {createServer} from 'vite'

async function measureDraws(capture){
  const {T,renderer,cars,applyPaint,prepareThumbnail}=await import('/src/rendering/scene.ts')
  const {defaultPaint}=await import('/src/garage/paint.ts')
  const {modelIds}=await import('/src/game/modelIds.ts')
  const stage=new T.Scene()
  stage.background=new T.Color(0xb9c5d6)
  const light=new T.DirectionalLight(0xffffff,2)
  light.position.set(4,8,5)
  stage.add(light,new T.HemisphereLight(0xffffff,0x888899,1.8))
  const camera=new T.OrthographicCamera(-4,4,4,-4,.1,100)
  camera.position.set(8,10,12)
  camera.lookAt(0,.7,0)
  renderer.setPixelRatio(1)
  renderer.setSize(640,640)
  const draws=[]
  for(const model of modelIds){
    const paint=defaultPaint(model)
    await prepareThumbnail(paint)
    for(const count of [1,4]){
      camera.zoom=count===1?.8:.38
      camera.updateProjectionMatrix()
      const shadows=[]
      for(const [id,car] of cars.entries()){
        if(id>=count)continue
        applyPaint(id,paint)
        car.showModel(model,0,0,true)
        if(car.visual.pending)throw Error(model+' pending')
        car.steam(0,.05)
        car.dash.draw(0,0)
        car.trail(null,0)
        car.miss.visible=false
        car.root.position.set(count===1?0:id%2?3:-3,0,count===1?0:id<2?-4:4)
        stage.add(car.root)
        const shadow=car.chassis.children.find(node=>node.isMesh&&node.material.transparent&&node.material.map)
        if(!shadow?.visible||!shadow.material.opacity)throw Error(model+' missing shadow mask')
        shadows.push(shadow)
      }
      function frame(){
        renderer.info.reset()
        renderer.render(stage,camera)
        const {calls,triangles}=renderer.info.render
        return {calls,triangles}
      }
      frame()
      frame()
      const stats=frame()
      for(let i=0;i<3;i++){
        const next=frame()
        if(next.calls!==stats.calls||next.triangles!==stats.triangles)throw Error(model+' unstable render')
      }
      const png=capture?renderer.domElement.toDataURL():undefined
      for(const shadow of shadows)shadow.visible=false
      if(stats.calls-frame().calls!==count)throw Error(model+' shadow draw mismatch')
      for(const shadow of shadows)shadow.visible=true
      draws.push({model,count,...stats,png})
      for(const car of cars)stage.remove(car.root)
    }
  }
  return draws
}

export async function benchmark(rounds=25,screenshots){
  // Capture the actual map callback in memory, keeping scene initialization intact.
  const server=await createServer({
    configFile:false,appType:'custom',server:{host:'127.0.0.1',port:0},
    plugins:[{
      name:'vehicle-benchmark',enforce:'pre',
      transform(code,id){
        if(!id.includes('/src/rendering/'))return
        // Count the concrete builders, including calls from unused slots.
        code=code.replace(/function (carShell|duckBody|jeepBody|buildShell)\([^)]*\)(?:\s*:\s*VehicleVisual)?\s*\{/g,(header,name)=>{
          const key={carShell:'model',duckBody:"'duck'",jeepBody:"'jeep'",buildShell:'globalThis.shellId(parts)'}[name]
          return header+'globalThis.built.push('+key+');'
        })
        if(!id.endsWith('/src/rendering/scene.ts'))return code
        const start='const cars=colors.map('
        if(!code.includes(start))throw Error('Vehicle factory changed. Review benchmark instrumentation.')
        return code.replace(start,'export let createCar; export const cars=colors.map(createCar=')+'\nexport {scene,T,renderer}'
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
        const {cars,createCar,scene,applyPaint,prepareThumbnail}=await import('/src/rendering/scene.ts')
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
        await prepareThumbnail(defaultPaint('duck'))
        display(defaultPaint('duck'))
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
            car.disposeBodies()
            car.disposeChassis()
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
      const draws=await page.evaluate(measureDraws,Boolean(screenshots))
      if(screenshots){
        mkdirSync(screenshots,{recursive:true})
        for(const row of draws){
          writeFileSync(join(screenshots,row.model+'-'+row.count+'.png'),Buffer.from(row.png.split(',')[1],'base64'))
          delete row.png
        }
      }
      return {...results,draws,requests,environment:[process.version,browser.version(),cpus()[0].model]}
    }finally{await browser.close()}
  }finally{await server.close()}
}
if(import.meta.main){
  const {environment,rows,startup,earlyGlb,requests,cycles,draws}=await benchmark(25,process.env.VEHICLE_SCREENSHOTS)
  console.log(...environment)
  console.table(rows)
  console.table(draws)
  console.log({startup,earlyGlb,requests})
  console.table([cycles[0],cycles.at(-1)])
}
