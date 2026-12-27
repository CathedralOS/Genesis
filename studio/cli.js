#!/usr/bin/env node
import {readFileSync,writeFileSync,copyFileSync,renameSync,unlinkSync,constants,existsSync} from 'node:fs'
import {createHash,randomUUID} from 'node:crypto'
import {dirname,join,extname,basename} from 'node:path'
import {read as parseGraph,write as writeGraph,inputs} from '../workbench/model.js'
import {picturePlan} from '../workbench/core.js'
import {sounds} from '../workbench/sound.js'
import {checkBrief,attach} from '../workbench/edits.js'
import {clock} from './clock.js'
import {edit,impact,parse,write,work,get,mediaPath,quote,active,allClips,audio,readBrief} from './project.js'

const resolve=clock(readFileSync(new URL('../build/clock/genesis_clock.wasm',import.meta.url)))
const hash=data=>createHash('sha256').update(data).digest('hex')
function save(file,base,text){
  const tmp=file+'.'+randomUUID(),lock=file+'.lock'
  writeFileSync(lock,'',{flag:'wx'})
  try{
    if(hash(readFileSync(file))!==base) throw Error('Project changed. Run plan again.')
    writeFileSync(tmp,text,{flag:'wx'})
    renameSync(tmp,file)
  }finally{
    if(existsSync(tmp)) unlinkSync(tmp)
    unlinkSync(lock)
  }
}

function report({changes=[],jobs,cents}){
  for(const c of changes) console.log('branch',c.id,(c.delta>0?'+':'')+c.delta,'frames',
    c.conflict?'conflict':c.freeze?'freeze':c.delta?'ripple':'fixed',c.stale?'stale':'current')
  console.log('estimate',jobs.length,'jobs',cents,'cents')
  for(const r of jobs) console.log(r.blocked?'blocked':'ready',r.id,r.expected,r.cents,r.inputs.join(','),r.note)
}

async function main([command,file,...args]){
  if(!command||command==='--help') return console.log(`genesis new FILE [TITLE]
genesis inspect FILE [NODE]
genesis frame FILE OUTPUT FRAME
genesis return FILE edit.brief RESULT.png ...
genesis plan FILE CANDIDATE
genesis apply FILE REVISION CANDIDATE
Legacy library commands
genesis init FILE [TITLE]
genesis inspect FILE [BRANCH]
genesis library FILE
genesis takes FILE SET
genesis plan FILE [EDIT ...]
genesis apply FILE REVISION EDIT ...
genesis import FILE SET FRAMES MEDIA ...
genesis quote FILE COUNT CENTS INPUTS INSTRUCTION
genesis return FILE BRIEF FRAMES OUTPUT ...
genesis deliver FILE SET FRAMES CENTS INPUTS RECEIPT INSTRUCTION OUTPUT ...
genesis replace FILE MEDIA FRAMES FILE [INPUT_RECEIPT]
genesis serve [FILE]
Edits: pick SET VARIANT | pin BRANCH INDEX TAKE_OR_* | time BRANCH INDEX RULE
       mark SET VARIANT open|prune | fork BRANCH NEW_ID LABEL
       append BRANCH SET | move BRANCH INDEX TO | remove BRANCH INDEX
       archive BRANCH | restore BRANCH | recipe MEDIA CENTS INPUTS DESCRIPTION
       folder ID PARENT LABEL | organize set ID FOLDER | composition ID LABEL
       layer BRANCH CLIP TRACK FRAME SET PIN LEVEL X Y SCALE RULE
       unlayer BRANCH CLIP | note MEDIA TEXT
Indices start at 1. Separate edits with --. See studio/README.md.`)
  if(command==='serve'&&!file){
    const {serve}=await import('./server.js')
    return serve(null,null,null,null,'Genesis')
  }
  if(command==='new'){
    const p=parseGraph('genesis 3 24 '+(args.join(' ')||'Untitled')+'\n',resolve)
    return writeFileSync(file,writeGraph(p),{flag:'wx'})
  }
  if(!file) throw Error('Project path required')
  if(command==='init'){
    const p=parse('genesis 2 24 '+(args.join(' ')||'Untitled')+'\n',resolve)
    return writeFileSync(file,write(p),{flag:'wx'})
  }
  const read=()=>readFileSync(file,'utf8')
  const text=read(),revision=hash(text)
  if(text.startsWith('genesis 3 ')){
    const current=parseGraph(text,resolve)
    const validate=body=>{
      const next=parseGraph(body,resolve)
      for(const n of next.nodes.values()) if(n.file&&!existsSync(join(dirname(file),n.file))) throw Error('Missing '+n.file)
      return next
    }
    if(command==='serve'){
      const {serve}=await import('./server.js')
      return serve(file,read,hash,(base,body)=>save(file,base,writeGraph(validate(body))),'Genesis-live')
    }
    if(command==='frame'){
      const [id,index]=args,node=current.nodes.get(id),t=Number(index)
      if(!node||!Number.isInteger(t)||t<0||t>=node.frames) throw Error('Select an output and a frame within its duration')
      console.log('frame',id,t,'of',node.frames,'at',current.fps,'fps')
      if(node.type!=='audio') for(const job of picturePlan(current,id,t)){
        console.log('picture',job.node.id,job.time,job.node.op,job.node.file??'-',job.node.stale?'stale':'current')
      }
      for(const part of sounds(current,node,t/current.fps,1/current.fps)){
        console.log('audio',part.file,'offset',part.offset,'duration',part.length,'gain',part.gain)
      }
      return
    }
    if(command==='return'){
      const [brief,...results]=args
      const origin=checkBrief(current,readFileSync(brief,'utf8'),results.length)
      const copies=[]
      for(const path of results){
        const data=readFileSync(path)
        if(data.length<33||data.readBigUInt64BE(0)!==0x89504e470d0a1a0an||data.toString('ascii',12,16)!=='IHDR')
          throw Error('Expected PNG output')
        const id='m'+randomUUID().replaceAll('-','')
        const n={id,op:'image',raw:1,file:id+'.png',w:data.readUInt32BE(16),h:data.readUInt32BE(20),label:basename(path),strokes:[]}
        attach(current,n,origin)
        current.nodes.set(id,n)
        copies.push({id,data,target:join(dirname(file),n.file)})
      }
      const body=writeGraph(parseGraph(writeGraph(current),resolve)),written=[]
      try{
        for(const {target,data} of copies){
          writeFileSync(target,data,{flag:'wx'})
          written.push(target)
        }
        save(file,revision,body)
      }catch(e){for(const path of written) unlinkSync(path);throw e}
      for(const c of copies) console.log('returned',c.id,'from',origin.ref)
      return
    }
    if(!['plan','inspect','apply'].includes(command)) throw Error('Use inspect, plan or apply for a graph project')
    console.log('revision',revision)
    if(command==='apply'&&args.shift()!==revision) throw Error('Stale revision. Run plan again.')
    const next=command==='inspect'||!args.length?current:validate(readFileSync(args[0],'utf8'))
    for(const id of next.order){
      if(command==='inspect'&&args.length&&id!==args[0]) continue
      const n=next.nodes.get(id),before=current.nodes.get(id)
      console.log(id,n.op,n.type,n.frames,'frames',before?n.frames-before.frames:'new','inputs',inputs(n).join(',')||'-',n.stale?'stale':'current',n.label)
      if(n.origin) console.log('  edit',n.origin.cents,'cents',n.origin.note)
      for(const c of n.clips??[]) console.log(' ',c.lane,c.at,c.ref,c.rule,c.conflict?'conflict':c.freeze?'freeze':'ok')
    }
    for(const id of current.order) if(!next.nodes.has(id)) console.log('removed',id)
    if(command==='apply'){
      if(!args.length) throw Error('Specify a candidate manifest')
      save(file,revision,writeGraph(next))
    }
    return
  }
  const p=parse(text,resolve)
  if(command==='serve'){
    const {serve}=await import('./server.js')
    return serve(file,read,hash,(base,body)=>save(file,base,write(parse(body,resolve))))
  }
  if(command==='library'){
    for(const f of p.folders.values()) console.log('folder',f.id,f.parent,f.label)
    for(const s of p.sets.values()) console.log('set',s.id,s.parent,s.pick,s.takes.size,s.label)
    return
  }
  if(command==='takes'){
    const s=get(p.shots,args[0])
    for(const t of s.takes.values()){
      const m=get(p.media,t.id)
      console.log(t.id,t.id===s.pick?'picked':t.mark,m.stale?'stale':'current',m.frames,m.file,t.label)
    }
    return
  }
  if(command==='inspect'){
    console.log('revision',revision)
    console.log('project',p.title,p.fps,'fps')
    for(const b of args.length?[get(p.branches,args[0])]:p.branches.values()){
      console.log(b.archived?'archived':'branch',b.id,b.length,'frames',b.label)
      if(args.length) allClips(b).forEach((c,i)=>console.log(c.key||i+1,c.track||'V1',c.at,c.shot,c.id,c.pin,c.rule,c.conflict?'conflict':c.freeze?'freeze':'ok',get(p.media,c.id).file))
    }
    return report(work(p))
  }
  if(command==='plan'||command==='apply'){
    console.log('revision',revision)
    if(command==='apply'&&args.shift()!==revision) throw Error('Stale revision. Run plan again.')
    if(command==='plan'&&!args.length) return report(work(p))
    const commands=[[]]
    for(const arg of args) arg==='--'?commands.push([]):commands.at(-1).push(arg)
    const next=edit(p,commands,resolve)
    report(impact(p,next))
    if(command==='apply'){
      for(const m of next.media.values()) if(!existsSync(join(dirname(file),m.file))) throw Error('Missing '+m.file)
      save(file,revision,write(next))
    }
    return
  }
  if(command==='quote'){
    const result=quote(p,...args)
    console.log('batch',result.receipt,args[0],'outputs',result.cents,'cents')
    for(const m of result.inputs) console.log('input',m.id,m.frames,m.file)
    return
  }
  if(command==='return'){
    const [file,frames,...outputs]=args
    const {target,unit,refs,receipt,note}=readBrief(p,readFileSync(file,'utf8'),outputs.length)
    args=[target,frames,unit,refs,receipt,note,...outputs]
    command='deliver'
  }
  if(!['import','deliver','replace'].includes(command)) throw Error('Unknown command')
  const [id,frames,...paths]=args,replacing=command==='replace'
  const batch=command==='deliver'?paths.splice(0,4):null
  if(batch){
    const [unit,refs,receipt,note]=batch
    if(quote(p,paths.length,unit,refs,note).receipt!==receipt) throw Error('Stale batch inputs')
  }
  if(!paths.length||replacing&&paths.length>2) throw Error('Provide media')
  const receipt=replacing?paths.splice(1):[]
  const operations=[],copies=[]
  let create=!p.shots.has(id)
  for(const path of paths){
    const ext=extname(path).toLowerCase(),key='m'+randomUUID().replaceAll('-','')
    const target=key+ext
    if(!mediaPath.test(target)) throw Error('Choose supported media')
    copies.push([path,join(dirname(file),target)])
    if(replacing) operations.push(['replace',id,frames,target,...receipt])
    else{
      operations.push(['media',key,frames,target])
      if(batch) operations.push(['recipe',key,batch[0],batch[1],batch[3]])
      if(create){
        if(p.version===1&&!audio(target)) operations.push(['shot',id,key,id],['append',active(p)[0].id,id])
        else operations.push(['set',id,'-',key,id])
        create=false
      }
      operations.push(['take',id,key,basename(path,extname(path))])
    }
  }
  const next=edit(p,operations,resolve)
  report(impact(p,next))
  const added=[]
  try{
    for(const [from,to] of copies){copyFileSync(from,to,constants.COPYFILE_EXCL);added.push(to)}
    save(file,revision,write(next))
  }catch(e){for(const path of added) unlinkSync(path);throw e}
  for(const op of operations) console.log(...op)
}
main(process.argv.slice(2)).catch(e=>{console.error(e.message);process.exitCode=1})
