import type {Page,Post} from './post'
import {publicPost,publicPosts,type Category} from './publicPosts'
import {localServer} from '../ui/localServer'
type Session={token:string,userId:string,login:string,expires:number,repositoryId:string,categories:Category[]}
let session:Session|undefined

async function graphql(token:string,query:string,variables:object,signal:AbortSignal,allowMissing=false){
  const response=await fetch('https://api.github.com/graphql',{
    method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    body:JSON.stringify({query,variables}),credentials:'omit',redirect:'error',
    signal:AbortSignal.any([signal,AbortSignal.timeout(20000)])
  })
  if(response.status===401)session=undefined
  const result=await response.json()
  if(allowMissing&&response.ok&&result.data?.repository?.discussion===null&&result.errors?.length&&
    result.errors.every((e:{type:string,path:string[]})=>e.type==='NOT_FOUND'&&e.path?.join('.')==='repository.discussion'))return result.data
  if(!response.ok||result.errors?.length)throw Error('GitHub 無法完成請求，請確認帳號及討論區權限。')
  return result.data
}

async function device(code:string,signal:AbortSignal){
  const res=await fetch('/api/github/device',{method:'POST',headers:{'X-Device-Code':code},
    signal,redirect:'error',cache:'no-store'})
  if(!res.ok||!res.headers.get('content-type')?.includes('application/json'))
    throw Error('登入服務無法使用。請使用 dev、preview 或改用手動分享。')
  return res.json()
}

export async function community(number?:number,after=''):Promise<{
  discussions:Page,discussion:Post|null,discussionCategories:{nodes:Category[]}
}>{
  const signal=AbortSignal.timeout(20000)
  if(session&&session.expires>Date.now()){
    const fields='number title body author{login}'
    const selection=number?'discussion(number:$number){'+fields+'}':
      'discussions(first:12,after:$after,orderBy:{field:UPDATED_AT,direction:DESC}){nodes{'+fields+'} pageInfo{hasNextPage endCursor}}'
    const query='query('+(number?'$number:Int!':'$after:String')+'){repository(owner:"AUDOSt0ck1ng",name:"auto-crash"){discussionCategories(first:25){nodes{id name slug}} '+selection+'}}'
    return (await graphql(session.token,query,number?{number}:{after:after||null},signal)).repository
  }
  // A cursor of digits is a page of the public list, which only the code below hands out.
  if(!/^\d+$/.test(after)){
    const res=await fetch('/api/github/community?'+(number?'number='+number:'after='+encodeURIComponent(after)),
      {headers:{'X-Auto-Crash':'community'},signal}).catch(()=>undefined)
    if(res?.ok&&res.headers.get('content-type')?.includes('application/json'))return res.json()
  }
  // The public site, or no gh on this computer.
  const none={nodes:[],pageInfo:{hasNextPage:false,endCursor:null}}
  if(number)return {discussions:none,discussion:await publicPost(number,signal),discussionCategories:{nodes:[]}}
  const page=Number(after)||1,{posts,categories,more}=await publicPosts(page,signal)
  return {discussions:{nodes:posts,pageInfo:{hasNextPage:more,endCursor:String(page+1)}},
    discussion:null,discussionCategories:{nodes:categories}}
}
export function directShare(dialog:HTMLDialogElement,title:string,body:string,category:string,options:{cardId:string}|{onLogin:()=>void}){
  const onLogin='onLogin' in options?options.onLogin:undefined
  const key='cardId' in options?'auto-crash.publication.'+options.cardId:''
  type Publication={userId:string,number:number,id:string}
  function previous():Publication|undefined{
    const raw=key&&localStorage.getItem(key)
    if(!raw)return
    const record=JSON.parse(raw)
    if(!record?.userId||!record.id||!Number.isInteger(record.number))throw Error('無法讀取發布紀錄')
    return record
  }
  const panel=document.createElement('section')
  panel.innerHTML=`<hr><strong>遊戲內直接發布</strong>
    <p role="status"></p>
    <a hidden href="https://github.com/login/device" target="_blank" rel="noopener noreferrer">前往 GitHub 授權 ↗</a>
    <button class="githubAction"></button> <button hidden>登出遊戲帳號</button>`
  if(onLogin){
    panel.querySelector('hr')!.remove()
    panel.querySelector('strong')!.remove()
    panel.setAttribute('aria-label','GitHub 帳號')
  }
  if(onLogin)dialog.append(panel)
  else{
    panel.querySelector('hr')!.remove()
    panel.querySelector('.githubAction')!.classList.add('go')
    dialog.querySelector('.shareTools')!.prepend(panel)
  }
  // Signing in goes through the owner's computer. Elsewhere posts are copied by hand.
  panel.style.display='none'
  void localServer().then(here=>{panel.style.display=here?'':'none'})
  const status=panel.querySelector('p')!,link=panel.querySelector('a')!
  const [action,logout]=panel.querySelectorAll('button')
  const controller=new AbortController(),signal=controller.signal
  dialog.addEventListener('close',()=>controller.abort(),{once:true})
  const target=()=>session?.categories.find(c=>c.name===category)??session?.categories.find(c=>c.slug==='show-and-tell')
  function ready(message=''){
    logout.disabled=false
    if(session&&Date.now()>=session.expires)session=undefined
    let post:Publication|undefined
    try{post=previous()}catch{status.textContent='無法讀取發布紀錄，已暫停發布。';action.disabled=true;return}
    const blocked=session&&post&&post.userId!==session.userId
    status.textContent=message||(blocked?'請改用原發布帳號更新這張卡片。':session&&post?
      '將更新原討論串 #'+post.number+' 的標題與內文，保留留言。':'')||(onLogin
      ?session?'@'+session.login+' · 已登入':'GitHub 帳號'
      :session?'以 @'+session.login+' · 發布至 '+target()?.name:'登入授權後仍需確認才會發文。')
    link.hidden=true
    logout.hidden=!session
    action.hidden=!!onLogin&&!!session
    action.disabled=!!blocked
    action.textContent=session?post?'確認更新原文':'確認公開發布':'使用 GitHub 登入'
    action.onclick=session?publish:login
  }
  logout.onclick=()=>{session=undefined;ready()}
  async function login(){
    action.disabled=true
    status.textContent='正在取得登入碼…'
    try{
      const start=await device('start',signal)
      if(!start.device_code||!start.user_code)throw Error('無法取得登入碼，請稍後重試。')
      link.hidden=false
      status.textContent='請在 GitHub 輸入 '+start.user_code+'，授權後回到這裡。請勿分享登入碼。'
      let seconds=start.interval||5
      const end=Date.now()+start.expires_in*1000
      while(Date.now()<end){
        await new Promise(resolve=>setTimeout(resolve,seconds*1000))
        signal.throwIfAborted()
        const result=await device(start.device_code,signal)
        if(result.error==='authorization_pending')continue
        if(result.error==='slow_down'){seconds+=5;continue}
        if(!result.access_token)throw Error('授權已取消或過期，可重新登入。')
        const token=result.access_token
        const {viewer,repository}=await graphql(token,`query {
          viewer { id login }
          repository(owner:"AUDOSt0ck1ng",name:"auto-crash"){
            id discussionCategories(first:25){nodes{id name slug}}
          }
        }`,{},signal)
        if(!repository?.id)throw Error('找不到討論區。')
        signal.throwIfAborted()
        session={token,userId:viewer.id,login:viewer.login,expires:Date.now()+(result.expires_in||28800)*1000,
          repositoryId:repository.id,categories:repository.discussionCategories.nodes}
        ready()
        onLogin?.()
        return
      }
      throw Error('登入碼已過期，請重新登入。')
    }catch(error){if(!signal.aborted)ready(error instanceof Error?error.message:'登入失敗')}
  }
  async function publish(){
    if(!session||session.expires<=Date.now()){ready('請重新登入。');return}
    if(onLogin)return
    const {token,repositoryId,userId}=session
    const categoryId=target()?.id
    if(!categoryId){ready('找不到對應的討論分類');return}
    action.disabled=logout.disabled=true
    status.textContent='正在發布，請勿重複送出。'
    try{
      const post=previous()
      let original=false
      if(post){
        if(post.userId!==userId){ready();return}
        const {repository}=await graphql(token,`query Original($number:Int!){
          repository(owner:"AUDOSt0ck1ng",name:"auto-crash"){
            id discussion(number:$number){id viewerDidAuthor viewerCanUpdate}
          }
        }`,{number:post.number},signal,true)
        if(repository?.id!==repositoryId)throw Error()
        const discussion=repository.discussion
        if(discussion===null){
          if(action.dataset.repost!==post.id){
            ready('找不到原討論串 #'+post.number+'。請確認原文已刪除，再重新發布。')
            action.dataset.repost=post.id
            action.textContent='確認重新發布'
            return
          }
        }else{
          if(discussion?.id!==post.id||!discussion.viewerDidAuthor||!discussion.viewerCanUpdate){
            ready('無法編輯原文，請檢查帳號與權限。')
            return
          }
          original=true
        }
      }
      const result=original&&post
        ?await graphql(token,`mutation Update($input:UpdateDiscussionInput!){
          updateDiscussion(input:$input){discussion{id number url}}
        }`,{input:{discussionId:post.id,title,body}},signal)
        :await graphql(token,`mutation Share($input:CreateDiscussionInput!){
          createDiscussion(input:$input){discussion{id number url}}
        }`,{input:{repositoryId,categoryId,title,body}},signal)
      const published=(result.updateDiscussion??result.createDiscussion).discussion
      localStorage.setItem(key,JSON.stringify({userId,id:published.id,number:published.number}))
      link.href=published.url
      link.textContent='查看已發布的作品 ↗'
      link.hidden=false
      status.textContent=(original?'更新成功':'發布成功')+(category==='主播卡分享'?'。':'。可到討論串留言附上車輛照片。')
      if(!original)try{
        const {repository}=await graphql(token,'query TagId($name:String!){repository(owner:"AUDOSt0ck1ng",name:"auto-crash"){label(name:$name){id}}}',{name:category},signal)
        if(repository.label)await graphql(token,'mutation Tag($tag:AddLabelsToLabelableInput!){addLabelsToLabelable(input:$tag){clientMutationId}}',
          {tag:{labelableId:published.id,labelIds:[repository.label.id]}},signal)
      }catch{status.textContent+=' 無法加上標籤。'}
      action.textContent='複製分享連結'
      action.onclick=async()=>{
        try{await navigator.clipboard.writeText(link.href);status.textContent='已複製分享連結'}
        catch{status.textContent=link.href}
      }
      action.disabled=logout.disabled=false
      logout.onclick=()=>{session=undefined;logout.hidden=true}
    }catch{
      logout.disabled=false
      ready()
      status.textContent+=' 未確認發布成功，請先查看討論區，避免重複發文。'
    }
  }
  ready()
}
