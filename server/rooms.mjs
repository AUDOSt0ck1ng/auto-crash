// Online rooms for the Vite dev and preview servers. The first request starts the room server in Cloudflare's
// simulator on this computer; nothing is sent to Cloudflare. A deployed game talks to worker/index.ts directly.
import {request} from 'node:http'
import {mkdirSync} from 'node:fs'

const isRoom=url=>/^\/api\/rooms(\/|$|\?)/.test(url??'')
// persist keeps rooms over a restart; false forgets them.
export function roomsPlugin({persist=true}={}){
  let worker
  async function start(){
    process.env.WRANGLER_SEND_METRICS='false'
    process.env.WRANGLER_LOG??='error'
    const {unstable_startWorker}=await import('wrangler')
    // It insists on a folder of pages, but Vite serves those.
    mkdirSync('.wrangler/empty',{recursive:true})
    const started=await unstable_startWorker({config:'wrangler.jsonc',assets:'.wrangler/empty',
      dev:{watch:false,inspector:false,server:{port:0},...persist?{}:{persist:false}}})
    await started.ready
    return {started,url:await started.url}
  }
  function running(){
    worker??=start().catch(error=>{
      worker=undefined
      throw error
    })
    return worker
  }
  // The room server only lets its own pages in, so a request from this server's pages has to look like one.
  async function forward(req){
    const {url}=await running(),{host,origin}=req.headers,headers={...req.headers,host:url.host}
    if(origin && URL.canParse(origin) && new URL(origin).host===host)headers.origin=url.origin
    return request({host:url.hostname,port:url.port,path:req.url,method:req.method,headers})
  }
  function serve(server){
    server.middlewares.use(async(req,res,next)=>{
      if(!isRoom(req.url))return next()
      const fail=error=>{
        console.error('Rooms',error)
        if(!res.headersSent)res.statusCode=502
        res.end()
      }
      try{
        const onward=await forward(req)
        onward.on('response',answer=>{
          res.writeHead(answer.statusCode,answer.headers)
          answer.pipe(res)
        }).on('error',fail)
        req.pipe(onward)
      }catch(error){fail(error)}
    })
    server.httpServer?.on('upgrade',async(req,socket,head)=>{
      if(!isRoom(req.url))return
      socket.on('error',()=>socket.destroy())
      try{
        const onward=await forward(req)
        const write=({statusCode,statusMessage,rawHeaders})=>{
          const lines=[]
          for(let i=0;i<rawHeaders.length;i+=2)lines.push(`${rawHeaders[i]}: ${rawHeaders[i+1]}`)
          socket.write(`HTTP/1.1 ${statusCode} ${statusMessage}\r\n${lines.join('\r\n')}\r\n\r\n`)
        }
        onward.on('upgrade',(answer,far,first)=>{
          write(answer)
          far.on('error',()=>socket.destroy()).on('close',()=>socket.destroy())
          socket.on('close',()=>far.destroy())
          if(first.length)socket.write(first)
          if(head.length)far.write(head)
          far.pipe(socket).pipe(far)
        }).on('response',answer=>{
          write(answer)
          answer.pipe(socket)
        }).on('error',()=>socket.destroy())
        onward.end()
      }catch(error){
        console.error('Rooms',error)
        socket.destroy()
      }
    })
    server.httpServer?.on('close',()=>{void worker?.then(({started})=>started.dispose()).catch(()=>{})})
  }
  return {name:'auto-crash-rooms',configureServer:serve,configurePreviewServer:serve}
}
