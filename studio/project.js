// One readable record per line. Decisions reference stable IDs. Only media
// records know filenames. Branch ancestry is history, never a render input.
const name=/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/
export const mediaPath=/^[a-zA-Z0-9_-][a-zA-Z0-9._-]{0,110}\.(jpg|jpeg|png|webp|mp4|webm|mp3|ogg|wav|m4a|flac)$/i
export const movie=file=>/\.(mp4|webm)$/i.test(file)
export const audio=file=>/\.(wav|mp3|m4a|ogg|flac)$/i.test(file)
export const kind=file=>audio(file)?'Audio':movie(file)?'Video':'Image'
export const allClips=b=>[...b.cuts,...b.layers]
const check=(ok,msg)=>{if(!ok) throw Error(msg)}
function number(value,min,max){
  check(/^(0|[1-9]\d*)$/.test(value)&&+value>=min&&+value<=max,'Expected '+min+'…'+max)
  return +value
}
function add(map,id,value){
  check(name.test(id)&&!map.has(id),'Bad or duplicate ID '+id)
  map.set(id,{id,...value})
}
export function get(map,id){
  check(map.has(id),'Unknown reference '+id)
  return map.get(id)
}
export function parse(text,clock){
  check(typeof text==='string'&&text.length<=8000000,'Invalid project size')
  const p={folders:new Map(),media:new Map(),recipes:new Map(),shots:new Map(),branches:new Map()}
  p.sets=p.shots
  const lines=text.replaceAll('\r\n','\n').split('\n')
  check(lines.length<60000,'Too many records')
  for(const [i,line] of lines.entries()){
    if(!line) continue
    try {
      check(line.trim()===line&&!/[\u0000-\u001f\u007f]/.test(line)&&line.length<=4096,'Invalid line')
      const [type,id,a,b,...rest]=line.split(' ')
      const label=(...parts)=>{const value=parts.join(' ');check(value.trim()===value&&value.length>0,'Missing label');return value}
      switch(type){
        case 'genesis':
          check(i===0&&['1','2'].includes(id),'Unsupported Genesis version')
          p.version=+id;p.fps=number(a,1,120);p.title=label(b,...rest);break
        case 'media':
          check(mediaPath.test(b)&&!rest.length,'Expected a project media filename')
          add(p.media,id,{frames:number(a,1,0xffffffff),file:b});break
        case 'recipe': {
          const [receipt,...note]=rest
          check(/^[a-f0-9]{16}$/.test(receipt),'Missing input receipt')
          add(p.recipes,id,{cents:number(a,0,100000000),refs:b.split(','),receipt,note:label(...note)});break
        }
        case 'folder':
          add(p.folders,id,{parent:a,label:label(b,...rest)});break
        case 'set':
          add(p.sets,id,{parent:a,pick:b,label:label(...rest),takes:new Map()});break
        case 'note':
          get(p.media,id).note=label(...[a,b,...rest].filter(v=>v!==undefined));break
        case 'shot':
          add(p.shots,id,{parent:'-',pick:a,label:label(b,...rest),takes:new Map()});break
        case 'variant':case 'take':
          check((p.version===1?['open','keep','prune']:['open','prune']).includes(b),'Unknown review mark')
          add(get(p.shots,id).takes,a,{mark:b,label:label(...rest)});break
        case 'branch':case 'archived':
          add(p.branches,id,{archived:type==='archived',parent:a,label:label(b,...rest),cuts:[],layers:[]});break
        case 'layer': {
          const [at,shot,pin,level,x,y,scale,...rule]=rest
          const layers=get(p.branches,id).layers
          check(name.test(a)&&!layers.some(c=>c.key===a)&&/^(V[2-9]|A[1-9])$/.test(b),'Invalid track or duplicate clip ID')
          layers.push({key:a,track:b,at:number(at,0,4294967295),shot,pin,
            level:number(level,0,100),x:number(x,0,100),y:number(y,0,100),scale:number(scale,1,200),rule:label(...rule)})
          break
        }
        case 'cut':
          get(p.branches,id).cuts.push({shot:a,pin:b,rule:label(...rest)});break
        default:throw Error('Unknown record '+type)
      }
    }catch(e){throw Error('Line '+(i+1)+' · '+e.message)}
  }
  check(p.title&&(p.version===2||active(p).length),'Project required')
  for(const folder of p.folders.values()){
    const seen=new Set()
    for(let f=folder;f.parent!=='-';f=get(p.folders,f.parent)){
      check(!seen.has(f)&&seen.size<64,'Cycle in collections')
      seen.add(f)
    }
  }
  for(const s of p.shots.values()){
    if(s.parent!=='-') get(p.folders,s.parent)
    const isSound=audio(get(p.media,s.pick).file)
    for(const t of s.takes.values()) check(audio(get(p.media,t.id).file)===isSound,'Keep audio and visual options in separate sets')
    check(get(s.takes,s.pick).mark!=='prune','Shared pick is in the bin')
  }
  const rows=[],cuts=[]
  for(const b of p.branches.values()){
    const lineage=new Set()
    for(let a=b;a.parent!=='-';a=get(p.branches,a.parent)){
      check(!lineage.has(a)&&lineage.size<128,'Invalid branch ancestry')
      lineage.add(a)
    }
    for(const c of allClips(b)){
      const s=get(p.shots,c.shot)
      c.id=c.pin==='*'?s.pick:c.pin
      check(get(s.takes,c.id).mark!=='prune','Pinned take is in use')
      check(audio(get(p.media,c.id).file)===(c.track||'V1').startsWith('A'),'Wrong track type')
      rows.push({frames:p.media.get(c.id).frames,rule:c.rule})
      cuts.push(c)
    }
  }
  if(rows.length) clock(rows).forEach((placement,i)=>Object.assign(cuts[i],placement))
  for(const b of p.branches.values()){
    b.length=0
    for(const c of b.cuts){c.at=b.length;b.length+=c.length}
    for(const c of b.layers) b.length=Math.max(b.length,c.at+c.length)
  }
  for(const id of p.recipes.keys()) get(p.media,id)
  resolveWork(p)
  return p
}

export function write(p){
  const lines=[['genesis',p.version,p.fps,p.title]]
  for(const m of p.media.values()) lines.push(['media',m.id,m.frames,m.file])
  for(const m of p.media.values()) if(m.note) lines.push(['note',m.id,m.note])
  for(const f of p.folders.values()) lines.push(['folder',f.id,f.parent,f.label])
  for(const r of p.recipes.values()) lines.push(['recipe',r.id,r.cents,r.refs.join(','),r.receipt,r.note])
  for(const s of p.shots.values()){
    lines.push(p.version===1?['shot',s.id,s.pick,s.label]:['set',s.id,s.parent,s.pick,s.label])
    for(const t of s.takes.values()) lines.push([p.version===1?'take':'variant',s.id,t.id,t.mark,t.label])
  }
  for(const b of p.branches.values()){
    lines.push([b.archived?'archived':'branch',b.id,b.parent,b.label])
    for(const c of b.cuts) lines.push(['cut',b.id,c.shot,c.pin,c.rule])
    for(const c of b.layers) lines.push(['layer',b.id,c.key,c.track,c.at,c.shot,c.pin,c.level,c.x,c.y,c.scale,c.rule])
  }
  return lines.map(fields=>fields.join(' ')).join('\n')+'\n'
}

// Non-security cache key for an external worker's exact recipe and inputs.
// Paths are immutable revisions. A new output always gets a fresh filename.
export function stamp(parts){
  let a=0x811c9dc5,b=0x9e3779b9
  for(const c of parts.join('\0')){
    a=Math.imul(a^c.codePointAt(0),16777619)
    b=Math.imul(b^c.codePointAt(0),0x85ebca6b)
  }
  return [a,b].map(n=>(n>>>0).toString(16).padStart(8,'0')).join('')
}
export function active(p){
  return [...p.branches.values()].filter(b=>!b.archived)
}
export function quote(p,qty,unit,refs,note){
  const count=number(qty,1,10000),cents=number(unit,0,100000000)
  check(typeof note==='string'&&note.trim()===note&&note&&!/[\r\n]/.test(note),'Expected instructions')
  const inputs=refs.split(',').map(ref=>get(p.media,ref.startsWith('@')?get(p.shots,ref.slice(1)).pick:ref))
  check(!inputs.some(m=>m.stale),'Regenerate stale references first')
  const receipt=stamp([note,...refs.split(','),...inputs.map(m=>m.key)])
  return {inputs,cents:count*cents,receipt}
}
function resolveWork(p){
  const visiting=new Set()
  p.order=[]
  function visit(id){
    const m=get(p.media,id)
    if(m.key) return m
    check(!visiting.has(id)&&visiting.size<128,'Cycle or excessive depth at '+id)
    visiting.add(id)
    const r=p.recipes.get(id)
    if(r){
      r.inputs=r.refs.map(ref=>ref.startsWith('@')?get(p.shots,ref.slice(1)).pick:ref)
      const inputs=r.inputs.map(visit)
      r.expected=stamp([r.note,...r.refs,...inputs.map(i=>i.key)])
      r.blocked=inputs.some(i=>i.stale)
      m.stale=r.blocked||r.receipt!==r.expected
    }
    m.key=stamp([id,m.file,m.frames,r?.expected??''])
    visiting.delete(id)
    p.order.push(id)
    return m
  }
  for(const id of p.media.keys()) visit(id)
}
export function work(p,roots){
  roots??=[...active(p).flatMap(b=>allClips(b).map(c=>c.id)),...(p.version===2?[...p.sets.values()].map(s=>s.pick):[])]
  const needed=new Set(roots)
  for(let i=p.order.length-1;i>=0;i--){
    const id=p.order[i]
    if(needed.has(id)) for(const input of p.recipes.get(id)?.inputs??[]) needed.add(input)
  }
  const jobs=p.order.filter(id=>needed.has(id)&&p.media.get(id).stale).map(id=>p.recipes.get(id))
  return {jobs,cents:jobs.reduce((n,r)=>n+r.cents,0)}
}
export function impact(before,after){
  const changes=[]
  for(const b of after.branches.values()){
    const old=before.branches.get(b.id)
    const prev=old?allClips(old):[]
    const changed=allClips(b).filter((c,i)=>{
      const a=prev[i]
      return !a||['key','track','level','at','scale','x','y'].some(k=>c[k]!==a[k])||c.shot!==a.shot||c.pin!==a.pin||c.rule!==a.rule||
        before.media.get(a.id).key!==after.media.get(c.id).key
    })
    if(old?.archived!==b.archived||(!b.archived&&(changed.length||prev.length!==allClips(b).length)))
      changes.push({id:b.id,label:b.label,delta:b.length-(old?.length??0),freeze:changed.some(c=>c.freeze),
        conflict:allClips(b).some(c=>c.conflict),stale:allClips(b).some(c=>after.media.get(c.id).stale)})
  }
  return {changes,...work(after)}
}

export function edit(p,commands,clock){
  const next=structuredClone(p)
  for(const [op,id,a,b,...rest] of commands){
    for(const arg of [op,id,a,b,...rest]) if(arg!==undefined) check(typeof arg==='string'&&!/[\r\n]/.test(arg),'Invalid argument')
    const shot=()=>get(next.shots,id),branch=()=>get(next.branches,id)
    const index=()=>number(a,1,branch().cuts.length)-1
    const arity={renameTake:3,folder:3,set:4,note:2,rename:3,organize:3,composition:2,layer:11,unlayer:2,pick:2,mark:3,pin:3,time:3,remove:2,move:3,append:2,archive:1,restore:1,fork:3,shot:3,take:3,media:3,replace:3,recipe:4}[op]
    check(typeof arity==='number','Unknown edit '+op)
    const args=[id,a,b,...rest].filter(v=>v!==undefined)
    check(args.length>=arity&&args.slice(0,arity).every(value=>value.trim()),'Missing arguments for '+op)
    if(!['renameTake','folder','set','note','rename','composition','layer','time','fork','shot','take','recipe','replace'].includes(op)) check(args.length===arity,'Unexpected arguments for '+op)
    switch(op){
      case 'folder':add(next.folders,id,{parent:a,label:[b,...rest].join(' ')});break
      case 'set':add(next.sets,id,{parent:a,pick:b,label:rest.join(' '),takes:new Map()});break
      case 'note':get(next.media,id).note=a==='-'?'':[a,b,...rest].filter(Boolean).join(' ');break
      case 'renameTake':get(shot().takes,a).label=[b,...rest].join(' ');break
      case 'rename':get(id==='folder'?next.folders:id==='branch'?next.branches:next.sets,a).label=[b,...rest].join(' ');break
      case 'organize':get(id==='folder'?next.folders:next.sets,a).parent=b;break
      case 'composition':add(next.branches,id,{parent:'-',label:[a,b,...rest].filter(Boolean).join(' '),cuts:[],layers:[]});break
      case 'layer':{
        const [at,set,pin,level,x,y,scale,...rule]=rest
        const layers=branch().layers
        const i=layers.findIndex(c=>c.key===a)
        layers[i<0?layers.length:i]={key:a,track:b,at,shot:set,pin,level,x,y,scale,rule:rule.join(' ')}
        break
      }
      case 'unlayer':{
        const i=branch().layers.findIndex(c=>c.key===a)
        check(i>=0,'Unknown layer')
        branch().layers.splice(i,1);break
      }
      case 'archive':branch().archived=true;break
      case 'restore':branch().archived=false;break
      case 'pick':shot().pick=a;break
      case 'mark':get(shot().takes,a).mark=b;break
      case 'pin':branch().cuts[index()].pin=b;break
      case 'time':branch().cuts[index()].rule=[b,...rest].join(' ');break
      case 'remove':branch().cuts.splice(index(),1);break
      case 'move':{
        const cuts=branch().cuts,to=number(b,1,cuts.length)
        cuts.splice(to-1,0,...cuts.splice(index(),1));break
      }
      case 'append':branch().cuts.push({shot:a,pin:'*',rule:'follow'});break
      case 'fork':add(next.branches,a,{label:[b,...rest].join(' '),parent:id,cuts:structuredClone(branch().cuts),layers:structuredClone(branch().layers)});break
      case 'shot':add(next.shots,id,{parent:'-',pick:a,label:[b,...rest].join(' '),takes:new Map()});break
      case 'take':add(shot().takes,a,{mark:'open',label:[b,...rest].join(' ')});break
      case 'media':add(next.media,id,{file:b,frames:a});break
      case 'replace':{
        const m=get(next.media,id)
        check(m.file!==b,'Choose a new immutable file')
        Object.assign(m,{file:b,frames:a})
        if(next.recipes.has(id)){
          const r=get(p.recipes,id)
          check(!r.blocked&&rest[0]===r.expected,'Inputs changed or unfinished. Refresh the work plan.')
          next.recipes.get(id).receipt=r.expected
        }
        break
      }
      case 'recipe':add(next.recipes,id,{cents:a,refs:b.split(','),receipt:'0000000000000000',note:rest.join(' ')});break
      default:throw Error('Unknown edit '+op)
    }
  }
  if(next.version===1&&commands.some(([op])=>['folder','set','organize','layer','composition','note'].includes(op))){
    next.version=2
    for(const s of next.sets.values()) for(const t of s.takes.values()) if(t.mark==='keep') t.mark='open'
  }
  let out=parse(write(next),clock)
  // Attaching provenance to an existing result declares its current inputs.
  for(const [op,id] of commands) if(op==='recipe'){
    const r=out.recipes.get(id)
    check(!r.blocked||r.inputs.every(k=>!out.media.get(k).stale||!p.recipes.has(k)),'Stale reference')
    r.receipt=r.expected
  }
  if(commands.some(([op])=>op==='recipe')) out=parse(write(out),clock)
  for(const [op,id] of commands) if(op==='recipe'||op==='replace')
    check(!out.media.get(id).stale,'Cannot attach a result against changed inputs')
  return out
}

// A brief is a portable data record for an external worker, never a script.
// Only the manifest supplies paths when the finished media comes back.
export function brief(p,destination,count,cents,refs,note){
  check(name.test(destination),'Choose a set ID beginning with a letter')
  const result=quote(p,count,cents,refs,note)
  return ['genesis-batch 1', 'destination '+destination, 'quantity '+count,
    'unit-cents '+cents,'references '+refs,'receipt '+result.receipt,
    'instructions '+note,...result.inputs.map(m=>'input '+m.id+' '+m.file),''].join('\n')
}
export function readBrief(p,text,quantity){
  const rows=text.replaceAll('\r\n','\n').split('\n')
  const [target,count,unit,refs,receipt,note]=rows.slice(1,7).map(s=>s.slice(s.indexOf(' ')+1))
  check(rows.length>=9&&rows[0]==='genesis-batch 1','Invalid brief')
  check(brief(p,target,count,unit,refs,note)===rows.join('\n'),'Stale or invalid batch. Check the inputs again.')
  check(quantity>0&&quantity<=+count,'Wrong number of outputs')
  return {target,unit,refs,receipt,note}
}
