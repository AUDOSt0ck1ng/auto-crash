import {ball,chunk,clip,colors,cube,hull,mirror,paint,tint,writePet} from './petParts.mjs'

colors.gold=[.656,.51,.72]
colors.cocoa=[.094,.17,.24]
const body=[tint(cube(),'ink',0,1.25)]
function add(g,color,x,y,z,paired=false){
  const part=paint(g.translate(x,y,z),color)
  body.push(part)
  if(paired)body.push(mirror(part))
}
const box=(w,h,d)=>chunk(w,h,d,.25)
const profile=(points,d)=>hull(points.flatMap(([x,y])=>[[x,y,0],[x,y,d]]))

// Hood opening and layered fringe
body.push(tint(clip(cube(.007),[p=>p.z-.54,p=>p.y-.401,p=>1.05-p.y,
  ...[-1,1].flatMap(s=>[p=>.48-s*p.x,p=>p.y-s*p.x-.03])]),'cream',.3,1))
add(box(.115,.54,.11).rotateZ(-.07),'cocoa',.444,.776,.609,true)
for(let i=-2;i<=2;i++){
  add(box(.185,.235-.018*Math.abs(i),.132).rotateX(-.28).rotateZ(.12-i*.09),'cocoa',i*.164,1.04,.625)
}
add(box(.21,.041,.04).rotateZ(.23),'cocoa',.253,.868,.653,true)
add(ball(.112,.053,.028),'pink',.318,.556,.635,true)
add(ball(.164,.127,.048),'cocoa',0,.536,.635)
add(ball(.115,.072,.03),'red',0,.519,.648)
add(box(.169,.158,.124).rotateZ(-.18),'pink',-.47,1.071,.67)
add(box(.144,.041,.054).rotateZ(-.8),'mist',-.467,.93,.687)
add(box(.12,.035,.05).rotateZ(-.8),'white',-.486,.861,.686)

// Bib, phone and pocket
add(box(.69,.42,.15),'white',0,.221,.589)
add(box(.254,.25,.052).rotateZ(.13),'pink',0,.203,.68)
add(ball(.147,.159,.024),'ink',0,.197,.709)
add(ball(.101,.097,.021),'white',0,.18,.719)
add(ball(.043,.022,.017),'gold',0,.216,.727)
add(box(.417,.145,.105),'ivory',0,.117,.705)
add(profile([[0,.035],[.16,.095],[.185,.066],[.177,-.079],[.14,-.088],[0,-.03]],.085),'pink',.012,.418,.675,true)
add(box(.101,.104,.111),'pink',0,.418,.726)
add(ball(.235,.531,.369).rotateZ(.54),'ink',.675,.479,.108,true)
writePet('pocket-penguin',{
  body,twoLegs:true,
  leg:[paint(box(.326,.211,.419).translate(0,-.19,.102),'gold')],
  tail:{at:[0,.245,-.55],parts:[paint(box(.29,.142,.32).rotateX(.38).translate(0,.044,-.121),'ink')]}
})
