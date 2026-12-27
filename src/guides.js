import {audioSpan,waveInfo} from './audio.js'
import {phraseMode,passageMode,convertTimes} from './motion.js'
import {maxMarkers} from './pace.js'

export const maxGuides=128
const check=(ok,message)=>{if(!ok) throw Error(message)}
export function checkGuides(guides,frames){
  check(Array.isArray(guides) && guides.length<=maxGuides,'Use up to 128 guides')
  let last=-1
  for(const g of guides){
    check(g && typeof g==='object' && !Array.isArray(g) &&
      Object.keys(g).every(k=>['frame','label','share'].includes(k)),'Invalid guide')
    check(Number.isInteger(g.frame) && g.frame>=0 && g.frame<frames,'Move each guide inside frames 0–'+(frames-1))
    check(g.frame>last,'Use distinct guide frames in increasing order')
    check(typeof g.label==='string' && g.label.trim() && g.label.length<=64 &&
      g.label.isWellFormed() && !/[\u0000-\u001f\u007f]/.test(g.label),'Use a label of 1–64 characters for each guide')
    check(!('share' in g) || typeof g.share==='boolean','Guide sharing must be on or off')
    last=g.frame
  }
  return guides
}

export function setGuides(doc,guides){
  checkGuides(guides,doc.frames)
  const {guides:old,...rest}=doc
  return guides.length?{...rest,guides}:rest
}

export function sharedGuides(doc){
  return (doc.guides??[]).filter(g=>g.share).map(({frame,label})=>({frame,label}))
}

export function addGuides(existing,frames){
  const occupied=new Set(existing.map(g=>g.frame))
  const guides=existing.slice()
  for(const frame of frames){
    if(occupied.has(frame)) continue
    occupied.add(frame)
    guides.push({frame,label:'Guide '+frame})
  }
  check(guides.length<=maxGuides,'More than 128 guides. Increase the gap or remove some guides.')
  return guides.sort((a,b)=>a.frame-b.frame)
}

// Scan the specified source samples in complete 10 ms windows.
// The gate precedes gain and mute, so editing levels never moves a guide.
function scan({source,start,count},sample,mode,{threshold=-32,gap=350}={}){
  check(Number.isInteger(threshold) && threshold>=-60 && threshold<=-1,'Choose a threshold of −60 to −1 dBFS')
  check(Number.isInteger(gap) && gap>=50 && gap<=5000 && gap%10===0,'Choose a quiet gap of 50–5000 ms in steps of 10')

  const {rate,pcm,channels}=source
  const data=new DataView(pcm.buffer,pcm.byteOffset,pcm.length)
  const limit=Math.round(32768*10**(threshold/20))
  // Use absolute sample positions even at rates not divisible by 100.
  const test=[32768,1,5,mode]
  const requests=[[...test,1],test,test]
  for(let w=0;;w++){
    const a=Math.round(w*rate/100),b=Math.round((w+1)*rate/100)
    if(b>count) break
    let peak=0
    for(let i=(start+a)*channels;i<(start+b)*channels;i++)
      peak=Math.max(peak,Math.abs(data.getInt16(2*i,true)))
    requests.push([peak,limit,gap/10,mode,w===0?1:0])
  }
  const signals=sample(requests)
  check(signals[0]===0 && signals[1]===0 && signals[2]===1,'Rebuild Genesis to enable sound detection')
  return signals.slice(3)
}

export function phrases(doc,sample,options){
  const range=audioSpan(doc,sample)
  const signals=scan(range,sample,phraseMode,options)
  const {source:{rate},target}=range
  const times=[]
  for(const [i,signal] of signals.entries())
    if(signal===1) times.push(target+Math.round((i-2)*rate/100))
  const frames=convertTimes(times,rate,doc.fps,sample)
  return [...new Set(frames.map(n=>Math.min(n,doc.frames-1)))]
}

// Scan the whole recording, independent of the current trim and placement.
// Keep 120 ms of room at either edge within the 350 ms separating gap.
export function passages(wav,sample){
  const source=waveInfo(wav)
  const {rate,length}=source
  const gap=35,pad=12
  const signals=scan({source,start:0,count:length},sample,passageMode,{gap:gap*10})
  const boundary=w=>Math.round(w*rate/100)
  let start
  const ranges=[]
  for(const [i,signal] of signals.entries()){
    if(signal===1) start=Math.max(0,boundary(i-2-pad))
    if(signal===2 && start!==undefined){
      ranges.push({start,end:boundary(i+1-gap+pad)})
      start=undefined
    }
  }
  if(start!==undefined) ranges.push({start,end:length})
  return ranges
}

// Timing always keeps frame zero and total duration fixed. Never silently
// discard extra cuts or anchors to make the counts agree.
export function matchGuides(doc,events){
  const guides=(doc.guides??[]).filter(g=>g.frame>0)
  check(guides.length,'Add a guide after frame zero')
  check(events.length===guides.length,'Found '+events.length+' markers and '+guides.length+' guides after frame zero. Match their counts first.')
  check(events.length<=maxMarkers,'Use up to '+maxMarkers+' timing markers')
  return events.map((t,i)=>[t,guides[i].frame])
}
