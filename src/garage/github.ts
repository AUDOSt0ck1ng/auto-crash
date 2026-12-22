type Session={token:string,login:string,expires:number,repositoryId:string,categoryId:string}
let session:Session|undefined

async function graphql(token:string,query:string,variables:object,signal:AbortSignal){
  const response=await fetch('https://api.github.com/graphql',{
    method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    body:JSON.stringify({query,variables}),credentials:'omit',redirect:'error',
    signal:AbortSignal.any([signal,AbortSignal.timeout(20000)])
  })
  if(response.status===401)session=undefined
  const result=await response.json()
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

export function directShare(dialog:HTMLDialogElement,title:string,body:string){
  const panel=document.createElement('section')
  panel.innerHTML=`<hr><strong>遊戲內直接發布</strong>
    <p role="status"></p>
    <a hidden href="https://github.com/login/device" target="_blank" rel="noopener noreferrer">前往 GitHub 授權 ↗</a>
    <button class="githubAction"></button> <button hidden>登出遊戲帳號</button>`
  dialog.append(panel)
  const status=panel.querySelector('p')!,link=panel.querySelector('a')!
  const [action,logout]=panel.querySelectorAll('button')
  const controller=new AbortController(),signal=controller.signal
  dialog.addEventListener('close',()=>controller.abort(),{once:true})
  function ready(message=''){
    if(session&&Date.now()>=session.expires)session=undefined
    status.textContent=message||(session?'以 @'+session.login+' 公開發布至 auto-crash 的 Show and tell。':'登入授權後仍需確認才會發文。')
    link.hidden=true
    logout.hidden=!session
    action.disabled=false
    action.textContent=session?'確認公開發布':'使用 GitHub 登入'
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
          viewer { login }
          repository(owner:"AUDOSt0ck1ng",name:"auto-crash"){
            id discussionCategory(slug:"show-and-tell"){id}
          }
        }`,{},signal)
        if(!repository?.discussionCategory)throw Error('找不到 Show and tell 分類。')
        signal.throwIfAborted()
        session={token,login:viewer.login,expires:Date.now()+(result.expires_in||28800)*1000,
          repositoryId:repository.id,categoryId:repository.discussionCategory.id}
        ready()
        return
      }
      throw Error('登入碼已過期，請重新登入。')
    }catch(error){if(!signal.aborted)ready(error instanceof Error?error.message:'登入失敗')}
  }
  async function publish(){
    if(!session||session.expires<=Date.now()){ready('請重新登入。');return}
    const {token,repositoryId,categoryId}=session
    action.disabled=logout.disabled=true
    status.textContent='正在發布，請勿重複送出。'
    try{
      const data=await graphql(token,`mutation Share($input:CreateDiscussionInput!){
        createDiscussion(input:$input){discussion{url}}
      }`,{input:{repositoryId,categoryId,title,body}},signal)
      link.href=data.createDiscussion.discussion.url
      link.textContent='查看已發布的作品 ↗'
      link.hidden=false
      status.textContent='發布成功'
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
