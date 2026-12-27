import {effectRange} from './pace.js'
import {attach,imageRefs} from './assets.js'
import {layerRange,positionLayer,validate} from './document.js'
import {parents} from './group.js'
import {convertTimes,rateMode} from './motion.js'

// Only top-level objects can be reused independently. Taking a child out
// of context would silently discard the controller's animated transform.
export function choices(doc){
  const owners=parents(doc.layers)
  return doc.layers.filter(l=>!owners.has(l.id) && !l.hidden).toReversed()
}

export function extract(doc,id){
  const root=choices(doc).find(l=>l.id===id)
  if(!root) throw Error('Select a visible group or ungrouped layer')
  const included=new Set([id,...(root.members??[])])
  const layers=doc.layers.filter(l=>included.has(l.id))
  if(layers.some(l=>l.hidden)) throw Error('Unhide all group members before copying')
  const {assets,audio,guides,...canvas}=doc
  const result={...canvas,title:root.name?.trim()||id,layers:structuredClone(layers)}
  const refs=imageRefs(layers)
  if(refs.length) result.assets=Object.fromEntries(refs.map(key=>[key,assets[key]]))
  return validate(result)
}

function allocate(existing,requested){
  const used=new Set(existing)
  // Reserve every free original ID before deriving suffixes for collisions.
  const names=new Map(requested.filter(id=>!used.has(id)).map(id=>[id,id]))
  for(const id of names.keys()) used.add(id)
  for(const id of requested){
    if(names.has(id)) continue
    for(let n=2;;n++){
      const suffix='_'+n
      const next=id.slice(0,64-suffix.length)+suffix
      if(used.has(next)) continue
      names.set(id,next)
      used.add(next)
      break
    }
  }
  return names
}

// One batch per import, independent of the preview scrubber. Convert
// absolute edges together so shared cuts and fade boundaries stay aligned.
function clock(clip,fps,sample){
  const last=clip.frames-1
  if(last*fps+Math.floor(clip.fps/2)>=65536*clip.fps) throw Error('Converted clip exceeds 65536 frames')
  if(fps===clip.fps) return tick=>tick
  const ticks=new Set([0,last])
  for(const l of clip.layers){
    const visible=layerRange(l,clip.frames)
    ticks.add(visible.first)
    ticks.add(visible.last)
    if(visible.trail) ticks.add(visible.last+1)
    const {first,last,fadeIn,fadeOut}=effectRange(l,clip.frames)
    for(const t of [first,last,first+fadeIn,last-fadeOut,first+(l.draw??0)]) ticks.add(t)
    if(l.entrance){
      ticks.add(l.entrance.duration)
      if(l.entrance.stagger && l.text.includes('\n')) ticks.add(l.entrance.stagger)
    }
    for(const track of Object.values(l.tracks??{})) for(const key of track) ticks.add(key.frame)
  }
  const list=[...ticks]
  // Hidden handles on a moved piece can fall outside this composition.
  // Signed times are mirrored through the same unsigned Omega clock.
  const mapped=convertTimes(list.map(Math.abs),clip.fps,fps,requests=>{
    const [check,...results]=sample([[1,1,2,rateMode],...requests])
    if(check!==2) throw Error('Rebuild Genesis to enable frame rate conversion')
    return results
  })
  const index=new Map(list.map((tick,i)=>[tick,tick<0?-mapped[i]:mapped[i]]))
  return tick=>index.get(tick)
}

function retime(l,frames,total,start,convert){
  const visible=layerRange(l,frames)
  const {first,last,fadeIn,fadeOut}=effectRange(l,frames)
  const at=t=>convert(t)+start
  const collision=what=>{throw Error(l.id+' · '+what+' at this frame rate. Choose Keep frames.')}
  if(l.span || start || at(frames-1)!==total-1){
    // Map the shared cut once so adjacent pieces cannot leave a gap.
    const span={...l.span,first:at(visible.first),last:visible.trail?at(visible.last+1)-1:at(visible.last)}
    if(span.last<span.first) collision('Piece disappears')
    if(visible.lead) span.lead=span.first-at(first)
    if(visible.trail) span.trail=at(last)-span.last
    if(fadeIn) span.fadeIn=at(first+fadeIn)-at(first)
    if(fadeOut) span.fadeOut=at(last)-at(last-fadeOut)
    if(fadeIn && !span.fadeIn || fadeOut && !span.fadeOut) collision('Fade too short')
    l.span=span
  }
  if(l.draw){
    l.draw=at(first+l.draw)-at(first)
    if(!l.draw) collision('Path reveal too short')
  }
  if(l.entrance){
    const e=l.entrance
    e.duration=convert(e.duration)
    if(e.stagger && l.text.includes('\n')){
      e.stagger=convert(e.stagger)
      if(!e.stagger) collision('Line stagger too short')
    }
    if(!e.duration || e.duration+(e.stagger??0)*(l.text.split('\n').length-1)>at(last)-at(first))
      collision('Line entrance cannot fit')
  }
  for(const [prop,track] of Object.entries(l.tracks??{})){
    let previous=-1
    for(const key of track){
      key.frame=at(key.frame)
      if(key.frame<=previous) collision(prop+' keys coincide')
      previous=key.frame
    }
  }
}

// Inputs are validated documents with checked image pixels. Nothing from
// the source project except the chosen part enters the new composition.
export function insert(doc,source,id,sample,{start=0,keepFrames=false,x,y,scale=1}={}){
  const clip=extract(source,id)
  if(!Number.isInteger(start) || start<0 || start>65535) throw Error('Choose a start frame from 0 to 65535')
  if(!Number.isFinite(scale) || scale<=0) throw Error('Use a positive scale')
  if(doc.layers.length+clip.layers.length>256) throw Error('Combined project exceeds 256 layers')
  const fps=keepFrames?clip.fps:doc.fps
  const convert=clock(clip,fps,sample)
  const last=start+convert(clip.frames-1)
  if(last>65535) throw Error('Insert would extend past frame 65535')
  const frames=Math.max(doc.frames,last+1)
  const names=allocate(doc.layers.map(l=>l.id),clip.layers.map(l=>l.id))
  const assets={...doc.assets}
  const refs=new Map(Object.entries(clip.assets??{}).map(([k,v])=>[k,attach(assets,v)]))
  const imported=clip.layers.map(l=>{
    const root=l.id===id
    l.id=names.get(l.id)
    if(l.members) l.members=l.members.map(key=>names.get(key))
    if(l.asset) l.asset=refs.get(l.asset)
    if(l.sequence) l.sequence=l.sequence.map(id=>refs.get(id))
    if(start || frames!==clip.frames || fps!==clip.fps) retime(l,clip.frames,frames,start,convert)
    if(!root) return l
    const dx=x===undefined?0:x-l.x,dy=y===undefined?0:y-l.y
    return positionLayer(l,scale,[l.x,l.y],dx,dy)
  })
  const next={...doc,frames,layers:[...doc.layers,...imported]}
  if(refs.size) next.assets=assets
  return {doc:validate(next),id:names.get(id),last}
}
