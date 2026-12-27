import {positionLayer,validate} from './document.js'
import {parents} from './group.js'

export const anchors=['top-left','top','top-right','left','center','right','bottom-left','bottom','bottom-right']
export const modes=['fit','fill','width','height','actual']
export const defaultPlacement={mode:'fit',anchor:'center',zoom:100,dx:0,dy:0}
const fields=Object.keys(defaultPlacement)
const within=(v,min,max)=>Number.isFinite(v) && v>=min && v<=max

function checkFields(obj,allowed){
  if(!obj || typeof obj!=='object' || Array.isArray(obj)) throw Error('Expected a reframe settings object')
  for(const key of Object.keys(obj)) if(!allowed.includes(key)) throw Error('Unknown reframe field '+key)
}

function readPlacement(input,specific=false){
  checkFields(input,specific?['id',...fields]:fields)
  const rule={...defaultPlacement,...input}
  if(!modes.includes(rule.mode)) throw Error('Choose fit, fill, width, height or actual')
  if(!anchors.includes(rule.anchor)) throw Error('Choose one of the nine canvas anchors')
  if(!within(rule.zoom,1,10000)) throw Error('Use a zoom between 1% and 10000%')
  if(!within(rule.dx,-32768,32768) || !within(rule.dy,-32768,32768)) throw Error('Use offsets within ±32768 px')
  return rule
}

// The plan is a reusable local canvas operation. It holds no artwork,
// text, references to files, or per-frame changes. Overrides are complete
// placements relative to the original canvas, independent of the base.
export function settings(doc,plan){
  checkFields(plan,['reframe','width','height','base','overrides'])
  const {reframe,width,height,base={},overrides=[]}=plan
  if(reframe!==1) throw Error('Expected a Genesis reframe plan, version 1')
  if(![width,height].every(v=>Number.isInteger(v) && within(v,1,4096)))
    throw Error('Use whole dimensions from 1 to 4096 px')
  if(!Array.isArray(overrides) || overrides.length>256) throw Error('Use up to 256 placements')
  const roots=new Map(targets(doc).map(l=>[l.id,l]))
  const entries=overrides.map(item=>{
    const rule=readPlacement(item,true)
    if(!roots.delete(rule.id)) throw Error('Use each visible unlocked group or ungrouped layer once. Check '+String(rule.id))
    return rule
  })
  return {reframe,width,height,base:readPlacement(base),overrides:entries}
}

export function targets(doc){
  const owners=parents(doc.layers)
  return doc.layers.filter(l=>!owners.has(l.id) && !l.locked && !l.hidden)
}

// Same normalized source and destination anchor. Zoom is relative to
// the chosen size mode. Only the final offset uses destination pixels.
export function placement(doc,plan,rule){
  const x=plan.width/doc.width,y=plan.height/doc.height
  const ratio={fit:Math.min(x,y),fill:Math.max(x,y),width:x,height:y,actual:1}[rule.mode]
  const scale=ratio*(rule.zoom/100)
  const index=anchors.indexOf(rule.anchor)
  const width=doc.width*scale,height=doc.height*scale
  const dx=(plan.width-width)*(index%3)/2+rule.dx
  const dy=(plan.height-height)*Math.floor(index/3)/2+rule.dy
  return {scale,dx,dy,width,height}
}

export function reframe(doc,input){
  const plan=settings(doc,input)
  const {width,height}=plan
  const base=placement(doc,plan,plan.base)
  const overrides=new Map(plan.overrides.map(rule=>[rule.id,placement(doc,plan,rule)]))
  const owners=parents(doc.layers)
  // Change the canvas coordinate system once per root, including hidden
  // and locked roots. Local poses, mask geometry and pivots stay intact.
  const layers=doc.layers.map(l=>{
    if(owners.has(l.id)) return l
    const {scale,dx,dy}=overrides.get(l.id)??base
    if(scale===1 && dx===0 && dy===0) return l
    return positionLayer(l,scale,[0,0],dx,dy)
  })
  return validate({...doc,width,height,layers})
}
