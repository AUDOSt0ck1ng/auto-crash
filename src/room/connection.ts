import {ruleset} from '../game/race.ts'
import {limits,protocolVersion,type ClientMessage,type ErrorCode,type RoomCar,type RoomView,type ServerMessage} from './protocol.ts'

// Errors after which connecting again would not help.
const final:readonly ErrorCode[]=['no-room','full','kicked','outdated','name','replaced','too-many']
const isFinal=(code:ErrorCode)=>final.includes(code)
// What the server sent back when a room could not be opened.
export class CreateError extends Error{
  readonly reason:'unreachable'|'missing'|'busy'
  constructor(reason:CreateError['reason']){
    super(reason)
    this.reason=reason
  }
}
export async function createRoom(base:string|URL=location.href){
  let answer:Response
  try{answer=await fetch(new URL('/api/rooms',base),{method:'POST'})}catch{throw new CreateError('unreachable')}
  if(answer.status===404 || answer.status===405)throw new CreateError('missing')
  if(!answer.ok)throw new CreateError('busy')
  const {code}=await answer.json().catch(()=>{throw new CreateError('missing')}) as {code:string}
  return code
}

type Events={
  // Anything changed: the room, a look, the recording or the connection.
  change:()=>void,
  // The connection is over for good.
  ended:(code:ErrorCode)=>void,
  // The server turned down one message.
  refused:(code:ErrorCode)=>void,
  welcome:(token:string)=>void
}
// One player's connection to a room. It comes back by itself until the room says otherwise.
export class Connection{
  view?:RoomView
  // As the others sent them, unchecked.
  readonly looks=new Map<string,object>()
  recording?:{race:number,bytes:Uint8Array<ArrayBuffer>}
  online=false
  // When the connection was lost, on this computer's clock.
  lostAt?:number
  readonly code:string
  private readonly base:string|URL
  private readonly me:{name:string,car:RoomCar}
  private token?:string
  private readonly events:Events
  private ws?:WebSocket
  private closed=false
  private tries=0
  private retry?:ReturnType<typeof setTimeout>
  private readonly beat:ReturnType<typeof setInterval>
  private unanswered=false
  // Server clock minus this one. The fastest message comes closest, and it shows the largest difference.
  private ahead=-Infinity
  private incoming?:{race:number,size:number,parts:Uint8Array[],got:number}
  constructor(code:string,me:{name:string,car:RoomCar},token:string|undefined,events:Events,base:string|URL=location.href){
    this.code=code
    this.me=me
    this.token=token
    this.events=events
    this.base=base
    this.beat=setInterval(()=>this.check(),limits.ping)
    this.connect()
  }
  now(){return Date.now()+(isFinite(this.ahead)?this.ahead:0)}
  // A moment on the server's clock as one on this page's performance.now().
  local(at:number){return performance.now()+at-this.now()}
  private connect(){
    clearTimeout(this.retry)
    const address=new URL('/api/rooms/'+this.code,this.base)
    address.protocol=address.protocol.replace('http','ws')
    const ws=this.ws=new WebSocket(address)
    ws.binaryType='arraybuffer'
    this.unanswered=false
    this.ahead=-Infinity
    this.incoming=undefined
    ws.onopen=()=>{
      const {token,recording}=this
      ws.send(JSON.stringify({type:'hello',version:protocolVersion,ruleset,...this.me,...token?{token}:{},
        ...recording?{have:recording.race}:{}} satisfies ClientMessage))
    }
    ws.onmessage=({data})=>{if(ws===this.ws)this.take(data)}
    ws.onclose=()=>this.lost(ws)
  }
  private lost(ws:WebSocket){
    if(ws!==this.ws || this.closed)return
    this.ws=undefined
    this.online=false
    this.lostAt??=Date.now()
    this.retry=setTimeout(()=>this.connect(),Math.min(8000,1000*2**this.tries++))
    this.events.change()
  }
  // Tries at once, for a button or a network that is back.
  again(){
    if(this.closed || this.ws)return
    this.tries=0
    this.connect()
  }
  // A connection can be dead without anybody saying so. Then the last ping has no answer.
  check(patience?:number){
    const {ws}=this
    if(!ws || ws.readyState!==WebSocket.OPEN)return
    if(this.unanswered && patience===undefined)return this.drop(ws)
    this.unanswered=true
    ws.send('ping')
    if(patience!==undefined)setTimeout(()=>{if(this.ws===ws && this.unanswered)this.drop(ws)},patience)
  }
  // The browser says the network is gone.
  cut(){if(this.ws)this.drop(this.ws)}
  private drop(ws:WebSocket){
    try{ws.close()}catch{}
    // Its own close event may take long to come.
    this.lost(ws)
  }
  private take(data:string|ArrayBuffer){
    this.unanswered=false
    if(data==='pong')return
    if(typeof data!=='string')return this.piece(new Uint8Array(data))
    const message=JSON.parse(data) as ServerMessage
    switch(message.type){
      case 'welcome':
        this.token=message.token
        return this.events.welcome(message.token)
      case 'state':
        this.ahead=Math.max(this.ahead,message.now-Date.now())
        this.view=message
        this.online=true
        this.lostAt=undefined
        this.tries=0
        break
      case 'look':
        this.looks.set(message.id,message.look)
        break
      case 'recording':
        this.incoming={race:message.race,size:message.size,parts:[],got:0}
        return
      case 'error':
        if(!isFinal(message.code))return this.events.refused(message.code)
        this.close()
        return this.events.ended(message.code)
    }
    this.events.change()
  }
  private piece(part:Uint8Array){
    const {incoming}=this
    if(!incoming)return
    incoming.parts.push(part)
    incoming.got+=part.length
    if(incoming.got<incoming.size)return
    const bytes=new Uint8Array(incoming.got)
    let at=0
    for(const p of incoming.parts){
      bytes.set(p,at)
      at+=p.length
    }
    this.recording={race:incoming.race,bytes}
    this.incoming=undefined
    this.events.change()
  }
  // False when there is no connection to send it over.
  send(message:Exclude<ClientMessage,{type:'hello'|'recording'}>){
    if(!this.online || this.ws?.readyState!==WebSocket.OPEN)return false
    if(message.type==='me')Object.assign(this.me,message.name?{name:message.name}:{},message.car?{car:message.car}:{})
    this.ws.send(JSON.stringify(message))
    return true
  }
  upload(race:number,bytes:Uint8Array<ArrayBuffer>,seconds:number){
    this.recording={race,bytes}
    if(!this.online || this.ws?.readyState!==WebSocket.OPEN)return
    this.ws.send(JSON.stringify({type:'recording',race,size:bytes.length,seconds} satisfies ClientMessage))
    for(let i=0;i<bytes.length;i+=limits.part)this.ws.send(bytes.subarray(i,i+limits.part))
  }
  close(){
    this.closed=true
    this.online=false
    clearTimeout(this.retry)
    clearInterval(this.beat)
    try{this.ws?.close()}catch{}
    this.ws=undefined
  }
}
