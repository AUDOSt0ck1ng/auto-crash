import {defaultPaint,type Model,type Paint} from '../garage/paint.ts'
import {starterId} from '../garage/looks.ts'
import type {BuiltInRider} from '../garage/riders.ts'

// Fake commercials for the game's own cars, shown between two pieces of the waiting drama. The
// claims match what each car really does in a race.
// yaw and zoom go from the first number to the second during the shot; roll shows the underside.
export type Shot={seconds:number,text:string,small?:string,move:'still'|'drive'|'roll',yaw?:[number,number],zoom?:[number,number]}
export type Ad={model:Model,rider:BuiltInRider,shots:Shot[]}
export const ads:Ad[]=[
  {model:'duck',rider:'mallard',shots:[
    {seconds:3,text:'你的車，被撞會心痛嗎？',move:'still',yaw:[-2.4,-1.5],zoom:[.95,.85]},
    {seconds:4,text:'橡皮鴨。撞了只會啾一聲',move:'drive',yaw:[-.9,-.4],zoom:[.84,.86]},
    {seconds:2.8,text:'連底盤都防水',small:'＊請勿放進浴缸，放不下',move:'roll',yaw:[-.7,-.5],zoom:[.6,.6]}]},
  {model:'jeep',rider:'bunny',shots:[
    {seconds:3,text:'前面沒有路？',move:'still',yaw:[.2,-.5],zoom:[1.15,1]},
    {seconds:4,text:'越野吉普。沒有路，它就是路',move:'drive',yaw:[-1.1,-.5],zoom:[.95,1]},
    {seconds:2.8,text:'翻過去，也能翻回來',small:'＊翻回來的次數視運氣而定',move:'roll',yaw:[-.6,-.8],zoom:[.8,.8]}]},
  {model:'growth',rider:'elephant',shots:[
    {seconds:3,text:'一開始，它跑得很慢',move:'still',yaw:[-1.6,-1.1],zoom:[1.4,1.2]},
    {seconds:4,text:'成長型。越跑越大，越大越跑',move:'drive',yaw:[-.9,-.4],zoom:[.9,1.15]},
    {seconds:3,text:'最後，整條路都是它的',small:'＊停車位請自備三格',move:'still',yaw:[-.4,.3],zoom:[1.2,1.5]}]},
  {model:'motorcycle',rider:'shiba',shots:[
    {seconds:3,text:'又塞車了？',move:'still',yaw:[-1.6,-1],zoom:[1.5,1.3]},
    {seconds:4,text:'微型。再小的縫都鑽得過去',move:'drive',yaw:[-1,-.4],zoom:[1.1,1.3]},
    {seconds:2.8,text:'柴犬騎過都說汪',small:'＊被撞到會飛很遠，屬正常現象',move:'roll',yaw:[-.6,-.6]}]},
  {model:'standard',rider:'koala',shots:[
    {seconds:3,text:'這台車沒有特色',move:'still',yaw:[-1.6,-1.2],zoom:[1.2,1.2]},
    {seconds:4,text:'標準型。這就是它的特色',move:'drive',yaw:[-.8,-.5]},
    {seconds:3,text:'什麼都會一點，剛好夠用',small:'＊駕駛睡著也看不出差別',move:'still',yaw:[-.5,-.2],zoom:[1.1,1.4]}]},
  {model:'agile',rider:'fox',shots:[
    {seconds:3,text:'彎道來了，怎麼辦？',move:'still',yaw:[-2,-1.2],zoom:[1.5,1.3]},
    {seconds:4,text:'靈活型。轉彎比老闆改主意還快',move:'drive',yaw:[-1.1,-.2]},
    {seconds:2.8,text:'這是它在跟你說再見',small:'＊直線請多包涵',move:'roll',yaw:[-.7,-.7]}]},
]
export const adSeconds=(ad:Ad)=>ad.shots.reduce((sum,s)=>sum+s.seconds,0)
// The shot on screen after so many seconds and how long it has been there; undefined once it is over.
export function shotAt(ad:Ad,seconds:number){
  let at=seconds
  for(const shot of ad.shots){
    if(at<shot.seconds)return {shot,at}
    at-=shot.seconds
  }
  return undefined
}
export const adPaint=(ad:Ad):Paint=>({...defaultPaint(ad.model,starterId(ad.model)),rider:ad.rider})
