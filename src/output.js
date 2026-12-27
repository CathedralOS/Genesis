import {imageRefs} from './assets.js'
import {visibleLayers,groupMembers} from './group.js'

// Build a render-only view from already chosen artwork. A member still
// needs its parent transform. No siblings or unused image bytes are needed.
export function includeContext(doc,view){
  const selected=new Set(view.layers.map(l=>l.id))
  for(const group of doc.layers){
    if(group.type!=='group' || selected.has(group.id)) continue
    const members=group.members.filter(id=>selected.has(id))
    if(members.length) view.layers.push({...group,members})
  }
  const images=imageRefs(view.layers)
  if(images.length) view.assets=Object.fromEntries(images.map(id=>[id,doc.assets[id]]))
  return view
}

// Local exports deliberately allow locked, visible artwork. Model previews
// use their own authorization before including the same rendering context.
export function overlayChoices(doc){
  const visible=new Set(visibleLayers(doc).map(l=>l.id))
  return doc.layers.filter(l=>visible.has(l.id) || l.members?.some(id=>visible.has(id)))
}

export function outputView(doc,{isolate,transparent}={}){
  if(isolate===undefined) return transparent===undefined?doc:{...doc,transparent}
  const root=overlayChoices(doc).find(l=>l.id===isolate)
  if(!root) throw Error('Choose a visible layer or group to isolate')
  const {width,height,frames,fps,background}=doc
  const layers=root.type==='group'?groupMembers(doc,root).filter(l=>!l.hidden):[root]
  return includeContext(doc,{width,height,frames,fps,background,layers,transparent:true})
}
