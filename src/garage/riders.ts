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
  'shiba':'柴犬',
  'skunk':'臭鼬',
  'squirrel':'松鼠',
  'tapir':'貘',
  'tiger':'老虎',
  'unicorn':'獨角獸',
  'yeti':'雪怪',
  'zebra':'斑馬',
}

export type Rider=keyof typeof riders
export type Seat={position:[number,number,number],scale:number,pose:'motorcycle'|'seated',facing?:'back'}
export const maxSeatScale=4

export function readRider(value:unknown){
  if(value===undefined)return {}
  if(typeof value!=='string'||!Object.hasOwn(riders,value))throw Error('無效的動物駕駛')
  return {rider:value as Rider}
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
// Who drives a car, and where its owner moved the seat to. Without a seat the skin's own is used.
export type Driver={rider?:Rider,seat?:Seat}
export function readDriver({rider,seat}:{rider?:unknown,seat?:unknown}):Driver{
  const own=seat===undefined?{}:{seat:parseSeat(seat)}
  return rider===undefined?{}:{...readRider(rider),...own}
}

export function populateRiders(select:HTMLSelectElement){
  select.replaceChildren(new Option('無駕駛',''),...Object.entries(riders).map(([id,name])=>new Option(name,id)))
}
