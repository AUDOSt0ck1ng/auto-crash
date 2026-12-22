import {modelLooks,skins,findSkin,problems,type Skin,type Model} from './looks.ts'

export type SkinCard=Skin & {version:1,revision:number,downloadUrl?:string,sourceUrl?:string}
export type SkinRef=Pick<SkinCard,'id'|'model'|'name'|'author'|'revision'|'downloadUrl'|'sourceUrl'>
const storage='auto-crash.skinCards'
const library:SkinCard[]=[]

function link(value:unknown,host:string){
  if(value===undefined||value==='')return undefined
  if(typeof value!=='string'||value.length>512)throw Error('網址格式錯誤')
  const url=new URL(value)
  if(url.origin!=='https://'+host||url.username||url.password||url.search||url.hash||
    (host==='raw.githubusercontent.com'&&!/^\/[^/]+\/[^/]+\/[^/]+\/.+\.json$/i.test(url.pathname)))
    throw Error('請提供 https://'+host+' 的公開網址')
  return url.href
}
export function skinRef(raw:unknown):SkinRef{
  if(!raw||typeof raw!=='object')throw Error('缺少造型資訊')
  const {id,model,name,author='',revision,downloadUrl,sourceUrl}=raw as SkinRef
  if(typeof id!=='string'||!/^[a-z0-9-]{1,64}$/.test(id)||typeof model!=='string'||!Object.hasOwn(modelLooks,model)||
    typeof name!=='string'||!name.trim()||name.length>40||typeof author!=='string'||author.length>40||
    !Number.isSafeInteger(revision)||revision<1)throw Error('造型卡資料或版本無效')
  return {id,model,name:name.trim(),author:author.trim(),revision,
    downloadUrl:link(downloadUrl,'raw.githubusercontent.com'),sourceUrl:link(sourceUrl,'github.com')}
}
export function parseSkinCard(raw:unknown):SkinCard{
  const ref=skinRef(raw)
  const {version,description='',body,paintable,defaults}=raw as SkinCard
  if(version!==1||typeof description!=='string'||description.length>200||
    typeof body!=='string'||!Object.hasOwn(modelLooks,body)||!Array.isArray(paintable)||
    !defaults||typeof defaults!=='object'||Array.isArray(defaults))throw Error('造型卡格式錯誤')
  const zones=modelLooks[body].paintable
  if(paintable.length!==zones.length||!zones.every(z=>paintable.includes(z)&&typeof defaults[z]==='string'))
    throw Error('可塗裝區域須符合車身')
  const card:SkinCard={...ref,version,description:description.trim(),body,paintable:[...zones],defaults:{...defaults}}
  const issue=problems([card])[0]
  if(issue)throw Error(issue)
  return card
}
export function installed(id:string){
  return library.find(s=>s.id===id)
}
export function installSkin(card:SkinCard,persist=true){
  const existing=findSkin(card.id)
  if(existing){
    if(JSON.stringify(existing)===JSON.stringify(card))return
    throw Error('已有同 ID 的不同造型，請使用其他 ID')
  }
  if(persist)localStorage.setItem(storage,JSON.stringify([...library,card]))
  library.push(card)
  skins.push(card)
}
export function restoreSkins(){
  try{
    const data=JSON.parse(localStorage.getItem(storage)??'[]')
    if(Array.isArray(data))for(const raw of data){
      try{installSkin(parseSkinCard(raw),false)}catch{ /* Skip invalid entries independently. */ }
    }
  }catch{ /* Built-in skins remain available. */ }
}
export async function downloadSkin(url:string,model?:Model){
  const address=link(url,'raw.githubusercontent.com')
  if(!address)throw Error('請輸入 GitHub Raw 網址')
  const res=await fetch(address,{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(12000)})
  if(!res.ok||!res.body)throw Error('下載失敗，請確認網址與檔案權限')
  const reader=res.body.getReader(),bytes=new Uint8Array(16384)
  let length=0
  for(;;){
    const {done,value}=await reader.read()
    if(done)break
    if(length+value.length>bytes.length){await reader.cancel();throw Error('造型卡上限為 16 KB')}
    bytes.set(value,length)
    length+=value.length
  }
  const card=parseSkinCard(JSON.parse(new TextDecoder().decode(bytes.subarray(0,length))))
  if(model!==undefined&&card.model!==model)throw Error('造型與車款不符')
  return {...card,downloadUrl:address}
}
