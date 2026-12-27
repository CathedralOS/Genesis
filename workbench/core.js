import run from '#genesis-engine'

// Large RGBA planes reserve the size prefix in place. Both transports
// consume the entire input before writing a response.
function rasterTable(length){
  if(length>536870912) throw Error('Raster request exceeds 512 MiB')
  return new Uint32Array(new ArrayBuffer(length+4),4)
}
export function execute(table){
  const bytes=new Uint8Array(table.buffer,table.byteOffset,table.byteLength)
  const inPlace=table.byteOffset===4&&table.buffer.byteLength===bytes.length+4
  const packet=inPlace?new Uint8Array(table.buffer,0,bytes.length+4):new Uint8Array(bytes.length+4)
  new DataView(packet.buffer).setUint32(0,bytes.length,true)
  if(!inPlace) packet.set(bytes,4)
  run(packet,bytes)
  return table
}

const ops=['image','video','audio','canvas','title','timeline','grade','blur','overlay','gain','mix']
const kinds=['','image','audio','video','av']
const errors=['','Missing input','Circular dependency','Graph nesting exceeds 128 levels',
  'Image edit requires an image input','Incompatible input for track','Timeline exceeds 32-bit frame range',
  'Operation needs sound','Operation needs a picture','Invalid graph table']
const graphs=new WeakMap()
const header=8,nodeSize=20,edgeSize=12
export function compiled(p){
  const graph=graphs.get(p)
  if(!graph) throw Error('Project has not been resolved')
  return graph
}

// Project identifiers and immutable media handles stay on the host.
// Only resolved references (byte offsets) cross the engine boundary.
export function compile(p,inputs,clock){
  const nodes=[...p.nodes.values()],offsets=new Map(),requests=[],edges=[]
  for(const [i,n] of nodes.entries()){
    offsets.set(n.id,4*(header+i*nodeSize))
    for(const [j,id] of inputs(n).entries()){
      const c=n.clips?.[j]
      if(c) requests.push({rule:c.rule,frames:0xffffffff})
      edges.push({id,c})
    }
  }
  const spans=requests.length?clock(requests):[]
  const start=header+nodes.length*nodeSize
  const table=new Uint32Array(start+edges.length*edgeSize)
  table.set([1,nodes.length,p.fps])
  let cursor=start
  for(const n of nodes){
    const count=inputs(n).length,op=ops.indexOf(n.op)
    const base=n.op==='video'?(n.sound?4:3):n.op==='audio'?2:n.op==='timeline'?3:1
    const w=4*cursor
    cursor+=count*edgeSize
    table.set([op,n.w,n.h,n.raw??(op<6?1:0),base,w,4*cursor,0,0,0,w,0,
      n.start,n.end,n.gain,n.fadeIn,n.fadeOut,n.level],offsets.get(n.id)/4)
  }
  let cut=0
  for(const [i,{id,c}] of edges.entries()){
    const ref=offsets.get(id)
    if(!ref) throw Error('Missing input '+id)
    const span=c?spans[cut++]:null
    const lane=c?.lane.startsWith('V')?+c.lane.slice(1):0
    const mode=!span||span.rule==='follow'?0:span.rule.startsWith('hold ')?2:1
    if(c) c.rule=span.rule
    table.set([ref,lane,c?.at,mode,span?.first,span?.length,c?.level,c?.x,c?.y,c?.scale],start+i*edgeSize)
  }
  execute(table)
  const index=pointer=>(pointer/4-header)/nodeSize
  if(table[0]) throw Error((errors[table[0]]||'Engine rejected project')+' at '+(nodes[index(table[3])]?.label??'project'))
  p.order=nodes.map((_,i)=>nodes[index(table[header+i*nodeSize+11])].id)
  for(const n of nodes){
    const pos=offsets.get(n.id)/4
    n.frames=table[pos+3];n.type=kinds[table[pos+4]];n.depth=table[pos+7]
    if(n.refs){n.w=table[pos+1]||undefined;n.h=table[pos+2]||undefined}
  }
  for(const [i,{c}] of edges.entries()) if(c){
    const pos=start+i*edgeSize
    Object.assign(c,{first:table[pos+4],length:table[pos+5],freeze:table[pos+10]===1,conflict:table[pos+10]===2})
  }
  graphs.set(p,{table,nodes,offsets,index,start})
}

// A request is [node, local frame, incoming edge, first child, child end].
// Grow the queue on demand for cuts with many overlapping tracks.
export function picturePlan(p,id,t){
  const {table,nodes,offsets,index}=compiled(p)
  const root=offsets.get(id)
  if(!root) throw Error('Missing output '+id)
  for(let capacity=64;capacity<=131072;capacity*=2){
    const work=new Uint32Array(table.length+capacity*5)
    work.set(table)
    work.set([root,Math.max(0,Math.floor(t)),table.byteLength],3)
    work[0]=2
    execute(work)
    if(work[0]===10) continue
    if(work[0]) throw Error('Invalid frame plan')
    const slot=ptr=>(ptr/4-table.length)/5
    const jobs=[]
    for(let pos=table.length;pos<work[5]/4;pos+=5){
      jobs.push({node:nodes[index(work[pos])],time:work[pos+1],edge:work[pos+2]/4,
        first:slot(work[pos+3]),end:slot(work[pos+4])})
    }
    for(const parent of jobs){
      const firstEdge=table[offsets.get(parent.node.id)/4+5]/4
      for(let i=parent.first;i<parent.end;i++) jobs[i].slot=(jobs[i].edge-firstEdge)/edgeSize
    }
    return jobs
  }
  throw Error('Too many simultaneous frame requests')
}

export function pixels(mode,params,base,top){
  if(mode===4&&top?.byteLength!==base.byteLength)throw Error('Layer size mismatch')
  const packet=rasterTable(16+base.byteLength+(mode===5?base.byteLength:top?.byteLength??0))
  packet.set([mode,...params])
  const bytes=new Uint8Array(packet.buffer,packet.byteOffset+16)
  bytes.set(base)
  if(top) bytes.set(top,base.byteLength)
  execute(packet)
  if(packet[0]) throw Error('Invalid raster operation')
  base.set(bytes.subarray(0,base.byteLength))
}

function edit(...values){
  if(values.some(v=>!Number.isInteger(v)||v<0||v>0xffffffff)) throw Error('Invalid edit coordinates')
  const result=execute(new Uint32Array(values))
  if(result[0]===12) throw Error('Move the playhead inside the selected clip')
  if(result[0]===13) throw Error('Select at least one millisecond')
  if(result[0]) throw Error('Edit exceeds the valid frame range')
  return result
}
const held=(first,length)=>'hold trim '+first+'..'+(first+length)
export function splitClip(clip,point){
  if(!clip) throw Error('Select a clip to split')
  const [,,first,left,second,right]=edit(7,clip.at,clip.first,clip.length,point,0)
  return [{...clip,length:left,rule:held(first,left)},
    {...clip,at:point,first:second,length:right,rule:held(second,right)}]
}
export function trimAudio(source,selection){
  const [,start,end]=edit(8,source.start,source.end,Math.round(selection[0]*1000),Math.round(selection[1]*1000),0)
  Object.assign(source,{start,end})
}
export function moveClip(clip,edge,delta){
  const mode=edge==='left'?10:edge==='right'?11:9
  const [,at,first,length]=edit(mode,clip.at,clip.first,clip.length,Math.abs(delta),Number(delta<0))
  return {at,first,length,rule:edge?held(first,length):clip.rule}
}

export function paint(base,w,h,strokes,sourceWidth=w,sourceHeight=h){
  if(!strokes.length)return
  if(base.byteLength!==w*h*4) throw Error('Invalid canvas size')
  const start=16+4*Math.ceil(13*w*h/4)
  const size=strokes.reduce((n,s)=>n+16+s.points.length*4,start)
  const packet=rasterTable(size)
  packet.set([13,w,h,start])
  const plane=new Uint8Array(packet.buffer,packet.byteOffset+16)
  plane.set(base);plane.set(base,base.length)
  const sx=w/sourceWidth,sy=h/sourceHeight
  let pos=start/4
  for(const {mode,width,color,points} of strokes){
    const bytes=16+points.length*4
    packet.set([bytes,['brush','erase','restore'].indexOf(mode),0,Math.max(1,Math.round(width*Math.min(sx,sy)))],pos)
    const rgba=new Uint8Array(packet.buffer,packet.byteOffset+pos*4+8,4)
    rgba.set([parseInt(color.slice(1,3),16),parseInt(color.slice(3,5),16),parseInt(color.slice(5,7),16),255])
    for(let j=0;j<points.length;j++) packet[pos+4+j]=Math.round(points[j]*(j%2?sy:sx))
    pos+=bytes/4
  }
  execute(packet)
  if(packet[0]) throw Error('Invalid brush path')
  base.set(plane.subarray(0,base.length))
}
