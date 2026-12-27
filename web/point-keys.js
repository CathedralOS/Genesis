import {atFrame,upsertKey} from '../src/document.js'
import {maxCoordinate,pointIndex,pointTrack,pointTracks} from '../src/path.js'

// The pen stores unanimated coordinates separately from the sampled pose.
// Recalculate the pose from draft keys even when scrubbing backwards.
export function pose(layer,state,frames,frame,sample,parent){
  const draft={...layer,points:state.points,tracks:state.tracks}
  return atFrame({frames,layers:parent?[draft,parent]:[draft]},frame,sample)[0]
}

export function keyPoint(state,value,ease){
  const name=pointTrack(state.index)
  const track=state.tracks[name]
  const old=track?.find(k=>k.frame===state.frame)
  const keys=upsertKey(track,state.frame,value,ease??(old?undefined:'smooth'))
  return {...state,tracks:{...state.tracks,[name]:keys}}
}

export function movePoint(state,value){
  if(state.tracks[pointTrack(state.index)]) return keyPoint(state,value)
  return {...state,points:state.points.with(state.index,value)}
}

export function removeKey(state){
  const name=pointTrack(state.index)
  const tracks={...state.tracks}
  const next=tracks[name].filter(k=>k.frame!==state.frame)
  if(next.length) tracks[name]=next
  else delete tracks[name]
  return {...state,tracks}
}

export function freezePoints(state,points){
  const tracks={...state.tracks}
  for(const name of pointTracks(state)) delete tracks[name]
  return {...state,points,tracks}
}

// New paths use canvas coordinates until Apply. Translate every keyed pose
// by the same origin as the base shape, without translating handle offsets.
export function centered(layer,points,tracks){
  const middle=k=>{
    const values=points.map(p=>p[k])
    return (Math.min(...values)+Math.max(...values))/2
  }
  let x=middle(0),y=middle(1)
  for(const track of Object.values(tracks)){
    for(const {value:[a,b]} of track){
      if(Math.abs(a-x)>maxCoordinate) x=0
      if(Math.abs(b-y)>maxCoordinate) y=0
    }
  }
  const shift=([a,b,...handles])=>[a-x,b-y,...handles]
  const result={...layer,x,y,points:points.map(shift)}
  if(Object.keys(tracks).length){
    result.tracks=Object.fromEntries(Object.entries(tracks).map(([name,keys])=>
      [name,keys.map(k=>({...k,value:shift(k.value)}))]))
  }
  return result
}

export function selectedTrack(state){
  return state.tracks[pointTrack(state.index)]??[]
}

export function initialIndex(layer){
  const [first]=pointTracks(layer)
  return first?pointIndex(first):layer.points.length?0:-1
}
