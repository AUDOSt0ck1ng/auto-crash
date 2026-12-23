import {community,directShare} from './github'
import {discussions,readPost,threadNumber,thumbnail,type Post} from './post'
import {unpackCar,type CarCard} from './carCard'
import {modelIds} from '../game/modelIds'
import {modelCatalog} from './looks'

export function browse(useCar:(card:CarCard)=>void){
  const dialog=document.createElement('dialog')
  dialog.className='exportSummary gallery'
  dialog.setAttribute('aria-labelledby','galleryTitle')
  dialog.innerHTML=`<div class="galleryHead">
      <strong id="galleryTitle">社群車輛卡</strong>
      <a href="${discussions}" target="_blank" rel="noopener noreferrer">GitHub 討論區 ↗</a>
      <button aria-label="關閉" title="關閉">×</button>
    </div>
    <form>
      <label>搜尋作品或貼上討論串網址
        <input type="search" placeholder="名稱、作者、車款或 GitHub 網址">
      </label>
      <select aria-label="車款"><option value="">全部車款</option></select>
      <button class="go">搜尋</button>
    </form>
    <small role="status"></small><div class="works"></div>
    <button hidden>載入更多</button>`
  const [close,,more]=dialog.querySelectorAll('button')
  const form=dialog.querySelector('form')!,input=form.querySelector('input')!,kind=form.querySelector('select')!
  for(const id of modelIds)kind.add(new Option(modelCatalog[id].spec.name,id))
  const status=dialog.querySelector('small')!,list=dialog.querySelector<HTMLElement>('.works')!
  let posts:Post[]=[],cursor='',serial=0
  function draw(){
    list.replaceChildren()
    const q=threadNumber(input.value.trim())?'':input.value.trim().toLowerCase()
    for(const post of posts){
      try{
        const raw=readPost(post.body)
        const {card}=unpackCar(raw)
        const model=modelCatalog[card.model].spec.name
        const by=post.author?.login??'匿名'
        if(kind.value&&card.model!==kind.value||![post.title,card.name,card.author,card.skin.name,by,model].join(' ').toLowerCase().includes(q))continue
        const item=document.createElement('article'),url=discussions+'/'+post.number
        const image=thumbnail(post.body)
        if(image){
          const img=new Image()
          img.src=image
          img.alt='作者提供的作品預覽'
          item.append(img)
        }
        const heading=document.createElement('strong'),detail=document.createElement('p')
        heading.textContent=card.name+' ｜ '+model
        detail.textContent='@'+by+' · '+(raw.description??'')
        const link=document.createElement('a'),save=document.createElement('button')
        link.href=url
        link.target='_blank'
        link.rel='noopener noreferrer'
        link.textContent='原文 ↗'
        save.textContent='預覽車輛卡'
        save.onclick=()=>{
          try{
            useCar(raw)
            dialog.close()
          }catch(error){status.textContent=String(error)}
        }
        item.append(heading,detail,save,link)
        list.append(item)
      }catch{ /* Skip unrelated posts and invalid attachments. */ }
    }
    status.textContent=list.childElementCount?'已載入 '+posts.length+' 篇，符合 '+list.childElementCount+' 件':'沒有符合的作品'+(cursor?'，可載入更多。':'')
  }
  async function load(append=false){
    const id=++serial
    const value=input.value.trim(),number=threadNumber(value)
    if(number)kind.value=''
    if(/^https?:/i.test(value)&&!number){status.textContent='請貼上本專案的 GitHub 討論串網址';return}
    status.textContent='載入中…'
    more.hidden=true
    if(!append){posts=[];cursor='';list.replaceChildren()}
    try{
      const repo=await community(number,cursor)
      if(id!==serial||!dialog.open)return
      if(number){
        if(!repo.discussion)throw Error('找不到討論串')
        unpackCar(readPost(repo.discussion.body))
        posts=[repo.discussion]
      }else{
        posts.push(...repo.discussions.nodes)
        const page=repo.discussions.pageInfo
        cursor=page.hasNextPage?page.endCursor??'':''
      }
      more.hidden=!cursor
      draw()
    }catch(error){if(id===serial)status.textContent=String(error)}
  }
  form.onsubmit=e=>{e.preventDefault();void load()}
  input.oninput=()=>{if(!input.value.includes('://'))draw()}
  kind.onchange=draw
  more.onclick=()=>void load(true)
  close.onclick=()=>dialog.close()
  dialog.onclose=()=>dialog.remove()
  dialog.onkeydown=e=>e.stopPropagation()
  document.body.append(dialog)
  dialog.showModal()
  directShare(dialog,'','','',{onLogin:()=>void load()})
  void load()
}
