import {audioSpan} from './audio.js'
import {outputView} from './output.js'

// Both encoders start at timestamp zero, with the same inclusive edits and
// the project color under the artwork. Never carry a recording into a solo.
export function moviePlan(doc,sample,{first=0,last=doc.frames-1,scale=1,isolate,silent=false}={}){
  if(!Number.isInteger(first) || !Number.isInteger(last) || first<0 || first>last || last>=doc.frames)
    throw Error('Choose an inclusive video range inside the composition')
  if(![1,0.5,0.25].includes(scale)) throw Error('Choose video scale 1, 0.5 or 0.25')
  const {audio,...art}=outputView(doc,{isolate})
  const view={...art,transparent:false}
  const size=n=>Math.max(1,Math.round(n*scale))
  const include=!silent && audio && !audio.muted && audio.gain && audioSpan(doc,sample,first,last).count>0
  return {view,first,last,count:last-first+1,width:size(view.width),height:size(view.height),audio:!!include}
}
