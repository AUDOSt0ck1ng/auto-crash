import {readDriver,type Driver} from './riders.ts'
import {zoneLabels,modelLooks,fits,template,type Skin,type Model,type Zone} from './looks.ts'

export type {Model,Zone}
export const labels=zoneLabels
// Colours for one template. skin is set when they are for a skin; without it they are the
// model's own paint, shown when the car wears no skin.
export type Paint=Driver&{version:1,model:Model,skin?:string,colors:Partial<Record<Zone,string>> & {body:string,rim:string}}

export function defaultPaint(model:Model,skin?:string):Paint{
  if(skin!==undefined && !fits(skin,model))throw new RangeError('造型不屬於這個車款')
  const colors={...template(model,skin).defaults} as Paint['colors']
  return skin===undefined?{version:1,model,colors}:{version:1,model,skin,colors}
}
export function zones(model:Model,skin?:string){
  return [...template(model,skin).paintable]
}

// Validate both imported files and remote player data before applying them.
// expectedSkin undefined means the model's own paint, so skin colours never land on a bare model.
export function parsePaint(value:unknown,expected?:Model,expectedSkin?:string,definition?:Skin):Paint{
  if(!value || typeof value!=='object' || Array.isArray(value))throw Error('請提供塗裝 JSON 物件')
  const {version,model,skin,colors}=value as Paint
  if(version!==1)throw Error('不支援的塗裝版本')
  if(typeof model!=='string'||!Object.hasOwn(modelLooks,model))throw Error('無效的車款')
  if(expected && model!==expected)throw Error('車款不符，請先切換到對應車款')
  const hasSkin=Object.hasOwn(value,'skin')
  if(definition&&(definition.model!==model||definition.id!==skin))throw Error('造型卡不符')
  if(!definition&&hasSkin && (typeof skin!=='string' || !fits(skin,model)))throw Error('造型不屬於這個車款')
  if(expected && skin!==expectedSkin)throw Error(skin===undefined?'這是車款塗裝，不是造型配色':'造型不符，請先切換到對應造型')
  const keys=definition?.paintable??zones(model,skin)
  if(!colors || typeof colors!=='object'||Array.isArray(colors)||Object.keys(colors).some(key=>!keys.includes(key as Zone)) ||
    Object.keys(value).length!==(hasSkin?4:3)+Number(Object.hasOwn(value,'rider'))+Number(Object.hasOwn(value,'seat'))+
      Number(Object.hasOwn(value,'passengers')))throw Error('塗裝欄位不符')
  const paint:Paint=definition?{version,model,skin,colors:{...definition.defaults} as Paint['colors']}:defaultPaint(model,skin)
  for(const key of keys){
    // Older version 1 paints predate the frame and wing light colours.
    if((key==='frame'||key==='wingLight') && !Object.hasOwn(colors,key))continue
    const color=colors[key]
    if(!Object.hasOwn(colors,key)||typeof color!=='string'||!/^#[0-9a-f]{6}$/i.test(color))
      throw Error(labels[key]+' 需要 #RRGGBB 色碼')
    paint.colors[key]=color.toLowerCase()
  }
  return Object.assign(paint,readDriver(value as Paint))
}
