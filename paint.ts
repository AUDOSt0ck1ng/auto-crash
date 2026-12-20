import type {CarConfig} from './vehicles.ts'

export type Model=CarConfig['model']
export const labels={body:'車身',roof:'車頂',stripe:'條紋',wing:'尾翼',rim:'輪框',glass:'車窗',bill:'鴨嘴'}
export type Zone=keyof typeof labels
export type Paint={version:1,model:Model,colors:Partial<Record<Zone,string>> & {body:string,rim:string}}
const common={body:'#ff492f',rim:'#fffbea'}
const defaults={
  standard:{...common,roof:common.body,stripe:'#fffaf0',glass:'#19334e'},
  agile:{...common,roof:'#172338',wing:'#182035',glass:'#19334e'},
  duck:{body:'#ffcc08',rim:common.rim,bill:'#ff5519'},
  jeep:{...common,body:'#5e6b3a',roof:'#5e6b3a',stripe:'#d9cfa8',glass:'#19334e'}
}
export function defaultPaint(model:Model):Paint{
  return {version:1,model,colors:{...defaults[model]}}
}
export function zones(model:Model){
  return Object.keys(defaults[model]) as Zone[]
}

// Validate both imported files and remote player data before applying them.
export function parsePaint(value:unknown,expected?:Model):Paint{
  if(!value || typeof value!=='object' || Array.isArray(value))throw Error('請提供塗裝 JSON 物件')
  const {version,model,colors}=value as Paint
  if(version!==1)throw Error('不支援的塗裝版本')
  if(typeof model!=='string'||!Object.hasOwn(defaults,model))throw Error('無效的車款')
  if(expected && model!==expected)throw Error('車款不符，請先切換到對應車款')
  const keys=zones(model)
  if(!colors || typeof colors!=='object'||Array.isArray(colors)||Object.keys(colors).length!==keys.length ||
    Object.keys(value).length!==3)throw Error('塗裝欄位不符')
  const paint=defaultPaint(model)
  for(const key of keys){
    const color=colors[key]
    if(!Object.hasOwn(colors,key)||typeof color!=='string'||!/^#[0-9a-f]{6}$/i.test(color))
      throw Error(labels[key]+' 需要 #RRGGBB 色碼')
    paint.colors[key]=color.toLowerCase()
  }
  return paint
}
