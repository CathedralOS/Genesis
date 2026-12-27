// Motion groups can transform and clip their members. Membership leaves every paint slot
// and every local key in place, even for nonadjacent layers.
export function parents(layers){
  const map=new Map()
  for(const group of layers){
    if(group.type!=='group') continue
    for(const id of group.members) map.set(id,group)
  }
  return map
}

export function validateGroups(layers){
  const paint=new Set(layers.filter(l=>l.type!=='group').map(l=>l.id))
  const taken=new Set()
  for(const group of layers){
    if(group.type!=='group') continue
    for(const id of group.members){
      if(!paint.has(id)) throw Error(group.id+' needs existing artwork as members')
      if(taken.has(id)) throw Error(id+' can belong to only one group, once')
      taken.add(id)
    }
  }
}

export function groupMembers(doc,group){
  const ids=new Set(group.members)
  return doc.layers.filter(layer=>ids.has(layer.id))
}

export function availableGroup(doc,group){
  return group?.type==='group' && !group.locked && !group.hidden &&
    groupMembers(doc,group).every(l=>!l.locked && !l.hidden)
}

export function freeLayers(doc){
  const owners=parents(doc.layers)
  return doc.layers.filter(l=>l.type!=='group' && !owners.has(l.id))
}

export function worldTransform(layer,group){
  const [px,py]=group.pivot
  if(group.rotation===0 && group.scale===1){
    return {x:layer.x+(group.x-px),y:layer.y+(group.y-py),scale:layer.scale,rotation:layer.rotation}
  }
  const angle=group.rotation*Math.PI/180
  const c=Math.cos(angle),s=Math.sin(angle)
  const x=(layer.x-px)*group.scale,y=(layer.y-py)*group.scale
  return {
    x:group.x+c*x-s*y,y:group.y+s*x+c*y,
    scale:group.scale*layer.scale,rotation:group.rotation+layer.rotation
  }
}

// A canvas drag of a member changes its local position. The inverse only
// needs the linear component because both positions share the same pivot.
export function localDelta(dx,dy,group){
  if(!group) return [dx,dy]
  const angle=group.rotation*Math.PI/180
  const c=Math.cos(angle),s=Math.sin(angle)
  return [(c*dx+s*dy)/group.scale,(c*dy-s*dx)/group.scale]
}

export function composeGroups(layers){
  const owners=parents(layers)
  for(const l of layers){
    const group=owners.get(l.id)
    if(!group) continue
    l.world=worldTransform(l,group)
    l.effectiveOpacity*=group.effectiveOpacity
    if(group.hidden || group.exposure===0) l.exposure=0
  }
}

export function visibleLayers(doc){
  const owners=parents(doc.layers)
  return doc.layers.filter(l=>l.type!=='group' && !l.hidden && !owners.get(l.id)?.hidden)
}
