import {parents} from './group.js'
import {layerRange} from './pace.js'

export function nextPiece(layers,id){
  const used=new Set(layers.map(l=>l.id))
  for(let i=2;;i++){
    const suffix='_'+i
    const next=id.slice(0,64-suffix.length)+suffix
    if(!used.has(next)) return next
  }
}

// Keep the entire original effect clock and all control points. Interpolating
// an extra key at the seam would change the tangents of eased segments.
export function splitLayers(doc,layer,frame,newId){
  if(layer.type==='group') throw Error('Select a member to split inside its group')
  const group=parents(doc.layers).get(layer.id)
  if(layer.locked || group?.locked) throw Error('Unlock the layer and its group before splitting')
  if(typeof newId!=='string' || !/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(newId) || doc.layers.some(l=>l.id===newId))
    throw Error('Choose a new, unused layer ID for the second piece')
  const {first,last,lead=0,trail=0}=layerRange(layer,doc.frames)
  if(!Number.isInteger(frame) || frame<=first || frame>last)
    throw Error('Split after the first frame and within the selected layer')
  const left={...layer,span:{...layer.span,first,last:frame-1,trail:trail+last-frame+1}}
  const right={...structuredClone(layer),id:newId,span:{...layer.span,first:frame,last,lead:lead+frame-first}}
  if(layer.name){
    const suffix=' · '+frame
    right.name=layer.name.slice(0,512-suffix.length).toWellFormed()+suffix
  }
  return doc.layers.flatMap(l=>{
    if(l===layer) return [left,right]
    if(l===group) return [{...l,members:l.members.flatMap(id=>id===layer.id?[id,newId]:[id])}]
    return [l]
  })
}
