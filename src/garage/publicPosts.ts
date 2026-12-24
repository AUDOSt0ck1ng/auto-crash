import type {Post} from './post.ts'

// Discussions are public, so anybody's browser may read them from GitHub without signing in, up to 60 times an hour.
const api='https://api.github.com/repos/AUDOSt0ck1ng/auto-crash/discussions'
type Raw={number:number,title:string,body:string|null,user:{login:string}|null,category:{name:string,slug:string,node_id:string}}
export type Category={name:string,slug:string,id:string}

async function get(url:string,signal:AbortSignal){
  const res=await fetch(url,{headers:{Accept:'application/vnd.github+json'},credentials:'omit',signal})
    .catch(()=>{throw Error('連不到 GitHub，請檢查網路後再試。')})
  if(res.status===404)return
  if(res.status===403 || res.status===429)throw Error('GitHub 限制每小時的讀取次數，請晚點再試。')
  if(!res.ok)throw Error('GitHub 暫時沒有回應，請晚點再試。')
  return res
}
const post=({number,title,body,user}:Raw):Post=>({number,title,body:body??'',...user?{author:{login:user.login}}:{}})

// One page, in GitHub's own order.
export async function publicPosts(page:number,signal:AbortSignal):Promise<{posts:Post[],categories:Category[],more:boolean}>{
  const res=await get(`${api}?per_page=12&page=${page}`,signal),found=res?await res.json() as Raw[]:[]
  const categories=new Map(found.map(({category:c})=>[c.slug,{name:c.name,slug:c.slug,id:c.node_id}]))
  return {posts:found.map(post),categories:[...categories.values()],more:/rel="next"/.test(res?.headers.get('link')??'')}
}
export async function publicPost(number:number,signal:AbortSignal):Promise<Post|null>{
  const res=await get(`${api}/${number}`,signal)
  return res?post(await res.json() as Raw):null
}
