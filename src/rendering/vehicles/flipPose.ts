// The hangar's driving demo: the full driving loop, then one sideways roll that shows the underside.
export const driveSeconds=8,flipSeconds=2.2

// Seconds into the driving loop, held at its end during the roll, and how far the roll is (0-1).
export function demoClock(time:number){
  const cycle=time%(driveSeconds+flipSeconds)
  return {drive:Math.min(cycle,driveSeconds),flip:Math.max(0,cycle-driveSeconds)/flipSeconds}
}
// Roll about the middle of the body, high enough that no corner touches the floor.
// Side 1 turns the underside towards the car's +X, -1 towards -X.
export function flipPose(flip:number,side:number,width:number,height:number){
  // Ease in and out of the roll, so a low hop is enough to clear the floor.
  const angle=2*Math.PI*flip*flip*(3-2*flip),middle=height/2
  const lift=.4*Math.hypot(width,height)*4*flip*(1-flip)
  return {
    x:side*middle*Math.sin(angle),
    y:lift+middle*(1-Math.cos(angle)),
    roll:side*angle,lift
  }
}
