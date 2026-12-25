import type {Incident,IncidentKind,PartInfo} from './incidents.ts'
import {hintText,repeat,settle,told,type Report} from './incidentReport.ts'

// The crash report brought onto the replay: where a report entry jumps to, its marks on the seek bar,
// and which incidents pop up as hints while a race runs. Pure presentation, no DOM here.

// A jump to an incident starts this many seconds early, so the lead-up is seen.
export const leadIn=3
// Seconds since GO to jump to for an incident at t: a little before it, never before the race starts.
export function seekTarget(t:number,start=0){
  return Math.max(start,t-leadIn)
}

// One mark on the seek bar for each report entry, at the entry's time.
export type IncidentMark={t:number,seek:number,kind:IncidentKind,title:string}
export function incidentMarks(report:Pick<Report,'entries'>):IncidentMark[]{
  return report.entries.map(e=>({t:e.t,seek:seekTarget(e.t),kind:e.kind,title:`${e.stamp} ${e.text}`}))
}

// Whether hints cover every car. A stored choice wins; otherwise a player sees only their own car
// and a spectator, who has none, sees them all.
export const allKey='auto-crash.hints.all'
export function showAll(me:number,stored:string|null){
  return stored===null?me<0:stored==='1'
}

// How long a hint stays up, and how many may be up at once.
export const hintLife=1.5
const most=3
export type Hint={t:number,tick:number,carId:number,kind:IncidentKind,text:string}
// Picks the hints from the incidents of one race as they happen. car is the one followed when not all are shown.
export class HintFeed{
  // Incidents before this many seconds since GO are not told: they were skipped over by a seek.
  from=-Infinity
  private shown:Hint[]=[]
  private names:readonly string[]
  private parts:readonly PartInfo[]
  constructor(names:readonly string[],parts:readonly PartInfo[]){
    this.names=names
    this.parts=parts
  }
  // A new race or a seek: forget what was shown and tell only what happens from here on.
  reset(from=-Infinity){
    this.from=from
    this.shown=[]
  }
  take(incident:Incident,car:number,all:boolean):Hint|undefined{
    const {t,kind,carId,otherId}=incident
    if(t<this.from || !told(kind) || (!all && carId!==car))return
    // The grid sorting itself out is not news.
    if(['pass','passed','lead','lostLead'].includes(kind) && t<settle)return
    const recent=this.shown.filter(h=>t-h.t<repeat)
    // The same thing again this soon, or the other side of a crash just told, is not told twice.
    if(recent.some(h=>h.carId===carId && h.kind===kind))return
    if(recent.some(h=>h.tick===incident.tick && h.carId===otherId))return
    if(recent.filter(h=>t-h.t<hintLife).length>=most)return
    const hint={t,tick:incident.tick,carId,kind,text:hintText(incident,this.names,this.parts,all)}
    this.shown=[...recent,hint]
    return hint
  }
}
