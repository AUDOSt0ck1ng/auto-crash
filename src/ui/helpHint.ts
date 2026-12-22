export function helpHint(tip:string){
  const hint=document.createElement('span')
  hint.className='helpHint'
  hint.tabIndex=0
  hint.textContent='?'
  hint.dataset.tip=tip
  hint.setAttribute('aria-label',hint.dataset.tip)
  return hint
}
