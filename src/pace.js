import {availableGroup,parents} from './group.js'
import {cutMode,rateMode} from './motion.js'

export const maxMarkers=32

export function layerRange(layer,frames) {
  return {first:0,last:frames-1,fadeIn:0,fadeOut:0,...layer.span}
}

// A split limits visibility to first..last. Its local effects can span
// additional frames on either side, even after the piece has been moved.
export function effectRange(layer,frames){
  const {first,last,lead=0,trail=0,fadeIn,fadeOut}=layerRange(layer,frames)
  return {first:first-lead,last:last+trail,fadeIn,fadeOut}
}

export function entranceLength(layer){
  if(!layer.entrance) return 0
  const {duration,stagger=0}=layer.entrance
  return duration+(layer.text.split('\n').length-1)*stagger
}

export function timingChoices(doc){
  const owners=parents(doc.layers)
  return doc.layers.filter(l=>l.type==='group'?availableGroup(doc,l):
    !l.hidden && !l.locked && !owners.get(l.id)?.hidden)
}

export function timingLayers(doc,roots){
  if(!roots) return doc.layers
  const ids=new Set(roots.flatMap(l=>[l.id,...(l.members??[])]))
  return doc.layers.filter(l=>ids.has(l.id))
}

export function timings(doc,roots){
  const cuts=new Set(),keys=new Set(),effects=new Set()
  const layers=timingLayers(doc,roots)
  for(const l of layers){
    const {first,last,fadeIn,fadeOut}=layerRange(l,doc.frames)
    if(first>0) cuts.add(first)
    if(last+1<doc.frames) cuts.add(last+1)
    const source=effectRange(l,doc.frames)
    const effect=t=>{if(t>=first && t<=last) effects.add(t)}
    if(fadeIn) effect(source.first+fadeIn)
    if(fadeOut) effect(source.last-fadeOut)
    if(l.draw) effect(source.first+l.draw)
    if(l.entrance) effect(source.first+entranceLength(l))
    for(const track of Object.values(l.tracks??{})) for(const k of track) keys.add(k.frame)
  }
  const sorted=set=>[...set].sort((a,b)=>a-b)
  return {layers:layers.length,cuts:sorted(cuts),keys:sorted(keys),effects:sorted(effects)}
}

export function checkMarkers(before,after,markers){
  if(!Number.isInteger(after) || after<1 || after>65536) throw Error('Choose 1–65536 output frames')
  if(!Array.isArray(markers) || markers.length>maxMarkers) throw Error('Use up to '+maxMarkers+' timing markers')
  let x=0,y=0
  for(const pair of markers){
    if(!Array.isArray(pair) || pair.length!==2 || !pair.every(Number.isInteger)) throw Error('Use whole frames for each marker pair')
    if(pair[0]<=x || pair[0]>=before) throw Error('Original markers must increase between 1 and '+(before-1))
    if(pair[1]<=y || pair[1]>=after) throw Error('New markers must increase between 1 and '+(after-1))
    ;[x,y]=pair
  }
}

// A half-open range maps its boundaries by frame count. Animation keys
// map by interval count so the opening and closing poses remain exact.
// Markers split the two clocks at identical source/destination frames.
function clocks(frames,total,markers,ticks,sample){
  const pairs=[[0,0],...markers,[frames,total]]
  const requests=[[2,2,3,cutMode]]
  const slots=[]
  let i=0
  const times=[...ticks].filter(t=>t>=0 && t<frames).sort((a,b)=>a-b)
  for(const t of times){
    while(t>=pairs[i+1][0]) i++
    const [a,b]=pairs[i],[c,d]=pairs[i+1]
    slots.push(b)
    requests.push([t-a,c-a-1,d-b-1,cutMode],[t-a,c-a-1,d-b-1,rateMode])
  }
  const result=sample(requests)
  if(result[0]!==3) throw Error('Rebuild Genesis to enable timing edits')
  const edges=new Map([[frames,total]]),poses=new Map()
  times.forEach((t,j)=>{
    edges.set(t,slots[j]+result[1+j*2])
    poses.set(t,slots[j]+result[2+j*2])
  })
  // A shifted split can carry hidden source time past a canvas edge.
  // Extend the nearest timing segment with the same slope.
  for(const t of ticks) if(t<0 || t>=frames){
    const [a,b]=t<0?pairs[1]:pairs.at(-2)
    const ratio=t<0?b/a:(total-b)/(frames-a)
    const mapped=t<0?Math.round(t*ratio):total+Math.round((t-frames)*ratio)
    edges.set(t,mapped)
    poses.set(t,mapped)
  }
  return {edges,poses}
}

function convertLayer(l,frames,{edges,poses},label){
  const visible=layerRange(l,frames)
  const {first,last,fadeIn,fadeOut}=effectRange(l,frames)
  const begin=edges.get(first),end=edges.get(last+1)-1
  const left=edges.get(visible.first),right=edges.get(visible.last+1)-1
  const fail=reason=>{throw Error(label+' · '+reason+'. Allow more frames or move a marker.')}
  if(right<left) fail('Layer would disappear')
  // Attach keys on a trimmed edge to that edge. Keys beyond a trim
  // remain on the composition clock and still participate in collisions.
  const at=t=>{
    if(t===first) return begin
    if(t===last) return end
    if(t<first || t>last) return poses.get(t)
    return Math.max(begin,Math.min(end,poses.get(t)))
  }
  const out={...l}
  if(l.span){
    const span={...l.span}
    if('first' in span) span.first=left
    if('last' in span) span.last=right
    if('lead' in span) span.lead=left-begin
    if('trail' in span) span.trail=end-right
    if(fadeIn) span.fadeIn=at(first+fadeIn)-begin
    if(fadeOut) span.fadeOut=end-at(last-fadeOut)
    if(fadeIn && !span.fadeIn) fail('Fade in would disappear')
    if(fadeOut && !span.fadeOut) fail('Fade out would disappear')
    out.span=span
  }
  if(l.draw){
    out.draw=at(first+l.draw)-begin
    if(out.draw<=0) fail('Path reveal would disappear')
  }
  if(l.entrance){
    const e=out.entrance={...l.entrance}
    const gaps=l.text.split('\n').length-1
    if(gaps && e.stagger){
      e.stagger=Math.round((at(first+gaps*e.stagger)-begin)/gaps)
      if(e.stagger<=0) fail('Stagger would disappear')
    }
    e.duration=at(first+entranceLength(l))-begin-gaps*(e.stagger??0)
    if(e.duration<=0) fail('Line entrance would disappear')
  }
  if(l.tracks){
    out.tracks={}
    for(const [name,track] of Object.entries(l.tracks)){
      let prev=-1
      out.tracks[name]=track.map(k=>{
        const frame=at(k.frame)
        if(frame<=prev) fail((label===l.id?name+' keys':'Member keys')+' would collide at frame '+frame)
        prev=frame
        return {...k,frame}
      })
    }
  }
  if(JSON.stringify(out)===JSON.stringify(l)) return l
  if(l.locked) throw Error(l.id+' is locked. Unlock it before changing its timing.')
  return out
}

// The public entry point in document.js validates the entire result.
export function reschedule(doc,frames,markers,sample,roots){
  checkMarkers(doc.frames,frames,markers)
  if(roots && frames!==doc.frames) throw Error('Only a composition edit can change duration')
  if(frames===doc.frames && markers.every(([a,b])=>a===b)) return doc
  const chosen=new Set(timingLayers(doc,roots))
  const ticks=new Set()
  for(const l of chosen){
    const visible=layerRange(l,doc.frames)
    ticks.add(visible.first)
    ticks.add(visible.last+1)
    const {first,last,fadeIn,fadeOut}=effectRange(l,doc.frames)
    ticks.add(first)
    ticks.add(last+1)
    if(fadeIn) ticks.add(first+fadeIn)
    if(fadeOut) ticks.add(last-fadeOut)
    if(l.draw) ticks.add(first+l.draw)
    if(l.entrance){
      ticks.add(first+entranceLength(l))
      ticks.add(first+(l.text.split('\n').length-1)*(l.entrance.stagger??0))
    }
    for(const track of Object.values(l.tracks??{})) for(const key of track) ticks.add(key.frame)
  }
  const clock=clocks(doc.frames,frames,markers,ticks,sample)
  const groups=parents(roots??[])
  const layers=doc.layers.map(l=>chosen.has(l)?convertLayer(l,doc.frames,clock,groups.get(l.id)?.id??l.id):l)
  return {...doc,frames,layers}
}
