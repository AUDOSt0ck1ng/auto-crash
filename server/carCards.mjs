import {mkdirSync,readdirSync,readFileSync,writeFileSync,unlinkSync,renameSync,rmdirSync,existsSync,lstatSync} from 'node:fs'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {parseCarCard} from '../src/garage/carCard.ts'

const valid=/^[\w-]{1,64}$/
export function carCardsPlugin(root='data/cars'){
  const mount=server=>{server.middlewares.use('/api/car-cards',async(req,res)=>{
    function send(status,data){
      res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'})
      res.end(JSON.stringify(data))
    }
    const origin=req.headers.origin
    if(origin&&URL.parse(origin)?.host!==req.headers.host)return send(403,{error:'禁止跨站操作'})
    const path=req.url.split('?')[0]
    try{
      if(path==='/'&&req.method==='GET'){
        const cards=[]
        if(existsSync(root))for(const entry of readdirSync(root,{withFileTypes:true})){
          if(!entry.isDirectory()||!valid.test(entry.name))continue
          const file=join(root,entry.name,'card.json')
          try{
            const stat=lstatSync(file)
            if(stat.isFile()&&stat.size<=16384)
              cards.push({id:entry.name,card:parseCarCard(JSON.parse(readFileSync(file,'utf8')))})
          }catch{ /* One broken card must not hide the collection. */ }
        }
        return send(200,cards)
      }
      const create=path==='/'&&req.method==='POST'
      const id=create?randomUUID():path.slice(1)
      if(!valid.test(id))return send(400,{error:'無效的車輛卡編號'})
      const dir=join(root,id),file=join(dir,'card.json')
      if(!create&&(!existsSync(file)||!lstatSync(dir).isDirectory()||!lstatSync(file).isFile()))
        return send(404,{error:'找不到車輛卡'})
      if(req.method==='DELETE'){
        unlinkSync(file)
        try{rmdirSync(dir)}catch{ /* Keep other files in the folder. */ }
        return send(200,{id})
      }
      if(!create&&req.method!=='PUT')return send(405,{error:'不支援的操作'})
      let raw=''
      req.setEncoding('utf8')
      for await(const chunk of req){
        raw+=chunk
        if(Buffer.byteLength(raw)>16384)return send(413,{error:'車輛卡過大'})
      }
      const card=parseCarCard(JSON.parse(raw))
      if(create)mkdirSync(dir,{recursive:true})
      const temp=join(dir,randomUUID()+'.tmp')
      writeFileSync(temp,JSON.stringify(card,null,2)+'\n',{flag:'wx'})
      renameSync(temp,file)
      send(200,{id,card})
    }catch{send(400,{error:'無法讀寫車輛卡，請檢查格式與資料夾權限'})}
  })}
  return {name:'car-cards',configureServer:mount,configurePreviewServer:mount}
}
