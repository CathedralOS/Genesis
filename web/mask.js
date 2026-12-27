import {pointTrack,pointTracks,maxCoordinate} from '../src/path.js'
import {upsertKey} from '../src/document.js'

const tidy=n=>Math.round(n*100)/100

// Map the displayed artwork back into the pen's own coordinates. Group
// members can be rotated independently, so measure all four corners.
export function boundsForMask(root,group,target,doc){
  const inverse=group.getScreenCTM().inverse()
  const ids=new Set(target.members??[target.id])
  const corners=[]
  for(const item of root.querySelectorAll('[data-layer]')){
    if(!ids.has(item.dataset.layer)) continue
    const box=item.getBBox()
    const transform=inverse.multiply(item.getScreenCTM())
    for(const x of [box.x,box.x+box.width]) for(const y of [box.y,box.y+box.height])
      corners.push(new DOMPoint(x,y).matrixTransform(transform))
  }
  const xs=corners.map(p=>p.x),ys=corners.map(p=>p.y)
  const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys)
  if(corners.length && [left,right,top,bottom].every(n=>Math.abs(n)<=maxCoordinate)){
    return {x:(left+right)/2,y:(top+bottom)/2,w:Math.max(8,right-left),h:Math.max(8,bottom-top)}
  }
  return {x:0,y:0,w:doc.width,h:doc.height}
}

export function maskPreset({x,y,w,h},oval){
  const a=w*.4,b=h*.4,k=4*(Math.sqrt(2)-1)/3
  const points=oval?[
    [x,y-b,-a*k,0,a*k,0],[x+a,y,0,-b*k,0,b*k],
    [x,y+b,a*k,0,-a*k,0],[x-a,y,0,b*k,0,-b*k]
  ]:[[x-a,y-b],[x+a,y-b],[x+a,y+b],[x-a,y+b]]
  return points.map(p=>p.map(v=>tidy(Math.max(-maxCoordinate,Math.min(maxCoordinate,v)))))
}

export function keyContour(state,points){
  const tracks={...state.tracks}
  for(const [i,p] of points.entries()){
    const name=pointTrack(i),track=tracks[name]
    const old=track?.find(k=>k.frame===state.frame)
    tracks[name]=upsertKey(track,state.frame,p,old?undefined:'smooth')
  }
  return {...state,tracks}
}

export function changeContour(state,points,dx,dy,scale=1){
  const mid=i=>(Math.min(...points.map(p=>p[i]))+Math.max(...points.map(p=>p[i])))/2
  const center=[mid(0),mid(1)]
  const moved=points.map(p=>p.map((n,i)=>{
    if(i>1) return scale===1?n:tidy(n*scale)
    return tidy(center[i]+(n-center[i])*scale+(i?dy:dx))
  }))
  if(moved.some(p=>p.some(v=>!Number.isFinite(v) || Math.abs(v)>maxCoordinate))) return
  return pointTracks(state).length?keyContour(state,moved):{...state,points:moved}
}
