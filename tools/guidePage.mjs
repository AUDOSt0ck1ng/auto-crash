import {garageTour,hangarTour,raceHintText} from '../src/garage/tours.ts'

// The picture guide in docs/guide.md says what the guided tour of the game says.
const steps={garage:garageTour,hangar:hangarTour(()=>{})}
export const picture=(tour,index)=>`images/guide/${tour}-${index+1}.webp`
export const racePicture='images/guide/race.webp'
export const pictures=[...Object.entries(steps).flatMap(([tour,list])=>list.map((_,i)=>picture(tour,i))),racePicture]

const section=tour=>steps[tour].map(({title,text},i)=>`### ${i+1}. ${title}\n\n${text}\n\n![${title}](${picture(tour,i)})\n`).join('\n')
export const guidePage=()=>`<!-- 由 npm run guide 產生，請勿手動修改。文字來自 src/garage/tours.ts。 -->

# 圖解操作導覽

第一次進遊戲時會自動播放同樣的導覽，之後可從右上角 ☰ 選單的「導覽」重看。

## 車庫

${section('garage')}
## 格納庫

${section('hangar')}
## 比賽

${raceHintText}。

![比賽畫面下方的鏡頭按鈕](${racePicture})
`
