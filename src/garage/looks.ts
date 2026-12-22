import type {CarConfig} from '../game/vehicles.ts'

// Appearance only. Nothing here changes how a car races, so none of it belongs to a ruleset:
// models and skins can be added or recoloured without opening a new ruleset.

export type Model=CarConfig['model']
export const zoneLabels={body:'車身',roof:'車頂',stripe:'條紋',wing:'尾翼',wingLight:'尾翼燈',rim:'輪框',glass:'車窗',frame:'框線',bill:'鴨嘴',blush:'腮紅',beak:'鳥嘴',head:'頭部',neck:'頸圈',feathers:'翅膀',tail:'尾羽'} as const
export type Zone=keyof typeof zoneLabels
// The car bodies the scene can draw. A skin with a mesh of its own adds its body here.
export type Body='standard'|'agile'|'duck'|'jeep'

// A colouring template: the body drawn, the zones the player may paint, in editor order,
// and the colour each zone starts with. Every template lists body and rim.
export type Template={readonly body:Body,readonly paintable:readonly Zone[],readonly defaults:Readonly<Partial<Record<Zone,string>>>}
// An inflatable shell is assembled from elliptical cross sections along local Y.
// Each ring gives height, centre Z, X/Z radii and the colour at that section.
export type ShellPart={
  sides?:number
  motion?:{kind:'wheel',radius:number}|{kind:'track',radius:number,halfLength:number,count:number}
  at:[number,number,number],rotate:[number,number,number],mirror:boolean,
  rings:[number,number,number,number,Zone|'black'|'white'][]
}
export type Skin=Template & {
  readonly shell?:ShellPart[]
  readonly id:string,readonly model:Model,readonly name:string
  readonly author?:string,readonly description?:string
}

const red='#ff492f',cream='#fffbea',glass='#19334e',frame='#182035'

// Shown when the car wears no skin.
export const modelLooks:Readonly<Record<Model,Template>>={
  standard:{body:'standard',paintable:['body','rim','roof','stripe','glass','frame'],
    defaults:{body:red,rim:cream,roof:red,stripe:'#fffaf0',glass,frame}},
  agile:{body:'agile',paintable:['body','rim','roof','wing','wingLight','glass','frame'],
    defaults:{body:red,rim:cream,roof:'#172338',wing:'#182035',wingLight:'#d5ff46',glass,frame}},
  duck:{body:'duck',paintable:['body','rim','bill'],
    defaults:{body:'#ffcc08',rim:cream,bill:'#ff5519'}},
  jeep:{body:'jeep',paintable:['body','rim','roof','stripe','glass','frame'],
    defaults:{body:'#5e6b3a',rim:cream,roof:'#5e6b3a',stripe:'#d9cfa8',glass,frame}}
}

// Each skin belongs to exactly one model and carries its own colouring template.
const starterNames:Record<Model,string>={standard:'烈焰紅',agile:'紅黑疾風',duck:'檸檬黃',jeep:'森林綠'}
export const starterId=(model:Model)=>'starter-'+model
export const skins:Skin[]=(Object.keys(modelLooks) as Model[]).map(model=>({
  ...modelLooks[model],model,id:starterId(model),name:starterNames[model]
}))

export const skinsFor=(model:Model)=>skins.filter(s=>s.model===model)
export const findSkin=(id:string)=>skins.find(s=>s.id===id)
// The only gate for wearing a skin: it must exist and belong to this model.
export const fits=(id:string,model:Model)=>findSkin(id)?.model===model

// The template in use: the skin's own when it fits the model, else the model's.
export function template(model:Model,skin?:string):Template{
  const found=skin===undefined?undefined:findSkin(skin)
  return found && found.model===model?found:modelLooks[model]
}

const bodies:readonly Body[]=['standard','agile','duck','jeep']
// Problems with the templates and skins, as messages; tests require none. Defaults must list
// exactly the paintable zones, so every zone a player can paint starts with a colour.
export function problems(list:readonly Skin[]=skins){
  const found:string[]=[]
  const check=(name:string,t:Template)=>{
    if(!bodies.includes(t.body))found.push(`${name}：沒有這種車身 ${t.body}`)
    for(const zone of ['body','rim'] as const)if(!t.paintable.includes(zone))found.push(`${name}：可著色清單缺少 ${zone}`)
    if(new Set(t.paintable).size!==t.paintable.length)found.push(`${name}：可著色清單重複`)
    for(const zone of t.paintable){
      if(!Object.hasOwn(zoneLabels,zone))found.push(`${name}：沒有這種部位 ${zone}`)
      if(!/^#[0-9a-f]{6}$/.test(t.defaults[zone]??''))found.push(`${name}：${zone} 缺少預設色`)
    }
    for(const zone of Object.keys(t.defaults))if(!t.paintable.includes(zone as Zone))found.push(`${name}：${zone} 有預設色卻不在清單`)
  }
  for(const [model,t] of Object.entries(modelLooks))check(model,t)
  const ids=new Set<string>()
  for(const s of list){
    if(!/^[a-z0-9-]+$/.test(s.id))found.push(`造型 ${s.id}：id 只能用小寫英數與 -`)
    if(ids.has(s.id))found.push(`造型 ${s.id}：id 重複`)
    ids.add(s.id)
    if(!Object.hasOwn(modelLooks,s.model))found.push(`造型 ${s.id}：沒有所屬車款`)
    check(`造型 ${s.id}`,s)
  }
  return found
}
