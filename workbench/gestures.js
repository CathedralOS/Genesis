import {$,clamp,error} from '../studio/ui.js'
import {rewire,appendClip} from './model.js'
import {duration,wires,curve} from './panels.js'
import {graphPoint} from './context.js'
import {stroke} from './render.js'

export function transform(s,factor=1,x=$('#map').clientWidth/2,y=$('#map').clientHeight/2){
  const p=s.pan,z=clamp(p.z*factor,.06,2.4)
  p.x=x+(p.x-x)*z/p.z;p.y=y+(p.y-y)*z/p.z;p.z=z
  $('#world').style.transform='translate('+p.x+'px,'+p.y+'px) scale('+z+')'
}
export function fit(s){
  const items=[...s.box.values()],w=$('#map').clientWidth,h=$('#map').clientHeight
  const x=Math.min(...items.map(b=>b.x)),y=Math.min(...items.map(b=>b.y))
  const dx=Math.max(...items.map(b=>b.x+204))-x,dy=Math.max(...items.map(b=>b.y+b.h))-y
  const z=clamp(Math.min((w-68)/dx,(h-102)/dy),.06,1.2)
  s.pan={x:(w-dx*z)/2-x*z,y:(h-dy*z)/2-y*z-10,z}
  transform(s)
}
export function gestures(s,{refresh,focus,change,load,transport,insert,run}){
  let last,drag
  const guard=fn=>e=>{try{fn(e)}catch(ex){error(ex);refresh()}}
  document.addEventListener('wheel',e=>{
    const map=e.target.closest('#map')
    if(!map) return
    e.preventDefault()
    const r=map.getBoundingClientRect()
    transform(s,e.deltaY<0?1.12:1/1.12,e.clientX-r.x,e.clientY-r.y)
  },{passive:false})
  document.ondragstart=e=>{
    drag=e.target.closest('[data-open]')?.dataset.open
    if(drag) e.dataTransfer.setData('text/plain',drag)
  }
  document.ondragend=()=>drag=null
  document.ondragover=e=>{
    e.preventDefault()
    if(e.dataTransfer.types.includes('Files')) document.body.classList.add('drop')
  }
  document.ondragleave=e=>{if(!e.relatedTarget) document.body.classList.remove('drop')}
  const at=e=>Math.round(Math.max(0,e.clientX-$('.strip').getBoundingClientRect().left-49)*s.p.fps/s.px)
  document.ondrop=guard(e=>{
    e.preventDefault();document.body.classList.remove('drop')
    if(dialog.open) return
    if(e.dataTransfer.files.length) return load([...e.dataTransfer.files],s.graph&&e.target.closest('#map')?{point:graphPoint(s,e)}:{}).catch(error)
    const lane=e.target.closest('.lane')
    if(lane&&drag) insert(drag,lane.dataset.lane,at(e))
    drag=null
  })
  document.onpointerdown=guard(e=>{
    if(e.button!==0||dialog.open||s.pointer||!s.p) return
    const target=e.target,x=e.clientX,y=e.clientY,n=s.p.nodes.get(s.id)
    const capture=(move,end)=>{
      e.preventDefault()
      transport.stop()
      target.setPointerCapture(e.pointerId)
      s.pointer=true
      const finish=()=>{
        s.pointer=false
        target.onpointermove=target.onpointerup=target.onpointercancel=null
      }
      target.onpointermove=guard(move)
      target.onpointerup=guard(ev=>{finish();end(ev)})
      target.onpointercancel=()=>{finish();refresh()}
    }
    if(target.closest('#map')&&!target.closest('.pages')){
      const node=target.closest('.node'),pan={...s.pan}
      if(!node){
        capture(ev=>{s.pan.x=pan.x+ev.clientX-x;s.pan.y=pan.y+ev.clientY-y;transform(s)},()=>{})
        return
      }
      const id=node.dataset.node,b=s.box.get(id),pos={...b}
      if(target.matches('.out')){
        const r=$('#world').getBoundingClientRect()
        capture(ev=>{
          const d=curve(b.x+204,b.y+63,(ev.clientX-r.x)/pan.z,(ev.clientY-r.y)/pan.z)
          $('#lines').innerHTML=wires(s)+'<path class="lit" d="'+d+'"/>'
        },ev=>{
          $('#lines').innerHTML=wires(s)
          const over=document.elementFromPoint(ev.clientX,ev.clientY)
          const port=over?.closest('[data-index]'),dest=over?.closest('.node')?.dataset.node
          if(port){
            const to=port.closest('.node').dataset.node
            change(p=>rewire(p,p.nodes.get(to),+port.dataset.index,id),()=>focus(to,true))
          }else if(dest&&s.p.nodes.get(dest).clips){
            change(p=>appendClip(p,p.nodes.get(dest),id),()=>{focus(dest,true);s.pan=null})
          }else if(!dest&&over?.closest('#map')){
            run('extend',{source:id,point:graphPoint(s,ev)})
          }
        })
        return
      }
      let moved=false
      capture(ev=>{
        if(s.scope||Math.hypot(ev.clientX-x,ev.clientY-y)<4&&!moved) return
        moved=true
        b.x=Math.round(pos.x+(ev.clientX-x)/pan.z)
        b.y=Math.round(pos.y+(ev.clientY-y)/pan.z)
        node.style.left=b.x+'px';node.style.top=b.y+'px'
        $('#lines').innerHTML=wires(s)
      },()=>{
        if(moved) change(p=>p.nodes.get(id).pos=[b.x,b.y],()=>focus(id,true))
        else{
          const now=performance.now(),edit=last?.id===id&&now-last.at<420
          last={id,at:now}
          focus(id,!edit);refresh()
        }
      })
    }else if(target.matches('.paint')){
      const rect=target.getBoundingClientRect()
      const point=ev=>[clamp(Math.round((ev.clientX-rect.x)*n.w/rect.width),0,n.w),clamp(Math.round((ev.clientY-rect.y)*n.h/rect.height),0,n.h)]
      const op={mode:s.tool,width:s.width,color:s.color,points:point(e)},ctx=target.getContext('2d')
      stroke(ctx,op)
      capture(ev=>{
        const xy=point(ev)
        if(xy[0]===op.points.at(-2)&&xy[1]===op.points.at(-1)) return
        stroke(ctx,{...op,points:[...op.points.slice(-2),...xy]})
        op.points.push(...xy)
      },()=>change((p,n)=>n.strokes.push(op)))
    }else if(target.closest('#wave')){
      const r=$('#wave').getBoundingClientRect()
      const where=ev=>clamp((ev.clientX-r.x)/r.width,0,1)*duration(s.p,n)
      const t=where(e)
      s.selection=null;transport.seek(t)
      capture(ev=>{
        const b=where(ev)
        if(Math.abs(b-t)>.001) s.selection=[Math.min(t,b),Math.max(t,b)]
        transport.cursor()
      },()=>{if(s.selection) transport.seek(s.selection[0])})
    }else if(target.closest('#tracks')){
      const el=target.closest('.clip')
      if(!el){
        if(!target.closest('.strip')||target.matches('strong')) return
        transport.seek(at(e)/s.p.fps)
        capture(ev=>transport.seek(at(ev)/s.p.fps),()=>{})
        return
      }
      const index=+el.dataset.clip,c=n.clips[index],end=target.dataset.end
      let delta=0
      capture(ev=>{
        const d=Math.round((ev.clientX-x)*s.p.fps/s.px)
        delta=end==='left'?clamp(d,-Math.min(c.at,c.first),c.length-1):end==='right'?Math.max(d,1-c.length):Math.max(d,-c.at)
        el.style.left=(49+(c.at+(end==='right'?0:delta))*s.px/s.p.fps)+'px'
        el.style.width=Math.max(3,(c.length+(end==='left'?-delta:end==='right'?delta:0))*s.px/s.p.fps)+'px'
      },ev=>{
        s.clip=index
        const dest=document.elementFromPoint(ev.clientX,ev.clientY)?.closest('.lane')?.dataset.lane??c.lane
        if(!delta&&dest===c.lane){
          if(last?.clip===index&&performance.now()-last.at<420) focus(c.ref)
          last={clip:index,at:performance.now()}
          refresh();return
        }
        change((p,n)=>{
          const m=n.clips[index]
          if(end!=='right') m.at+=delta
          if(!end) m.lane=dest
          else m.rule='hold trim '+(m.first+(end==='left'?delta:0))+'..'+(m.first+m.length+(end==='right'?delta:0))
        })
      })
    }
  })
}
