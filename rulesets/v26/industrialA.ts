import {section} from './cityRoad.ts'

const fork=[160,0] as const,merge=[364,0] as const
const start=[0,0] as const,exit=[510,0] as const
const entry=section(start,[[[50,0],[110,0],fork]])
const upper=twoLane(fork,[
  [[206,0],[190,70],[238,70]],[[253,70],[271,70],[286,70]],[[334,70],[318,0],merge]
])
function twoLane(start:Parameters<typeof section>[0],curves:Parameters<typeof section>[1]){
  return {...section(start,curves,8),lanes:[-1.6,1.6]}
}
const launch=[237,0] as const,landing=[287,0] as const
const middle=twoLane(fork,[
  [[181,0],[213,0],launch],[[258,0],[236,42],[262,42]],
  [[288,42],[266,0],landing],[[311,0],[340,0],merge]
])
const jump=twoLane(launch,[[[253,0],[271,0],landing]])
const shortcut=[twoLane(fork,[[[181,0],[213,0],launch]]),jump,twoLane(landing,[[[311,0],[340,0],merge]])]
const pitIn=[389,0] as const,pitOut=[482,0] as const
const main=section(pitIn,[[[420,0],[451,0],pitOut]])
const pit=section(pitIn,[
  [[404,0],[404,23],[421,23]],[[430,23],[440,23],[450,23]],[[467,23],[467,0],pitOut]
],8)
const approach=section(merge,[[[372,0],[381,0],pitIn]])
const departure=section(pitOut,[[[491,0],[501,0],exit]])
export const industrialA={
  id:'industrial-a',entry:entry.sample(0),exit:departure.sample(departure.length),
  roads:{entry,upper,middle,approach,main,pit,departure},jump,shortcut,
  branches:{upper,middle},station:pit.sample(pit.length/2)
}
