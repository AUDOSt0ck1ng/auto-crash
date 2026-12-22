const client_id='Iv23lixGpbQ5OfxVBHf5'

// GitHub's device endpoints require a server. Never proxy arbitrary URLs or refresh tokens.
export function githubLoginPlugin(){
  function setup(server){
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
