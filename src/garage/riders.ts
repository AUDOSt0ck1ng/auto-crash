export const riders={
  'axolotl':'美西螈',
  'beaver':'河狸',
  'bee':'蜜蜂',
  'beetle':'甲蟲',
  'buffalo':'水牛',
  'bunny':'兔子',
  'cat':'貓咪',
  'caterpillar':'毛毛蟲',
  'chick':'小雞',
  'cow':'乳牛',
  'crab':'螃蟹',
  'crystal-golem':'水晶巨像',
  'deer':'鹿',
  'dog':'狗狗',
  'donkey':'驢子',
  'dragon':'飛龍',
  'eagle':'老鷹',
  'elephant':'大象',
  'fish':'魚',
  'fox':'狐狸',
  'giraffe':'長頸鹿',
  'goat':'山羊',
  'hamster':'倉鼠',
  'hog':'野豬',
  'hyena':'鬣狗',
  'jackalope':'鹿角兔',
  'koala':'無尾熊',
  'lion':'獅子',
  'malayan-night-heron':'黑冠麻鷺',
  'mallard':'綠頭鴨',
  'monkey':'猴子',
  'mouse':'老鼠',
  'panda':'熊貓',
  'parrot':'鸚鵡',
  'penguin':'企鵝',
  'pig':'小豬',
  'platypus':'鴨嘴獸',
  'polar':'北極熊',
  'raccoon':'浣熊',
  'shaggy-dog':'白色長毛狗',
  'shiba':'柴犬',
  'skunk':'臭鼬',
  'squirrel':'松鼠',
  'tapir':'貘',
  'tiger':'老虎',
  'unicorn':'獨角獸',
  'yeti':'雪怪',
  'zebra':'斑馬',
}

export type BuiltInRider=keyof typeof riders
// An animal from an animal card, named by its ID and revision.
export type CustomRider=`pet:${string}@${number}`
export type Rider=BuiltInRider|CustomRider
export const isBuiltIn=(id:string):id is BuiltInRider=>Object.hasOwn(riders,id)
// Only the form is checked. Whether this browser has the animal is asked when it is shown.
export const isCustom=(id:string):id is CustomRider=>/^pet:[a-z0-9-]{1,64}@[1-9]\d{0,8}$/.test(id)
export type Seat={position:[number,number,number],scale:number,pose:'motorcycle'|'seated',facing?:'back'}
export const maxSeatScale=4

export function readRider(value:unknown){
  if(value===undefined)return {}
  if(typeof value!=='string'||!(isBuiltIn(value)||isCustom(value)))throw Error('無效的動物駕駛')
  return {rider:value}
}

function parseSeat(value:unknown):Seat{
  const {position,scale,pose,facing}=(value??{}) as Seat
  if(!Array.isArray(position)||position.length!==3||!position.every(n=>Number.isFinite(n)&&Math.abs(n)<=4)||
    !Number.isFinite(scale)||scale<.1||scale>maxSeatScale||(pose!=='motorcycle'&&pose!=='seated')||
    (facing!==undefined&&facing!=='back'))throw Error('駕駛座設定無效')
  return {position,scale,pose,...(facing?{facing}:{})}
}
// The seat a skin comes with.
export function readSeat(value:unknown){
  return value===undefined?{}:{rider:parseSeat(value)}
}
// Who rides on a car. The first uses the skin's own seat until its owner moves it, passengers bring theirs.
export type Passenger={rider:Rider,seat:Seat}
export type Driver={rider?:Rider,seat?:Seat,passengers?:Passenger[]}
export const maxCrew=4
export function readDriver(raw:{rider?:unknown,seat?:unknown,passengers?:unknown}):Driver{
  const {rider,seat,passengers}=raw
  const own=seat===undefined?{}:{seat:parseSeat(seat)}
  if(passengers!==undefined&&(!Array.isArray(passengers)||!passengers.length||passengers.length>=maxCrew))
    throw Error('動物最多 '+maxCrew+' 隻')
  const others=(passengers as Passenger[]|undefined)?.map(value=>{
    const passenger=(value??{}) as Passenger
    if(passenger.rider===undefined)throw Error('無效的動物駕駛')
    return {rider:readRider(passenger.rider).rider!,seat:parseSeat(passenger.seat)}
  })
  return rider===undefined?{}:{...readRider(rider),...own,...(others&&{passengers:others})}
}
// Everyone on a car in the order of their seats.
export const ridersOf=({rider,passengers=[]}:Driver):Rider[]=>rider===undefined?[]:[rider,...passengers.map(p=>p.rider)]
// Swap everyone on a car.
export function withDriver<C extends Driver>(car:C,driver:Driver):C{
  const next={...car}
  delete next.rider
  delete next.seat
  delete next.passengers
  return Object.assign(next,driver)
}

export function populateRiders(select:HTMLSelectElement,empty?:string){
  select.replaceChildren(...(empty?[new Option(empty,'')]:[]),...Object.entries(riders).map(([id,name])=>new Option(name,id)))
}
