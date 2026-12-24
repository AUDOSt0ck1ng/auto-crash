import {DurableObject} from 'cloudflare:workers'
import {ruleset} from '../src/game/race.ts'
import {codeLength,codeLetters,limits,protocolVersion,readCode,readMessage,RoomError,type ErrorCode,type ServerMessage} from '../src/room/protocol.ts'
import {act,createRoom,disconnect,join,nextWake,tick,uploaded,view,type Context,type Room} from '../src/room/room.ts'

// Carries messages between browsers and the rules in src/room/room.ts, and keeps the room while it sleeps.
type Env={ROOMS:DurableObjectNamespace<RoomServer>}

const number=()=>crypto.getRandomValues(new Uint32Array(1))[0]
const newCode=()=>Array.from({length:codeLength},()=>codeLetters[number()%codeLetters.length]).join('')
// Errors a browser must not answer by connecting again. The socket closes after them.
const final:ErrorCode[]=['no-room','full','kicked','outdated','name','replaced','too-many']

export default {
  async fetch(request,env){
    const {pathname,host}=new URL(request.url),origin=request.headers.get('Origin')
    const none=()=>new Response('Not found',{status:404})
    if(!pathname.startsWith('/api/rooms'))return none()
    // Other websites must not open rooms or join them in a visitor's name.
    if(origin!==null && (!URL.canParse(origin) || new URL(origin).host!==host))return new Response('Forbidden',{status:403})
    if(pathname==='/api/rooms'){
      if(request.method!=='POST')return none()
      for(let i=0;i<8;i++){
        const code=newCode()
        if(await env.ROOMS.getByName(code).create(code))return Response.json({code})
      }
      return new Response('Try again',{status:503})
    }
    const code=readCode(pathname.slice('/api/rooms/'.length))
    if(!code || request.headers.get('Upgrade')!=='websocket')return none()
    return env.ROOMS.getByName(code).fetch(request)
  }
} satisfies ExportedHandler<Env>

// What a sleeping room remembers about a connection: when it opened, and whose it is once they have said hello.
type Tag={at:number,id?:string}
type Upload={id:string,race:number,size:number,seconds:number,got:number,parts:number}
type Recording={race:number,size:number,seconds:number,parts:number}

export class RoomServer extends DurableObject<Env>{
  private room?:Room
  // The room as it was last stored and shown.
  private saved:string
  private wake?:number
  private upload?:Upload
  private readonly budgets=new Map<WebSocket,{left:number,at:number}>()
  constructor(ctx:DurableObjectState,env:Env){
    super(ctx,env)
    this.saved=ctx.storage.kv.get<string>('room')??''
    if(this.saved)this.room=JSON.parse(this.saved)
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping','pong'))
  }
  private context():Context{return {now:Date.now(),random:number,secret:()=>crypto.randomUUID()}}
  private send(ws:WebSocket,message:ServerMessage){
    try{ws.send(JSON.stringify(message))}catch{}
  }
  private refuse(ws:WebSocket,code:ErrorCode){
    this.send(ws,{type:'error',code})
    if(final.includes(code))this.close(ws,code)
  }
  private close(ws:WebSocket,reason:string){
    this.tag(ws,{at:0})
    try{ws.close(4000,reason)}catch{}
  }
  private tag(ws:WebSocket,tag:Tag){
    try{ws.serializeAttachment(tag)}catch{}
  }
  private tagOf(ws:WebSocket){return (ws.deserializeAttachment()??{at:0}) as Tag}
  private open(id?:string){
    return this.ctx.getWebSockets().filter(ws=>ws.readyState===WebSocket.OPEN && (id===undefined || this.tagOf(ws).id===id))
  }

  async create(code:string){
    await this.catchUp()
    if(this.room)return false
    this.room=createRoom(code,Date.now())
    await this.commit()
    return true
  }
  async fetch(){
    await this.catchUp()
    const {0:client,1:server}=new WebSocketPair(),now=Date.now()
    this.ctx.acceptWebSocket(server)
    this.tag(server,{at:now})
    // A room that does not exist says so to the first message: a socket closed before it is handed over never tells.
    // Connections that never say who they are must not pile up.
    const strangers=this.open().filter(ws=>!this.tagOf(ws).id)
    for(const ws of strangers.slice(0,-limits.members))this.refuse(ws,'too-many')
    return new Response(null,{status:101,webSocket:client})
  }
  async webSocketMessage(ws:WebSocket,data:string|ArrayBuffer){
    if(!this.afford(ws))return this.refuse(ws,'too-many')
    await this.catchUp()
    if(!this.room)return this.refuse(ws,'no-room')
    try{
      if(typeof data==='string')this.read(ws,data)
      else this.receive(ws,data)
    }catch(error){
      // The rules throw before they change anything. Whatever else went wrong, go back to the stored room.
      this.room=JSON.parse(this.saved)
      this.refuse(ws,error instanceof RoomError?error.code:'bad-message')
      if(!(error instanceof RoomError))console.error('Room message failed',error instanceof Error?error.name:'')
    }
    await this.commit()
  }
  async webSocketClose(ws:WebSocket){
    this.budgets.delete(ws)
    try{ws.close()}catch{}
    this.tag(ws,{at:0})
    await this.catchUp()
  }
  async webSocketError(ws:WebSocket){await this.webSocketClose(ws)}
  async alarm(){
    this.wake=undefined
    await this.catchUp()
    // Nothing may have changed, but the next wake still has to be set.
    await this.commit()
  }

  // Enough for a whole recording at once and for quick clicking, but not for a flood.
  private afford(ws:WebSocket){
    const now=Date.now(),{left,at}=this.budgets.get(ws)??{left:60,at:now}
    const budget={left:Math.min(60,left+(now-at)/100)-1,at:now}
    this.budgets.set(ws,budget)
    return budget.left>=0
  }
  // Whatever happened while nobody was looking: lost connections first, then the clock.
  private async catchUp(){
    const {room}=this
    if(!room)return
    const now=Date.now()
    for(const ws of this.open()){
      const seen=Math.max(this.tagOf(ws).at,this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime()??0)
      if(now-seen>limits.silent)this.close(ws,'silent')
    }
    for(const {id,online} of room.members)if(online && !this.open(id).length)disconnect(room,id,now)
    if(tick(room,this.context())){
      for(const ws of this.open())this.refuse(ws,'no-room')
      this.room=undefined
      this.saved=''
      this.wake=undefined
      this.upload=undefined
      await this.ctx.storage.deleteAll()
      return
    }
    await this.commit()
  }
  private read(ws:WebSocket,text:string){
    const room=this.room!,message=readMessage(text),{id}=this.tagOf(ws),context=this.context()
    if(message.type==='hello'){
      if(id)throw new RoomError('bad-message')
      if(message.version!==protocolVersion || message.ruleset!==ruleset)throw new RoomError('outdated')
      const member=join(room,message,context)
      // The newest window has the seat.
      for(const other of this.open(member.id))this.refuse(other,'replaced')
      this.tag(ws,{at:context.now,id:member.id})
      this.send(ws,{type:'welcome',id:member.id,token:member.token})
      // Taking over from another window changes nothing in the room, so nobody else would be told.
      this.send(ws,view(room,member.id,context.now))
      for(const other of new Set([...room.members.map(m=>m.id),...room.race?.seats??[]])){
        const look=other && this.ctx.storage.kv.get<string>('look:'+other)
        if(look)try{ws.send(look)}catch{}
      }
      if(room.race && room.race.id!==message.have)this.sendRecording([ws])
      return
    }
    if(!id)throw new RoomError('bad-message')
    if(message.type==='recording'){
      const {race}=room
      if(race?.phase!=='making' || race.host!==id || race.id!==message.race)throw new RoomError('upload')
      this.dropRecording()
      this.upload={id,race:message.race,size:message.size,seconds:message.seconds,got:0,parts:0}
      return
    }
    act(room,id,message,context)
    if(message.type==='look'){
      const {look:rev}=room.members.find(m=>m.id===id)!
      const text=JSON.stringify({type:'look',id,rev,look:message.look} satisfies ServerMessage)
      this.ctx.storage.kv.put('look:'+id,text)
      for(const other of this.open())if(other!==ws && this.tagOf(other).id)try{other.send(text)}catch{}
    }
    if(message.type==='start')this.dropRecording()
    if(message.type==='kick')for(const other of this.open(message.id))this.refuse(other,'kicked')
    if(message.type==='leave')this.close(ws,'left')
  }
  // The next piece of a recording. It is stored as it comes and passed on once it is whole.
  private receive(ws:WebSocket,data:ArrayBuffer){
    const {upload}=this,{kv}=this.ctx.storage,{id}=this.tagOf(ws)
    if(!upload || upload.id!==id)throw new RoomError('upload')
    upload.got+=data.byteLength
    if(!data.byteLength || data.byteLength>limits.part || upload.got>upload.size){
      this.upload=undefined
      throw new RoomError('upload')
    }
    kv.put(`part:${upload.parts++}`,data)
    if(upload.got<upload.size)return
    this.upload=undefined
    const {race,size,seconds,parts}=upload
    uploaded(this.room!,id!,race,seconds,Date.now())
    kv.put('recording',{race,size,seconds,parts} satisfies Recording)
    this.sendRecording(this.open().filter(other=>other!==ws && this.tagOf(other).id))
  }
  private sendRecording(to:WebSocket[]){
    const {kv}=this.ctx.storage,recording=kv.get<Recording>('recording')
    if(!recording || recording.race!==this.room?.race?.id)return
    const {parts,...head}=recording
    for(const ws of to)this.send(ws,{type:'recording',...head})
    for(let i=0;i<parts;i++){
      const part=kv.get<ArrayBuffer>(`part:${i}`)!
      for(const ws of to)try{ws.send(part)}catch{}
    }
  }
  private dropRecording(){
    const {kv}=this.ctx.storage
    this.upload=undefined
    for(const [key] of [...kv.list({prefix:'part:'})])kv.delete(key)
    kv.delete('recording')
  }
  // Store the room, show everybody their view of it, and set the alarm for what comes next.
  private async commit(){
    const {room}=this,{storage}=this.ctx
    if(!room)return
    const text=JSON.stringify(room)
    if(text!==this.saved){
      const before:Room|undefined=this.saved?JSON.parse(this.saved):undefined
      storage.kv.put('room',text)
      this.saved=text
      if(before?.race && !room.race)this.dropRecording()
      const keep=new Set([...room.members,...room.former].map(m=>'look:'+m.id).concat((room.race?.seats??[]).map(id=>'look:'+id)))
      for(const {id} of [...before?.members??[],...before?.former??[]])if(!keep.has('look:'+id))storage.kv.delete('look:'+id)
      for(const id of before?.race?.seats??[])if(id && !keep.has('look:'+id))storage.kv.delete('look:'+id)
      const now=Date.now()
      for(const ws of this.open()){
        const {id}=this.tagOf(ws)
        if(id && room.members.some(m=>m.id===id))this.send(ws,view(room,id,now))
      }
    }
    const wake=nextWake(room)
    if(wake===this.wake)return
    this.wake=wake
    if(wake===undefined)await storage.deleteAlarm()
    else await storage.setAlarm(wake)
  }
}
