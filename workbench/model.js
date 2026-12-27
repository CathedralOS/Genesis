// Documents store identities and editing decisions. Stream metadata, dependency
// order, consumers and clip lengths are derived, never a second source of truth.
import {compile} from './core.js'
import {fonts,alignments} from './titles.js'
import {mediaPath,kind,stamp} from '../studio/project.js'
export const effects={
  grade:{title:'Color grade',ports:['Picture'],params:[['brightness',0,200,100],['contrast',0,200,100],['saturation',0,200,100]]},
  blur:{title:'Blur',ports:['Picture'],params:[['radius',0,60,6]]},
  overlay:{title:'Composite',ports:['Base','Overlay'],params:[['opacity',0,100,75],['scale',1,200,100],['x',0,100,50],['y',0,100,50]]},
  gain:{title:'Gain',ports:['Sound'],params:[['gain',0,300,100]]},
  mix:{title:'Mix',ports:['Main','Bed'],params:[['level',0,200,60]]}
}
export const isEffect=n=>Object.hasOwn(effects,n.op)
export const inputs=n=>n.origin?[n.origin.ref]:n.clips?.map(c=>c.ref)??n.refs??[]
export const visual=n=>n.type!=='audio'
export const audible=n=>n.type==='audio'||n.type==='av'
export const types={image:'Image',audio:'Audio',video:'Video',av:'Video + audio'}
export const project=title=>({title,fps:24,nodes:new Map()})
export const timeline=(id,label)=>({id,label,op:'timeline',w:1280,h:720,clips:[]})
export const placement=(n,at=0,lane=visual(n)?'V1':'A1',fps=24)=>({
  ref:n.id,lane,at,level:100,x:50,y:50,scale:100,rule:n.type==='image'?'hold trim 0..'+(fps*5):'follow'
})
export function appendClip(p,timeline,ref){
  const c=placement(p.nodes.get(ref),0,undefined,p.fps)
  for(const other of timeline.clips) if(other.lane===c.lane) c.at=Math.max(c.at,other.at+other.length)
  c.length=p.nodes.get(ref).type==='image'?p.fps*5:p.nodes.get(ref).frames
  timeline.clips.push(c)
  return c
}
export function effect(id,op,refs,label=effects[op].title){
  return {id,op,label,refs,...Object.fromEntries(effects[op].params.map(([k,,,v])=>[k,v]))}
}
const ensure=(ok,msg)=>{if(!ok) throw Error(msg)}
function int(v,lo=0,hi=0xffffffff){
  ensure(/^\d+$/.test(v)&&+v>=lo&&+v<=hi,'Expected '+lo+'…'+hi+', got '+v)
  return +v
}
function label(v){
  ensure(typeof v==='string'&&v.length&&v.length<=250&&v===v.trim()&&!/[\u0000-\u001f\u007f]/.test(v),'Invalid name')
  return v
}
const size=n=>{
  int(n.w,1,8192);int(n.h,1,8192)
  ensure(n.w*n.h<=33554432,'Canvas exceeds 32 megapixels')
}
export function resolve(p,clock){
  label(p.title);int(p.fps,1,120)
  for(const n of p.nodes.values()){
    if(n.file) ensure(mediaPath.test(n.file)&&kind(n.file).toLowerCase()===n.op,'Invalid source '+n.file)
    if(n.op==='image') ensure(n.raw===1,'Still image must have one frame')
    if(n.op==='audio'){int(n.start,0,n.end-1);int(n.end,1,n.ms)}
    if(n.op==='title') ensure(n.lines.length,'A title needs a text record')
  }
  compile(p,inputs,clock)
  p.used=new Map([...p.nodes.keys()].map(id=>[id,new Set()]))
  for(const id of p.order){
    const n=p.nodes.get(id)
    const src=inputs(n).map(ref=>{
      p.used.get(ref).add(id)
      return p.nodes.get(ref)
    })
    n.stale=src.some(m=>m.stale)||!!(n.origin&&src[0].revision!==n.origin.receipt)
    if(n.type==='image'){
      const row=write({fps:1,title:'Pixels',nodes:new Map([[id,{...n,label:'pixels',pos:undefined}]])})
      n.revision=stamp([row,...src.map(m=>m.revision)])
    }
    if(visual(n)) size(n)
    int(n.frames,1)
  }
  return p
}

// Readable, line-oriented records with Omega Wire placement rules at the
// end of each clip. No filenames or labels are evaluated as instructions.
export function read(text,clock){
  ensure(text.length<=8000000,'Project exceeds 8 MB')
  const rows=text.replaceAll('\r\n','\n').replace(/\n+$/,'').split('\n')
  const [tag,version,fps,...title]=rows.shift().split(' ')
  ensure(tag==='genesis'&&version==='3','Choose a Genesis 3 project')
  ensure(rows.length<=60000,'Project exceeds 60,000 records')
  const p=project(title.join(' ')),files=new Map()
  p.fps=int(fps,1,120)
  for(const [i,line] of rows.entries()){
    try{
      const [op,id,...args]=line.split(' ')
      const num=(...bounds)=>int(args.shift(),...bounds)
      ensure(/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(id),'Invalid ID')
      if(op==='media'){
        ensure(!files.has(id)&&args.length===2,'Invalid media')
        files.set(id,{raw:num(1),file:args.shift()})
        continue
      }
      if(op==='clip'){
        const [lane,ref]=args.splice(0,2)
        ensure(/^[VA][1-9]$/.test(lane)&&p.nodes.get(id)?.clips,'Invalid track')
        p.nodes.get(id).clips.push({lane,ref,at:num(),level:num(0,100),x:num(0,100),y:num(0,100),scale:num(1,400),rule:args.join(' ')})
        continue
      }
      if(op==='text'){
        const n=p.nodes.get(id),line=args.join(' ')
        ensure(n?.op==='title'&&!/[\x00-\x1f\x7f]/.test(line),'Invalid title text')
        n.lines.push(line)
        continue
      }
      if(op==='edit'){
        const n=p.nodes.get(id)
        const ref=args.shift(),receipt=args.shift(),cents=num(0,99999999),note=args.join(' ')
        ensure(n?.op==='image'&&!n.origin&&/^[0-9a-f]{16}$/.test(receipt)&&note.trim()===note&&note.length>0&&note.length<=2000&&!/[\x00-\x1f\x7f]/.test(note),'Invalid external edit')
        n.origin={ref,receipt,cents,note}
        continue
      }
      if(op==='position'){
        const n=p.nodes.get(id)
        ensure(n&&args.length===2,'Invalid position')
        n.pos=args.map(v=>{
          ensure(/^-?\d+$/.test(v)&&Number.isSafeInteger(+v),'Invalid coordinate')
          return +v
        })
        continue
      }
      if(op==='stroke'){
        const n=p.nodes.get(id),mode=args.shift(),color=args.shift(),width=num(1,1000)
        ensure(n?.strokes&&['brush','erase','restore'].includes(mode)&&/^#[a-f0-9]{6}$/i.test(color)&&args.length>=2&&args.length%2===0,'Invalid stroke')
        n.strokes.push({mode,color,width,points:args.map(v=>int(v,0,8192))})
        continue
      }
      ensure(!p.nodes.has(id),'Duplicate ID '+id)
      const n={id,op}
      if(['image','video','audio'].includes(op)){
        ensure(files.has(id),'Missing source')
        Object.assign(n,files.get(id));files.delete(id)
      }
      if(op==='title'){
        Object.assign(n,{w:num(1,8192),h:num(1,8192),family:args.shift(),weight:num(100,900),
          size:num(1,8192),color:args.shift(),align:args.shift(),x:num(0,100),y:num(0,100),lines:[]})
        ensure(fonts.includes(n.family)&&alignments.includes(n.align)&&/^#[a-f0-9]{6}$/i.test(n.color),'Invalid typography')
      }else if(['canvas','image','timeline','video'].includes(op)){
        n.w=num(1,8192);n.h=num(1,8192)
        if(op==='timeline') n.clips=[]
        else if(op==='video') n.sound=num(0,1)
        else n.strokes=[]
      }else if(op==='audio'){
        Object.assign(n,{ms:num(1),start:num(),end:num(1),gain:num(0,300),fadeIn:num(),fadeOut:num()})
      }else if(isEffect(n)){
        n.refs=args.splice(0,effects[op].ports.length)
        for(const [k,min,max] of effects[op].params) n[k]=num(min,max)
      }else throw Error('Unknown operation '+op)
      n.label=label(args.join(' '));p.nodes.set(id,n)
    }catch(e){throw Error('Line '+(i+2)+' · '+e.message)}
  }
  ensure(!files.size,'Unattached media')
  return resolve(p,clock)
}
export function write(p){
  const rows=[],put=(...values)=>rows.push(values.join(' '))
  put('genesis',3,p.fps,label(p.title))
  for(const n of p.nodes.values()){
    const {id,op}=n
    if(n.file) put('media',id,n.raw,n.file)
    const fields=isEffect(n)?[...n.refs,...effects[op].params.map(([k])=>n[k])]:
      op==='title'?[n.w,n.h,n.family,n.weight,n.size,n.color,n.align,n.x,n.y]:
      op==='audio'?[n.ms,n.start,n.end,n.gain,n.fadeIn,n.fadeOut]:
      op==='video'?[n.w,n.h,n.sound]:[n.w,n.h]
    put(op,id,...fields,label(n.label))
    for(const line of n.lines??[]) put('text',id,line)
    if(n.origin) put('edit',id,n.origin.ref,n.origin.receipt,n.origin.cents,n.origin.note)
    if(n.pos) put('position',id,...n.pos)
    for(const c of n.clips??[]) put('clip',id,c.lane,c.ref,c.at,c.level,c.x,c.y,c.scale,c.rule)
    for(const s of n.strokes??[]) put('stroke',id,s.mode,s.color,s.width,s.points.join(' '))
  }
  return rows.join('\n')+'\n'
}
export function downstream(p,id){
  const result=new Set([id])
  for(const ref of result) for(const child of p.used.get(ref)) result.add(child)
  result.delete(id)
  return result
}
export function rewire(p,n,index,ref){
  ensure(!n.origin,'An edit keeps its original source')
  ensure(!downstream(p,n.id).has(ref)&&n.id!==ref,'This would create a cycle')
  if(n.clips) n.clips[index].ref=ref
  else n.refs[index]=ref
}
