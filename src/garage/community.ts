import {readAnimalPost} from './animalPost'
import type {AnimalCard} from './animalCard'
import {readCaster,type CasterText} from '../commentary/casterText'
import {community,directShare} from './github'
import {discussions,readPost,threadNumber,thumbnail,type Post} from './post'
import {unpackCar,type CarCard} from './carCard'
import {modelIds} from '../game/modelIds'
import {modelCatalog} from './looks'

export function browse(useCar:(card:CarCard)=>void){
  gallery({useCar})
}
export function browseCasters(useCaster:(card:CasterText)=>void){
  gallery({useCaster})
}
export function browseAnimals(useAnimal:(card:AnimalCard)=>void){
  gallery({useAnimal})
}
function gallery(options:{useAnimal:(card:AnimalCard)=>void}|{useCar:(card:CarCard)=>void}|{useCaster:(card:CasterText)=>void}){
  const caster='useCaster' in options
  const animal='useAnimal' in options
  const type=caster?'主播卡':animal?'動物卡':'車輛卡'
  function describe(body:string){
    if('useAnimal' in options){
      const card=readAnimalPost(body)
      return {name:card.name+' ｜ 第 '+card.revision+' 版',detail:card.description,keywords:[card.author,card.id],
        model:'',open:()=>options.useAnimal(card)}
    }
    const raw=readPost(body)
    if('useCaster' in options){
      const card=readCaster(raw)
      return {name:card.name,detail:card.persona,keywords:card.gags,model:'',open:()=>options.useCaster(card)}
    }
    const {card}=unpackCar(raw)
    const model=modelCatalog[card.model].spec.name
    return {name:card.name+' ｜ '+model,detail:raw.description??'',keywords:[card.author,card.skin.name],
      model:card.model,open:()=>options.useCar(raw)}
  }
  const dialog=document.createElement('dialog')
  dialog.className='exportSummary gallery'
  dialog.setAttribute('aria-labelledby','galleryTitle')
  dialog.innerHTML=`<div class="galleryHead">
      <strong id="galleryTitle">社群${type}</strong>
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
  if(caster||animal){
    kind.hidden=true
    input.placeholder=animal?'名稱、作者或 GitHub 網址':'名字、人設、台詞或 GitHub 網址'
    form.className='casterSearch'
  }
  for(const id of modelIds)kind.add(new Option(modelCatalog[id].spec.name,id))
  const status=dialog.querySelector('small')!,list=dialog.querySelector<HTMLElement>('.works')!
  let posts:Post[]=[],cursor='',serial=0
  function draw(){
    list.replaceChildren()
    const q=threadNumber(input.value.trim())?'':input.value.trim().toLowerCase()
    for(const post of posts){
      try{
        const work=describe(post.body)
        const by=post.author?.login??'匿名'
        if(kind.value&&work.model!==kind.value||![post.title,work.name,...work.keywords,by,work.detail].join(' ').toLowerCase().includes(q))continue
        const item=document.createElement('article'),url=discussions+'/'+post.number
        const image=!caster&&thumbnail(post.body)
        if(image){
          const img=new Image()
          img.src=image
          img.alt='作者提供的作品預覽'
          item.append(img)
        }
        const heading=document.createElement('strong'),detail=document.createElement('p')
        heading.textContent=work.name
        detail.textContent='@'+by+' · '+work.detail
        const link=document.createElement('a'),save=document.createElement('button')
        link.href=url
        link.target='_blank'
        link.rel='noopener noreferrer'
        link.textContent='原文 ↗'
        save.textContent='預覽'+type
        save.onclick=()=>{
          try{
            work.open()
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
        describe(repo.discussion.body)
        posts=[repo.discussion]
      }else{
        posts.push(...repo.discussions.nodes)
        const page=repo.discussions.pageInfo
        cursor=page.hasNextPage?page.endCursor??'':''
      }
      more.hidden=!cursor
      draw()
    }catch(error){if(id===serial)status.textContent=error instanceof Error?error.message:String(error)}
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
