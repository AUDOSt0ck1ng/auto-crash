import {execFile} from 'node:child_process'
const client_id='Iv23lixGpbQ5OfxVBHf5'

// GitHub's device endpoints require a server. Never proxy arbitrary URLs or refresh tokens.
export function githubLoginPlugin(){
  function setup(server){
    // Fixed read-only queries against public discussions. Never proxy caller GraphQL or credentials.
    server.middlewares.use('/api/github/community',(req,res)=>{
      const params=new URL(req.url,'http://localhost').searchParams
      const number=params.get('number'),after=params.get('after')||''
      res.setHeader('Content-Type','application/json')
      if(req.method!=='GET'||req.headers['x-auto-crash']!=='community'||
        (number!==null&&!/^[1-9]\d{0,8}$/.test(number))||!/^[a-zA-Z0-9+/=_-]{0,256}$/.test(after)){
        res.writeHead(400).end('{}')
        return
      }
      const fields='number title body author{login}'
      const selection=number?'discussion(number:'+number+'){'+fields+'}':
        'discussions(first:12,after:'+JSON.stringify(after||null)+',orderBy:{field:UPDATED_AT,direction:DESC}){nodes{'+fields+'} pageInfo{hasNextPage endCursor}}'
      const query='{repository(owner:"AUDOSt0ck1ng",name:"auto-crash"){isPrivate discussionCategories(first:25){nodes{name slug}} '+selection+'}}'
      execFile('gh',['api','graphql','--hostname','github.com','-f','query='+query],{windowsHide:true,timeout:15000,maxBuffer:4000000},(error,out)=>{
        try{
          if(error)throw error
          const repo=JSON.parse(out).data.repository
          if(repo.isPrivate!==false)throw Error()
          res.end(JSON.stringify(repo))
        }catch{res.writeHead(503).end('{}')}
      })
    })
    server.middlewares.use('/api/github/device',async(req,res)=>{
      res.setHeader('Cache-Control','no-store')
      res.setHeader('Content-Type','application/json')
      const code=req.headers['x-device-code']
      if(req.method!=='POST'||req.headers.origin!=='http://'+req.headers.host&&req.headers.origin!=='https://'+req.headers.host||
        typeof code!=='string'||!/^start$|^[\w-]{20,128}$/.test(code)){
        res.writeHead(403).end('{}')
        return
      }
      const start=code==='start'
      const body=new URLSearchParams({client_id})
      if(!start){
        body.set('device_code',code)
        body.set('grant_type','urn:ietf:params:oauth:grant-type:device_code')
      }
      try{
        const response=await fetch('https://github.com/login/'+(start?'device/code':'oauth/access_token'),{
          method:'POST',headers:{Accept:'application/json'},body,redirect:'error',signal:AbortSignal.timeout(12000)
        })
        const {device_code,user_code,interval,expires_in,access_token,error}=await response.json()
        res.end(JSON.stringify(start?{device_code,user_code,interval,expires_in,error}:{access_token,expires_in,error}))
      }catch{res.writeHead(502).end('{}')}
    })
  }
  return {name:'github-device-login',configureServer:setup,configurePreviewServer:setup}
}
