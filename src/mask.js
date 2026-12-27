import {pathData,pointIndex,pointTrack} from './path.js'

export const maskTrackPattern=/^mask:(0|[1-9]\d{0,2})$/
export const maskTrack=index=>'mask:'+index
export function maskIndex(property){
  const match=typeof property==='string' && property.match(maskTrackPattern)
  return match?Number(match[1]):-1
}
export const maskTracks=layer=>Object.keys(layer.tracks??{}).filter(k=>maskIndex(k)>=0)
  .sort((a,b)=>maskIndex(a)-maskIndex(b))

export function withoutMaskKeys(layer){
  return Object.fromEntries(Object.entries(layer.tracks??{}).filter(([key])=>maskIndex(key)<0))
}

export function maskFields(layer){
  const tracks=Object.fromEntries(maskTracks(layer).map(key=>[key,layer.tracks[key]]))
  return {id:layer.id,mask:layer.mask,tracks}
}

// The pen edits a temporary path in place of the mask. Translate only
// the mask tracks so a masked path can animate both contours independently.
export function maskPath(layer){
  const tracks={}, {x,y,scale,rotation,id}=layer
  for(const [name,keys] of Object.entries(layer.tracks??{})){
    const index=maskIndex(name)
    if(index>=0) tracks[pointTrack(index)]=keys
    else if(['x','y','scale','rotation'].includes(name)) tracks[name]=keys
  }
  return {id,type:'path',fill:'none',x,y,scale:scale??1,rotation:rotation??0,tracks,
    points:layer.mask?.points??[],closed:true}
}

export function maskValues(layer,state){
  const tracks=withoutMaskKeys(layer)
  for(const [key,keys] of Object.entries(state?.tracks??{})){
    const index=pointIndex(key)
    if(index>=0) tracks[maskTrack(index)]=keys
  }
  const mask=state?{points:state.points}:{}
  if(state?.invert) mask.invert=true
  const changed=maskTracks(layer).length || Object.keys(tracks).some(k=>maskIndex(k)>=0)
  return changed?{mask,tracks}:{mask}
}

// Convert local anchors into canvas coordinates before clipping. This
// keeps the outside rectangle fixed even on a rotating, scaled member.
export function maskClip(layer,id,width,height,parent){
  const {x,y,rotation,scale}=layer.world??layer
  const a=rotation*Math.PI/180,c=Math.cos(a)*scale,s=Math.sin(a)*scale
  const points=layer.mask.points.map(p=>{
    const out=[]
    for(let i=0;i<p.length;i+=2){
      out.push((i?0:x)+p[i]*c-p[i+1]*s,(i?0:y)+p[i]*s+p[i+1]*c)
    }
    return out
  })
  const outside=layer.mask.invert?'M0 0H'+width+'V'+height+'H0Z':''
  const inherit=parent?' clip-path="url(#'+parent+')"':''
  return '<clipPath id="'+id+'" clipPathUnits="userSpaceOnUse"'+inherit+'><path clip-rule="evenodd" fill-rule="evenodd" d="'+
    outside+pathData(points,true)+'"/></clipPath>'
}

// Mask-only previews contain a single solid rectangle. Project the
// authorized coordinates into a fixed board, fitting the original keys
// once so a proposed translation or change of scale remains visible.
export function maskBoard(layer,reference,frames,fps){
  const {points}=reference.mask
  const keys=Object.values(maskFields(reference).tracks).flatMap(t=>t.map(k=>k.value))
  let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity
  for(const p of [...points,...keys]){
    for(let i=0;i<p.length;i+=2){
      const x=p[i]+(i?p[0]:0),y=p[i+1]+(i?p[1]:0)
      left=Math.min(left,x);right=Math.max(right,x)
      top=Math.min(top,y);bottom=Math.max(bottom,y)
    }
  }
  const width=640,height=480,scale=Math.min(4,480/(right-left),360/(bottom-top))
  const project=p=>p.map((v,i)=>{
    if(i>1) return v*scale
    return i?height/2+(v-(top+bottom)/2)*scale:width/2+(v-(left+right)/2)*scale
  })
  const {mask,tracks}=maskFields(layer)
  const projected=Object.fromEntries(Object.entries(tracks).map(([key,track])=>[key,
    track.map(k=>({...k,value:project(k.value)}))]))
  return {width,height,frames,fps,background:'#1b1d24',layers:[
    {id:'silhouette',type:'rect',x:0,y:0,width:2*width,height:2*height,fill:'#dbfc79',
      mask:{...mask,points:mask.points.map(project)},tracks:projected}
  ]}
}
