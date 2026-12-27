export function confirmRemoval(action:'刪除車輛卡'|'刪除動物'|'移除造型',name:string,detail:string){
  const dialog=document.createElement('dialog')
  dialog.className='garageRemoval'
  dialog.setAttribute('aria-labelledby','removalTitle')
  dialog.setAttribute('aria-describedby','removalDetail')
  dialog.innerHTML=`<form method="dialog">
    <strong id="removalTitle"></strong>
    <p id="removalDetail"></p>
    <div class="paintRow">
      <button value="cancel" autofocus>取消</button>
      <button value="remove"></button>
    </div>
  </form>`
  dialog.querySelector('strong')!.textContent=action+'「'+name+'」？'
  dialog.querySelector('p')!.textContent=detail
  dialog.querySelector('[value=remove]')!.textContent=action==='移除造型'?'確認移除':'確認刪除'
  dialog.onkeydown=event=>event.stopPropagation()
  document.body.append(dialog)
  return new Promise<boolean>(resolve=>{
    dialog.onclose=()=>{
      dialog.remove()
      resolve(dialog.returnValue==='remove')
    }
    dialog.showModal()
  })
}
