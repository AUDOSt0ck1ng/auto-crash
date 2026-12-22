// A small ZIP reader and writer, shared by the page and the dev server. A race exported with its
// commentary is one .zip: record.json and the commentary folder. Files are written stored (mp3 does
// not compress); reading also accepts deflate, so a pack re-zipped by another tool still loads.
export type Entry={name:string,data:Uint8Array}

const table=new Uint32Array(256).map((_,n)=>{
  let c=n
  for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1
  return c
})
export function crc32(data:Uint8Array){
  let c=0xffffffff
  for(const byte of data)c=table[(c^byte)&0xff]^(c>>>8)
  return (c^0xffffffff)>>>0
}

export function zip(entries:Entry[]):Uint8Array<ArrayBuffer>{
  const encoder=new TextEncoder()
  const locals:Uint8Array[]=[],centrals:Uint8Array[]=[]
  let offset=0
  for(const {name,data} of entries){
    const path=encoder.encode(name),crc=crc32(data)
    // Bit 11: the name is UTF-8. Time and date are left at zero.
    const local=new Uint8Array(30+path.length),l=new DataView(local.buffer)
    l.setUint32(0,0x04034b50,true);l.setUint16(4,20,true);l.setUint16(6,0x800,true)
    l.setUint32(14,crc,true);l.setUint32(18,data.length,true);l.setUint32(22,data.length,true);l.setUint16(26,path.length,true)
    local.set(path,30)
    const central=new Uint8Array(46+path.length),c=new DataView(central.buffer)
    c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(8,0x800,true)
    c.setUint32(16,crc,true);c.setUint32(20,data.length,true);c.setUint32(24,data.length,true);c.setUint16(28,path.length,true)
    c.setUint32(42,offset,true)
    central.set(path,46)
    locals.push(local,data)
    centrals.push(central)
    offset+=local.length+data.length
  }
  const size=centrals.reduce((n,c)=>n+c.length,0)
  const end=new Uint8Array(22),e=new DataView(end.buffer)
  e.setUint32(0,0x06054b50,true);e.setUint16(8,entries.length,true);e.setUint16(10,entries.length,true)
  e.setUint32(12,size,true);e.setUint32(16,offset,true)
  const out=new Uint8Array(offset+size+22)
  let at=0
  for(const part of [...locals,...centrals,end]){out.set(part,at);at+=part.length}
  return out
}

async function inflate(data:Uint8Array){
  const stream=new Blob([data as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

// Reads every file (folders are skipped) through the central directory. limit caps the unpacked size.
export async function unzip(bytes:Uint8Array,limit=Infinity):Promise<Entry[]>{
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  let end=-1
  for(let i=bytes.length-22;i>=Math.max(0,bytes.length-22-0xffff);i--)if(view.getUint32(i,true)===0x06054b50){end=i;break}
  if(end<0)throw Error('不是 zip 檔')
  const count=view.getUint16(end+10,true)
  let at=view.getUint32(end+16,true),total=0
  const decoder=new TextDecoder()
  const entries:Entry[]=[]
  for(let n=0;n<count;n++){
    if(at+46>bytes.length || view.getUint32(at,true)!==0x02014b50)throw Error('zip 檔已損壞')
    const flags=view.getUint16(at+8,true),method=view.getUint16(at+10,true),crc=view.getUint32(at+16,true)
    const packed=view.getUint32(at+20,true),size=view.getUint32(at+24,true)
    const nameLength=view.getUint16(at+28,true),extra=view.getUint16(at+30,true),comment=view.getUint16(at+32,true)
    const local=view.getUint32(at+42,true)
    const name=decoder.decode(bytes.subarray(at+46,at+46+nameLength))
    at+=46+nameLength+extra+comment
    if(name.endsWith('/'))continue
    if(flags&1)throw Error('不支援加密的 zip')
    if(method!==0 && method!==8)throw Error('不支援的 zip 壓縮方式')
    if((total+=size)>limit)throw Error('zip 檔太大')
    if(local+30>bytes.length || view.getUint32(local,true)!==0x04034b50)throw Error('zip 檔已損壞')
    const start=local+30+view.getUint16(local+26,true)+view.getUint16(local+28,true)
    if(start+packed>bytes.length)throw Error('zip 檔已損壞')
    const raw=bytes.subarray(start,start+packed)
    const data=method?await inflate(raw):raw.slice()
    if(data.length!==size || crc32(data)!==crc)throw Error(`zip 檔已損壞：${name}`)
    entries.push({name,data})
  }
  return entries
}
