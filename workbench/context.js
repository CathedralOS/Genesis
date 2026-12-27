import {$,btn,esc,clamp,dialog} from '../studio/ui.js'
import {effects,visual,audible,inputs} from './model.js'

export const compatible=n=>Object.entries(effects).filter(([op])=>
  ['gain','mix'].includes(op)?audible(n):visual(n))

export function graphPoint(s,e){
  const rect=($('#map')||$('.view')).getBoundingClientRect(),{x,y,z}=s.pan??{x:0,y:0,z:1}
  return [Math.round((e.clientX-rect.x-x)/z),Math.round((e.clientY-rect.y-y)/z)]
}

// Adding to an open graph is a spatial edit. Keep the existing boxes at
// their current locations, including those that were automatically laid out.
export function placeAdded(s,p,{point,source}={}){
  if(!s.graph||!s.p||(!s.p.nodes.size&&!point)) return
  const added=[...p.nodes.values()].filter(n=>!s.p.nodes.has(n.id))
  if(!added.length) return
  const boxes=new Map(s.box)
  const map=$('#map')||$('.view')
  const pan=s.pan??{x:0,y:0,z:1}
  const minX=-pan.x/pan.z,minY=-pan.y/pan.z
  const maxX=minX+map.clientWidth/pan.z,maxY=minY+map.clientHeight/pan.z
  if(!s.scope) for(const [id,b] of boxes) p.nodes.get(id).pos=[Math.round(b.x),Math.round(b.y)]
  for(const n of added){
    const origin=boxes.get(source??inputs(n)[0])
    const h=151+Math.min(6,inputs(n).length)*23
    const [x,y]=point??(origin?[origin.x+280,origin.y]:[(minX+maxX-204)/2,(minY+maxY-h)/2])
    const occupied=(x,y)=>{
      for(const b of boxes.values()) if(x<b.x+224&&x+224>b.x&&y<b.y+b.h+20&&y+h+20>b.y) return true
      return false
    }
    // Prefer a visible open slot. Never pan the viewport to reveal it.
    let best,score=Infinity
    for(let ring=0;ring<=Math.ceil(Math.sqrt(boxes.size))+2;ring++){
      for(let i=-ring;i<=ring;i++) for(let j=-ring;j<=ring;j++){
        if(Math.max(Math.abs(i),Math.abs(j))!==ring) continue
        const a=Math.round(x+i*254),b=Math.round(y+j*(h+50))
        const penalty=a<minX||a+204>maxX||b<minY||b+h>maxY?1000000:0
        const distance=penalty+i*i+j*j
        if(distance<score&&!occupied(a,b)){best=[a,b];score=distance}
      }
      if(score<1000000||ring>=3&&best) break
    }
    n.pos=best??[Math.round(x),Math.round(y)]
    boxes.set(n.id,{x:n.pos[0],y:n.pos[1],h})
  }
  return {pan,boxes,added}
}

export function graphMenu(s,run){
  let menu
  function close(){menu?.remove();menu=null}
  document.addEventListener('contextmenu',e=>{
    close()
    if(!s.graph||!s.p||dialog.open||!e.target.closest('#map,.view .empty')) return
    e.preventDefault()
    const over=e.target.closest('[data-node]')?.dataset.node
    const src=s.p.nodes.get(over??s.id)
    const context={source:src?.id,point:over?undefined:graphPoint(s,e)}
    menu=document.createElement('div')
    menu.id='context'
    menu.setAttribute('role','menu')
    menu.innerHTML=btn('image','Image','New image')+btn('title','Type','New title')+btn('timeline','Clapperboard','New timeline')+
      btn('import','FolderOpen','Import media')+(src?'<h4>From '+esc(src.label)+'</h4>'+
      compatible(src).map(([op,o])=>btn('addEffect '+op,'Workflow',o.title)).join('')+
      (src.type==='image'&&!src.stale?btn('request','ArrowUpRight','Request image edit'):'')+btn('wrap','Clapperboard','Create timeline from output')+btn('fork','GitFork','Fork'):'')
    document.body.append(menu)
    menu.style.left=clamp(e.clientX,6,innerWidth-menu.offsetWidth-6)+'px'
    menu.style.top=clamp(e.clientY,6,innerHeight-menu.offsetHeight-6)+'px'
    const items=[...menu.querySelectorAll('button')]
    for(const item of items) item.setAttribute('role','menuitem')
    menu.onclick=ev=>{
      ev.stopPropagation()
      const cmd=ev.target.closest('[data-do]')?.dataset.do
      if(cmd){close();run(cmd,context)}
    }
    menu.onkeydown=ev=>{
      ev.stopPropagation()
      if(ev.key==='Escape'||ev.key==='Tab') close()
      if(['ArrowDown','ArrowUp'].includes(ev.key)){
        ev.preventDefault()
        items[(items.indexOf(document.activeElement)+(ev.key==='ArrowDown'?1:-1)+items.length)%items.length].focus()
      }
    }
    items[0].focus({preventScroll:true})
  })
  document.addEventListener('pointerdown',e=>{if(!menu?.contains(e.target)) close()},true)
  document.addEventListener('wheel',close,true)
  window.addEventListener('blur',close)
  window.addEventListener('resize',close)
  return close
}
