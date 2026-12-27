import {cropWindow} from './crop.js'
import {parents} from './group.js'
import {maskClip} from './mask.js'
import {svgPaint} from './paint.js'
import {pathData,strokeData} from './path.js'
import {atFrame} from './document.js'

import {imageInfo} from './assets.js'

const xml = str => str.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const anchors={left:'start',center:'middle',right:'end'}
const fonts = {sans:'Liberation Sans, Arial, sans-serif',serif:'Liberation Serif, Georgia, serif',mono:'Liberation Mono, Courier New, monospace'}

function draw(l,doc,prefix,opacity) {
  const pose=l.world??l
  const transform = 'translate('+pose.x+' '+pose.y+') rotate('+pose.rotation+') scale('+pose.scale+')'
  if (l.type==='image') {
    const {width,height}=imageInfo(doc.assets[l.asset])
    let sx=l.width/width, sy=l.height/height
    let offset=''
    if(l.fit==='cover'){
      const {scale,dx,dy}=cropWindow(l,{width,height})
      sx=sy=scale
      if(dx || dy) offset='translate('+dx+' '+dy+') '
    }else if(l.fit!=='stretch') sx=sy=Math.min(sx,sy)
    const image='<use xlink:href="#'+prefix+l.asset+'" transform="'+offset+'scale('+sx+' '+sy+')"/>'
    return '<g data-layer="'+l.id+'" transform="'+transform+'" opacity="'+opacity+'">'+image+'</g>'
  }
  let shape
  if(l.type==='path'){
    const outline=strokeData(l.points,l.closed,l.drawProgress??1)
    const fill=l.fill==='none'?'':'<path stroke="none" d="'+pathData(l.points,l.closed)+'"/>'
    const stroke=outline && l.stroke && l.strokeWidth?
      '<path fill="none" stroke-linejoin="round" stroke-linecap="round" d="'+outline+'"/>':''
    shape=fill+stroke
    if(!shape) return ''
  } else if (l.type === 'text') {
    // Old one-line documents rely on SVG collapsing ordinary spaces.
    const whitespace=l.lines.length>1?' xml:space="preserve"':''
    const style='font-family="'+fonts[l.font]+'" font-weight="'+l.weight+'" font-size="'+l.size+
      '" letter-spacing="'+l.spacing+'" text-anchor="'+anchors[l.align]+'"'+whitespace
    shape=l.lines.filter(line=>line.opacity>0 && line.text.length).map(line=>
      '<text '+style+' y="'+line.y+'" opacity="'+line.opacity+'">'+xml(line.text)+'</text>'
    ).join('')
    if(!shape) return ''
  } else if (l.type === 'rect') {
    shape = '<rect x="'+(-l.width/2)+'" y="'+(-l.height/2)+'" width="'+l.width+'" height="'+l.height+'" rx="'+l.radius+'"/>'
  } else {
    shape = Array.from({length:l.copies},(_,i)=>'<ellipse transform="rotate('+(i*l.turn)+')" rx="'+l.width/2+'" ry="'+l.height/2+'"/>').join('')
  }
  const {defs,attrs}=svgPaint(l,prefix)
  const paint=Object.entries({...attrs,'stroke-width':l.strokeWidth}).map(([k,v])=>k+'="'+v+'"').join(' ')
  return (defs?'<defs>'+defs+'</defs>':'')+'<g data-layer="'+l.id+'" transform="'+transform+'" opacity="'+opacity+'" '+paint+'>'+shape+'</g>'
}

// Only pass validated Genesis documents. No user-authored markup is supported.
export function svg(doc,frame,sample,source=encoded=>"data:image/png;base64,"+encoded,output=doc,prefix='') {
  const {width:w,height:h,background}=doc
  const poses=atFrame(doc,frame,sample)
  const owners=parents(poses)
  const layers=poses.filter(l=>l.type!=='group' && !l.hidden && l.exposure!==0)
  // Include only visible references. In particular, a scoped preview may
  // have access to the original asset table but must never emit all of it.
  const refs=new Set(layers.filter(l=>l.type==='image').map(l=>l.asset))
  let defs=''
  const clips=new Map()
  // Intersect clips in canvas coordinates. Nested isolation groups can
  // truncate a large off-canvas layer in resvg. Keep opacity and clipping
  // on one paint group while preserving interleaved members' paint order.
  function clip(layer,parent){
    if(!layer?.mask) return parent
    const id=prefix+'mask-'+layer.id
    if(!clips.has(id)) clips.set(id,maskClip(layer,id,w,h,parent))
    return id
  }
  const content=layers.map(l=>{
    let id=clip(l,clip(owners.get(l.id)))
    if(l.type==='image' && l.fit==='cover'){
      const x=l.width/2,y=l.height/2
      const crop={...l,mask:{points:[[-x,-y],[x,-y],[x,y],[-x,y]]}}
      const key=prefix+'crop-'+l.id
      clips.set(key,maskClip(crop,key,w,h,id))
      id=key
    }
    if(!id) return draw(l,doc,prefix,l.effectiveOpacity)
    const art=draw(l,doc,prefix,1)
    return art?'<g clip-path="url(#'+id+')" opacity="'+l.effectiveOpacity+'">'+art+'</g>':''
  }).join('')
  defs+=Array.from(clips.values()).join('')
  for(const id of refs){
    const encoded=doc.assets[id]
    const {width,height}=imageInfo(encoded)
    defs+='<image id="'+prefix+id+'" x="'+(-width/2)+'" y="'+(-height/2)+'" width="'+width+'" height="'+height+'" xlink:href="'+source(encoded)+'"/>'
  }
  return '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="'+output.width+'" height="'+output.height+'" preserveAspectRatio="none" viewBox="0 0 '+w+' '+h+'">'+
    (doc.transparent?'':'<rect width="100%" height="100%" fill="'+background+'"/>')+
    (defs?'<defs>'+defs+'</defs>':'')+content+'</svg>'
}

// Inline previews share one HTML document, so fragment references need
// distinct IDs even while comparing multiple versions of the same layer.
let sequence=0
export function inlineSvg(doc,frame,sample,source){
  return svg(doc,frame,sample,source,doc,'view'+(++sequence)+'-')
}
