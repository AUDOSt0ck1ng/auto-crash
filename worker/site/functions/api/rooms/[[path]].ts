// The public site on Cloudflare Pages. Its pages are plain files; only rooms need code, and that lives in worker/index.ts.
type Env={ROOMS:Fetcher}
export const onRequest:PagesFunction<Env>=({request,env})=>env.ROOMS.fetch(request)
