import {layerRange,shiftBounds,entranceLength} from '../src/document.js'

// Recalculate each draft from the original press. A trim never changes key
// times. A move uses the most distant keys as well as the visible endpoints.
const clamp=(value,min,max)=>Math.min(max,Math.max(min,value))

// Trimming a split exposes or hides more of the same shot. Once the
// original footage runs out, extending that side grows the source range.
export function trimSpan(layer,frames,edge,value){
  const {first,last,lead=0,trail=0}=layerRange(layer,frames)
  const span={...layer.span,[edge]:value}
  if('lead' in span || 'trail' in span){
    if(edge==='first') span.lead=Math.max(0,lead+value-first)
    if(edge==='last') span.trail=Math.max(0,trail+last-value)
  }
  return span
}

export function rangeGesture(layer,frames,edge,start) {
  const {first,last,fadeIn,fadeOut,lead=0,trail=0}=layerRange(layer,frames)
  const piece=layer.span && ('lead' in layer.span || 'trail' in layer.span)
  const minimum=piece?0:Math.max(fadeIn+fadeOut,entranceLength(layer),layer.draw??0)
  const {min,max}=shiftBounds(layer,frames)
  return delta=>{
    const id=layer.id
    if(edge){
      const frame=edge==='first'
        ?clamp(first+delta,Math.max(0,last+trail-65535),last-minimum)
        :clamp(last+delta,first+minimum,Math.min(frames-1,first-lead+65535))
      const span=trimSpan(layer,frames,edge,frame)
      const op=frame===(edge==='first'?first:last)?null:{op:'set',id,values:{span}}
      return {frame,op,span,offset:0}
    }
    const by=clamp(delta,min,max)
    const op=by?{op:'shift',id,by}:null
    return {frame:clamp(start,first,last)+by,op,span:{...layer.span,first:first+by,last:last+by},offset:by}
  }
}

export function positionBar(bar,range,frames) {
  const {first,last,fadeIn,fadeOut,lead=0,trail=0}=range
  const width=last-first
  const rise=width?(fadeIn-lead)*100/width:0
  const fall=width?(fadeOut-trail)*100/width:0
  bar.style.left=first*100/Math.max(1,frames-1)+'%'
  bar.style.right=frames===1?'0':(frames-1-last)*100/(frames-1)+'%'
  const start=-lead*100/Math.max(1,width)
  const end=100+trail*100/Math.max(1,width)
  bar.style.background=!width?'var(--bar)':'linear-gradient(to right,transparent '+start+'%,var(--bar) '+rise+'%,var(--bar) '+(100-fall)+'%,transparent '+end+'%)'
  bar.dataset.hint=first+' – '+last
  bar.classList.toggle('near-end',first>frames/2)
  bar.classList.toggle('instant',width===0 && frames>1)
}
