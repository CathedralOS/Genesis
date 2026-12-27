// Coordinates are local to the layer. Incoming and outgoing handles are
// offsets from their own anchor, so moving a point carries both handles.
export const maxPoints=512
export const maxCoordinate=16384
export const pointTrackPattern=/^point:(0|[1-9]\d{0,2})$/
export const pointTrack=index=>'point:'+index
export function pointIndex(property){
  const match=typeof property==='string' && property.match(pointTrackPattern)
  return match?Number(match[1]):-1
}
export function pointTracks(layer){
  return Object.keys(layer.tracks??{}).filter(k=>pointIndex(k)>=0).sort((a,b)=>pointIndex(a)-pointIndex(b))
}

// At a corner the two handles have zero length. Interpolate offsets, not
// absolute control positions. Keep the original tuple at exact keys.
export function mixPoint(a,b,t){
  if(t===0) return a
  if(t===1) return b
  return Array.from({length:Math.max(a.length,b.length)},(_,i)=>{
    const from=a[i]??0,to=b[i]??0
    return from+(to-from)*t
  })
}

const xy=p=>p.slice(0,2)
const add=(p,index)=>[p[0]+(p[index]??0),p[1]+(p[index+1]??0)]
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1]]
const mix=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]
const distance=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1])
const curved=(a,b)=>a[4]||a[5]||b[2]||b[3]
const cubic=(a,b)=>[xy(a),add(a,4),add(b,2),xy(b)]

function divide([a,b,c,d],t){
  const ab=mix(a,b,t),bc=mix(b,c,t),cd=mix(c,d,t)
  const left=mix(ab,bc,t),right=mix(bc,cd,t)
  const point=mix(left,right,t)
  return [[a,ab,left,point],[point,right,cd,d]]
}

// Split at t=1/2 by de Casteljau subdivision, including the closing edge.
// Preserve the opposite handles of both neighbors.
export function splitAfter(points,index,closed){
  const next=(index+1)%points.length
  if(!points[index] || (!next && !closed) || points.length<2) throw Error('Select a segment to split')
  const a=points[index],b=points[next]
  if(!curved(a,b)) return points.toSpliced(index+1,0,mix(a,b,0.5))
  const [[,ab,left,point],[,right,cd]]=divide(cubic(a,b),0.5)
  const result=[...points]
  result[index]=[...xy(a),a[2]??0,a[3]??0,...sub(ab,a)]
  result[next]=[...xy(b),...sub(cd,b),b[4]??0,b[5]??0]
  result.splice(index+1,0,[...point,...sub(left,point),...sub(right,point)])
  return result
}

const command=curve=>'C'+curve.slice(1).flat().join(' ')
const step=(a,b)=>curved(a,b)?command(cubic(a,b)):'L'+xy(b).join(' ')

export function pathData(points,closed=false){
  if(!points.length) return ''
  let data='M'+xy(points[0]).join(' ')
  for(let i=1;i<points.length;i++) data+=step(points[i-1],points[i])
  if(closed){
    if(curved(points.at(-1),points[0])) data+=step(points.at(-1),points[0])
    data+='Z'
  }
  return data
}

// Estimate distance along a cubic with a bounded table. Use the table only
// to locate the tip. Emit the exact partial cubic, never a faceted polyline.
function lengths([a,b,c,d]){
  const table=new Float64Array(33)
  let x=a[0],y=a[1]
  for(let i=1;i<table.length;i++){
    const t=i/(table.length-1),u=1-t
    const x1=u**3*a[0]+3*u*u*t*b[0]+3*u*t*t*c[0]+t**3*d[0]
    const y1=u**3*a[1]+3*u*u*t*b[1]+3*u*t*t*c[1]+t**3*d[1]
    table[i]=table[i-1]+Math.hypot(x1-x,y1-y)
    x=x1
    y=y1
  }
  return table
}

// Frames usually share the entire point list. Also check the numbers so
// callers editing imported arrays in place can't get stale geometry.
const measured=new WeakMap()
function measure(points,closed){
  const cached=measured.get(points)
  if(cached && cached.closed===closed && cached.coords.length===points.length &&
    points.every((p,i)=>p.length===cached.coords[i].length && p.every((n,j)=>n===cached.coords[i][j])))
    return cached
  const edges=[],coords=points.map(p=>p.slice())
  let total=0
  for(let i=1;i<points.length+(closed?1:0);i++){
    const a=coords[i-1],b=coords[i%coords.length]
    const table=curved(a,b)?lengths(cubic(a,b)):null
    const length=table?table.at(-1):distance(a,b)
    if(length>0) edges.push({a,b,length,table,data:step(a,b)})
    total+=length
  }
  const result={edges,total,closed,coords}
  measured.set(points,result)
  return result
}

export function strokeData(points,closed,progress){
  if(progress<=0) return ''
  if(progress>=1) return pathData(points,closed)
  const {edges,total}=measure(points,closed)
  let remaining=total*progress,data='M'+xy(points[0]).join(' ')
  for(const edge of edges){
    const {a,b,length,table}=edge
    if(remaining>=length){
      remaining-=length
      data+=edge.data
      continue
    }
    if(remaining<=0) break
    if(!table) return data+'L'+mix(a,b,remaining/length).join(' ')
    const n=table.findIndex(len=>len>=remaining)
    const t=(n-1+(remaining-table[n-1])/(table[n]-table[n-1]))/(table.length-1)
    return data+command(divide(cubic(a,b),t)[0])
  }
  return data
}
