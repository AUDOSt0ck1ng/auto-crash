import {readAnyPost,type Found} from './anyCard'
import {cardAbout,cardCover,cardPane,type Outcome,type Seat} from './cardPane'
import {community,directShare} from './github'
import {pickFile,readPicked,recognised} from './importCard'
import {ownedCheck} from './keepCard'
import {modelCatalog,type Model} from './looks'
import {discussions,threadNumber,thumbnail,type Post} from './post'
import {modelIds} from '../game/modelIds'

type Kind='car'|'animal'|'caster'
type Options={
  // The kind shown first. Everything when left out.
  type?:Kind,
  // The seat an animal would take.
  seat?:Seat,
  // Something was kept. Return true to close the gallery.
  done?:(outcome:Outcome)=>boolean|void
}
type Work={found:Found,title:string,number?:number,picture?:string,by?:string,words:string}
const kinds:[Kind|'',string][]=[['','全部'],['car','車輛'],['animal','動物'],['caster','主播']]
const labels={car:'車輛',animal:'動物',caster:'主播',skin:'造型'}

// A post that holds no card, or a damaged one, gives nothing. Skins come with their cars.
function read({number,title,body,author}:Post):Work|undefined{
  let found:Found
  try{found=readAnyPost(body)}catch{return}
  if(found.type==='skin')return
  const by=author?.login??'匿名'
  const more=found.type==='caster'?[found.card.persona,...found.card.gags]:[found.card.description,found.type==='car'?found.card.skin.name:'']
  return {found,title,number,by,picture:found.type==='caster'?undefined:thumbnail(body),
    words:[title,found.card.name,cardAbout(found,by),...more].join(' ').toLowerCase()}
}

// Everything people share, and the way in for any file or link.
export function openCommunity({type,seat,done}:Options={}){
  const dialog=document.createElement('dialog')
  dialog.className='gallery'
  dialog.setAttribute('aria-labelledby','galleryTitle')
  dialog.innerHTML=`<div class="galleryHead">
      <strong id="galleryTitle">社群圖鑑</strong>
      <a href="${discussions}" target="_blank" rel="noopener noreferrer">GitHub 討論區 ↗</a>
      <button type="button" class="close" aria-label="關閉" title="關閉">×</button>
    </div>
    <form>
      <input type="search" enterkeyhint="search" placeholder="搜尋，或貼上 GitHub 討論串網址" aria-label="搜尋作品或貼上討論串網址">
      <button type="button" class="importFile">匯入檔案</button>
    </form>
    <div class="workKinds" role="group" aria-label="類型"></div>
    <div class="workModels" role="group" aria-label="車款"></div>
    <small role="status"></small>
    <div class="workBody"><div class="works"></div>
      <section class="workSide" aria-label="預覽"><button type="button" class="closeSide" aria-label="關閉預覽">×</button><p class="paneNote good" hidden></p><div class="cardPane"></div></section>
    </div>`
  const el=<E extends HTMLElement>(selector:string)=>dialog.querySelector<E>(selector)!
  const input=el<HTMLInputElement>('input'),status=el('[role=status]'),list=el('.works'),side=el('.workSide'),heard=el('.workSide > .paneNote')
  const narrow=matchMedia('(max-width:560px)')
  const more=document.createElement('button')
  more.type='button'
  more.className='moreWorks'
  more.textContent='載入更多'
  let kind:Kind|''=type??'',model:Model|''='',works:Work[]=[],cursor='',serial=0,picked:Work|undefined
  let stop:(()=>void)|undefined,owned:(found:Found)=>boolean=()=>false
  const fresh=new Set<Found>()
  const has=(found:Found)=>fresh.has(found)||owned(found)

  function pick(work?:Work){
    stop?.()
    stop=undefined
    picked=work
    side.classList.toggle('empty',!work)
    for(const tile of list.querySelectorAll<HTMLElement>('.workTile'))
      tile.setAttribute('aria-pressed',String(!!work&&tile.dataset.number===String(work.number)))
    heard.hidden=!work||!!work.number
    if(!work){
      const hint=document.createElement('p')
      hint.className='sideHint'
      hint.textContent='點一張卡看看'
      el('.workSide .cardPane').replaceChildren(hint)
      return
    }
    heard.textContent=recognised(work.found)
    stop=cardPane(el('.workSide .cardPane'),work.found,{picture:work.picture,by:work.by,seat,owned:has(work.found),
      link:work.number?discussions+'/'+work.number:undefined,
      done(outcome){
        fresh.add(work.found)
        if(done?.(outcome)){dialog.close();return}
        draw()
        if(picked===work)pick(work)
      }})
  }
  const wanted=()=>{
    const text=threadNumber(input.value.trim())?'':input.value.trim().toLowerCase()
    return works.filter(({found,words})=>(!kind||found.type===kind)&&(!model||found.type==='car'&&found.card.model===model)&&words.includes(text))
  }
  function tile(work:Work){
    const button=document.createElement('button'),tag=document.createElement('span'),name=document.createElement('strong'),about=document.createElement('small')
    button.type='button'
    button.className='workTile'
    button.dataset.number=String(work.number)
    button.setAttribute('aria-pressed',String(work===picked))
    tag.className='workTag'
    tag.textContent=labels[work.found.type]
    name.textContent=work.found.card.name
    about.textContent=cardAbout(work.found,work.by)
    button.append(cardCover(work.found,work.picture),tag,name,about)
    if(has(work.found)){
      const own=document.createElement('small')
      own.className='workOwned'
      own.textContent='✓ 已收藏'
      button.append(own)
    }
    button.onclick=()=>{
      pick(work)
      if(narrow.matches)el('.closeSide').focus()
    }
    return button
  }
  function draw(){
    el('.workKinds').querySelectorAll('button').forEach((button,i)=>button.setAttribute('aria-pressed',String(kinds[i][0]===kind)))
    const models=el('.workModels')
    models.hidden=kind!=='car'
    models.querySelectorAll('button').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.model===model)))
    const shown=wanted()
    list.replaceChildren(...shown.map(tile))
    if(!shown.length){
      const none=document.createElement('p')
      none.className='noWorks'
      none.textContent=more.disabled?'載入中…':'沒有符合的作品'
      list.append(none)
    }
    if(cursor)list.append(more)
    status.textContent=more.disabled?'載入中…':shown.length+' 件'
    return shown
  }
  // The preview follows the list, unless it shows something that is still there.
  function filter(){
    const shown=draw()
    if(picked&&(shown.includes(picked)||!picked.number))return
    pick(narrow.matches?undefined:shown[0])
  }
  async function load(append=false){
    const value=input.value.trim(),number=threadNumber(value)
    if(/^https?:/i.test(value)&&!number){status.textContent='請貼上本專案的 GitHub 討論串網址';return}
    const id=++serial
    status.textContent='載入中…'
    more.disabled=true
    if(!append){
      works=[]
      cursor=''
      list.replaceChildren()
      pick()
    }
    if(number)kind=model=''
    try{
      const found=await community(number,cursor)
      if(id!==serial||!dialog.open)return
      if(number){
        if(!found.discussion)throw Error('找不到討論串')
        const work=read(found.discussion)
        if(!work)throw Error('這篇討論沒有可以匯入的卡片')
        works=[work]
      }else{
        // Posts move between pages while people write.
        const known=new Set(works.map(work=>work.number))
        works.push(...found.discussions.nodes.flatMap(post=>known.has(post.number)?[]:read(post)??[]))
        const page=found.discussions.pageInfo
        cursor=page.hasNextPage?page.endCursor??'':''
      }
      more.disabled=false
      if(number){
        draw()
        pick(works[0])
      }else filter()
    }catch(error){
      if(id!==serial||!dialog.open)return
      more.disabled=false
      status.textContent=error instanceof Error?error.message:String(error)
    }
  }
  for(const [value,label] of kinds){
    const button=document.createElement('button')
    button.type='button'
    button.textContent=label
    button.onclick=()=>{kind=value;model='';filter()}
    el('.workKinds').append(button)
  }
  for(const id of ['',...modelIds] as const){
    const button=document.createElement('button')
    button.type='button'
    button.dataset.model=id
    button.textContent=id?modelCatalog[id].spec.name:'全部車款'
    button.onclick=()=>{model=id;filter()}
    el('.workModels').append(button)
  }
  el('form').onsubmit=e=>{e.preventDefault();void load()}
  input.oninput=()=>{if(!input.value.includes('://'))filter()}
  // A pasted link needs no Enter.
  input.onpaste=()=>setTimeout(()=>{if(threadNumber(input.value.trim()))void load()})
  more.onclick=()=>void load(true)
  el('.importFile').onclick=async()=>{
    const file=await pickFile()
    if(!file)return
    try{
      const found=await readPicked(file)
      if(dialog.open)pick({found,title:'',words:''})
    }catch(error){status.textContent=error instanceof Error?error.message:String(error)}
  }
  el('.closeSide').onclick=()=>{
    const from=picked?.number
    pick()
    list.querySelector<HTMLElement>(`[data-number="${from}"]`)?.focus()
  }
  el('.close').onclick=()=>dialog.close()
  dialog.onkeydown=e=>{
    e.stopPropagation()
    // On a phone the preview lies on top, so Escape closes that first.
    if(e.key!=='Escape'||!narrow.matches||!picked)return
    e.preventDefault()
    el('.closeSide').click()
  }
  dialog.onclose=()=>{
    serial++
    stop?.()
    dialog.remove()
  }
  document.body.append(dialog)
  dialog.showModal()
  directShare(dialog,'','','',{onLogin:()=>void load()})
  void load()
  const mark=(check:(found:Found)=>boolean)=>{
    owned=check
    if(!dialog.open||!works.length)return
    draw()
    if(picked&&has(picked.found))pick(picked)
  }
  // Asking about casters can take a while, so the rest does not wait for it.
  void ownedCheck(false).then(mark).then(()=>ownedCheck()).then(mark)
}
