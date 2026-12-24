// Whoever runs this server owns what it keeps: car cards, favourites, casters and the GitHub login.
// Friends who open the game from it get rooms only, and their own browser keeps the rest, as on a static site.
import {isIP} from 'node:net'

const loopback=address=>/^(::ffff:)?127\./.test(address??'') || address==='::1'
export function isOwner({headers,socket}){
  // A tunnel on this computer connects from here too, but it says for whom.
  if(headers.forwarded || headers['x-forwarded-for'] || headers['cf-connecting-ip'])return false
  const name=URL.parse('http://'+(headers.host??''))?.hostname??''
  // friend.localhost is this computer as well. It stands for somebody else, to try rooms alone.
  return loopback(socket.remoteAddress) && (name==='localhost' || name==='[::1]' || isIP(name)===4 && loopback(name))
}
export function ownerPlugin(){
  const mount=server=>{server.middlewares.use((req,res,next)=>{
    // The later handlers match without regard to case, so this does too.
    const path=(req.url??'').split('?')[0].toLowerCase()
    if(!/^\/api(\/|$)/.test(path) || /^\/api\/rooms(\/|$)/.test(path) || isOwner(req))return next()
    res.statusCode=404
    res.end()
  })}
  return {name:'auto-crash-owner',configureServer:mount,configurePreviewServer:mount}
}
