import {parents} from './group.js'
import {effectRange,layerRange} from './pace.js'

// Group members keep their own paint slots and source clocks. A controller
// can further restrict visibility, so never roll past its outer edge.
export function rollCuts(doc){
  const owners=parents(doc.layers),cuts=new Map()
  function add(from,side,layer){
    if(from<=0 || from>=doc.frames) return
    if(!cuts.has(from)) cuts.set(from,{from,outgoing:[],incoming:[]})
    cuts.get(from)[side].push(layer.id)
  }
  for(const layer of doc.layers){
    const owner=owners.get(layer.id)
    if(layer.type==='group' || layer.locked || layer.hidden || owner?.locked || owner?.hidden) continue
    const {first,last}=layerRange(layer,doc.frames)
    const parent=layerRange(owner??{},doc.frames)
    if(last>=parent.first && last<=parent.last) add(last+1,'outgoing',layer)
    if(first>=parent.first && first<=parent.last) add(first,'incoming',layer)
  }
  return [...cuts.values()].filter(c=>c.incoming.length && c.outgoing.length).sort((a,b)=>a.from-b.from)
}

export function rollLimits(doc,{outgoing,incoming,from}){
  if(!Number.isInteger(from) || from<=0 || from>=doc.frames) throw Error('Choose an interior cut frame')
  for(const side of [outgoing,incoming]){
    if(!Array.isArray(side) || !side.length || side.length>255) throw Error('Select at least one layer on each side')
  }
  if(new Set([...outgoing,...incoming]).size!==outgoing.length+incoming.length)
    throw Error('Use each layer once in a roll')
  const cut=rollCuts(doc).find(c=>c.from===from)
  if(!cut || !outgoing.every(id=>cut.outgoing.includes(id)) || !incoming.every(id=>cut.incoming.includes(id)))
    throw Error('Choose visible, unlocked layers ending and starting at the same cut')
  const owners=parents(doc.layers)
  let min=1,max=doc.frames-1
  for(const layer of doc.layers){
    const left=outgoing.includes(layer.id)
    if(!left && !incoming.includes(layer.id)) continue
    const visible=layerRange(layer,doc.frames), source=effectRange(layer,doc.frames)
    const parent=layerRange(owners.get(layer.id)??{},doc.frames)
    // At least one visible frame must remain on both sides. Never shift an
    // existing fade or restart playback to invent additional source time.
    if(left){
      min=Math.max(min,visible.first+1,parent.first+1)
      max=Math.min(max,parent.last+1,source.fadeOut?source.last+1:source.first+65536)
    }else{
      const fixed=source.fadeIn || layer.sequence || layer.draw || layer.entrance
      min=Math.max(min,parent.first,fixed?source.first:source.last-65535)
      max=Math.min(max,visible.last,parent.last)
    }
  }
  return {min,max}
}

export function rollLayers(doc,op){
  const {min,max}=rollLimits(doc,op)
  const {from,to,outgoing,incoming}=op
  if(!Number.isInteger(to) || to<min || to>max) throw Error('Move the cut to a frame from '+min+' to '+max)
  if(from===to) throw Error('Choose a different cut frame')
  return doc.layers.map(layer=>{
    const left=outgoing.includes(layer.id)
    if(!left && !incoming.includes(layer.id)) return layer
    const {first,last}=effectRange(layer,doc.frames)
    const span=left?{...layer.span,last:to-1,trail:Math.max(0,last+1-to)}:
      {...layer.span,first:to,lead:Math.max(0,to-first)}
    return {...layer,span}
  })
}
