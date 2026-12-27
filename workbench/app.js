import {$,btn as B,dialog,error,notify,modal,input,select,download,clamp} from '../studio/ui.js'
import {project,write,timeline,effect,effects,placement,appendClip,visual,audible,downstream,rewire,inputs} from './model.js'
import {parse,ingest,openProject,resetFiles,archive,idFor,pull,accept,commit} from './io.js'
import {welcome,header,rail,tabs,editor,graph,inspector,description,duration} from './panels.js'
import {output} from '../studio/output.js'
import {renderer,movie,wave} from './render.js'
import {graphMenu,placeAdded,compatible} from './context.js'
import {requestImage} from './request.js'
import {checkBrief,attach,consumers,substitute} from './edits.js'
import {titleNode,insertTitle} from './titles.js'
import {player} from './player.js'
import {gestures,fit,transform} from './gestures.js'

const s={p:null,undo:[],redo:[],tool:'brush',width:32,color:'#f07438',px:78,busy:false}
const current=()=>s.p?.nodes.get(s.id)
const transport=player(s)
const value=id=>$('#'+id).value.trim()
const number=id=>Number(value(id))
const field=(label,id,v)=>input(label,id,v,'text','maxlength="160"')
const title=f=>f.replace(/\.[^.]+$/,'')
const snapshot=()=>({text:write(s.p),id:s.id,graph:s.graph,clip:s.clip,t:s.t})
function refresh(){
  dismissMenu()
  transport.stop()
  const n=current(),app=$('#app')
  if(!s.p){s.observer?.disconnect();app.innerHTML=welcome(!!$('#example'));document.title='Genesis';return}
  if(!n) s.graph=true
  if(n?.clips&&s.clip>=n.clips.length) s.clip=0
  if(!s.p.nodes.has(s.scope)) s.scope=null
  document.title=(s.full?s.p.title:n.label)+' · Genesis'
  const oldStage=$('#stage')
  const sx=oldStage?.scrollLeft,sy=oldStage?.scrollTop
  const left=$('#tracks')?.scrollLeft??0,top=$('#tracks')?.scrollTop??0
  const scroll=$('.inspector')?.scrollTop??0,tree=$('.tree')?.scrollTop??0
  s.tabs=s.tabs.filter(id=>s.p.nodes.has(id))
  if(n&&!s.graph&&!s.tabs.includes(n.id)) s.tabs.push(n.id)
  app.innerHTML=header(s,n)+'<div id="body">'+(s.full?rail(s):'')+'<main>'+
    (s.full&&s.tabs.length?tabs(s):'')+'<div class="view">'+(s.graph?graph(s):editor(s,n))+'</div></main>'+
    (n?inspector(s,n):s.p.nodes.size?'<aside class="inspector"><section><p>Select an asset to inspect it, or double-click to edit.</p></section></aside>':'')+'</div><div class="status">'+(LIVE?'Live project':s.full?s.p.nodes.size+' assets':'Single file')+
    '<div class="space"></div>'+(s.graph?'Project graph':description(s.p,n))+'</div>'
  if($('#map')) s.pan?transform(s):fit(s)
  if(s.zoom&&$('#picture')&&n.strokes){
    $('#picture').width=n.w;$('#picture').height=n.h
    $('#picture').style.width=n.w*s.zoom+'px'
    $('#stage').scrollLeft=sx||0;$('#stage').scrollTop=sy||0
  }
  if($('#tracks')){$('#tracks').scrollLeft=left;$('#tracks').scrollTop=top}
  if($('.inspector')) $('.inspector').scrollTop=scroll
  if($('.tree')) $('.tree').scrollTop=tree
  transport.paint()
}
function focus(id,graph=false,clip=0){
  if(s.id!==id||s.graph!==graph){
    if(s.id) s.times.set(s.id,s.t)
    if(graph&&s.scope&&!s.box?.has(id)){s.scope=id;s.pan=null}
    s.t=s.times.get(id)??0
    s.selection=null;s.zoom=0
  }
  Object.assign(s,{id,graph,clip})
}
function start(p,full,id=p.order.at(-1)){
  Object.assign(s,{p,full,extra:null,offset:0,scope:p.nodes.size>32?id:null,tabs:[],times:new Map(),t:0,clip:0,undo:[],redo:[],pan:null,zoom:0,id:null,selection:null,dirty:false})
  focus(id,full)
  s.draw=renderer(p);refresh()
}
function change(edit,after=()=>{},context){
  const prev=snapshot(),p=structuredClone(s.p)
  edit(p,p.nodes.get(s.id))
  const placed=placeAdded(s,p,context)
  const next=parse(write(p))
  s.undo.push(prev)
  if(s.undo.length>100) s.undo.shift()
  s.redo=[];s.dirty=true;s.p=next;s.draw=renderer(next)
  if(placed){
    s.pan=placed.pan
    if(s.scope) s.extra={scope:s.scope,boxes:placed.boxes,ids:[...(s.extra?.ids??[]),...placed.added.map(n=>n.id)]}
  }
  after()
  refresh()
}
function undo(from,to){
  if(!from.length) return
  to.push(snapshot())
  const {text,id,graph,clip,t}=from.pop()
  s.p=parse(text);s.draw=renderer(s.p);s.dirty=true
  focus(id,graph,clip);s.t=t;s.selection=null;s.pan=null
  refresh()
}
function safeToLeave(){
  return !s.dirty||confirm('Leave this document and discard unsaved edits?')
}
async function load(list,context){
  if(!list.length||s.busy) return
  const ticket=list.find(f=>f.name.endsWith('.brief'))
  if(!ticket&&context?.results) throw Error('Include edit.brief with the results')
  const opening=list.some(f=>/\.(zip|genesis)$/i.test(f.name))
  s.busy=true
  try{
    if(opening){
      if(LIVE) throw Error('Open a separate project in the standalone editor')
      if(safeToLeave()) start(await openProject(list),true)
      return
    }
    const fresh=!s.p
    const before=s.p
    const p=fresh?project(title(list[0].name)||'Untitled'):parse(write(s.p))
    const ids=[]
    if(ticket&&!s.p) throw Error('Open the project that requested the edit first')
    const origin=ticket?checkBrief(p,await ticket.text(),list.length-1):null
    for(const file of list){
      if(file===ticket) continue
      const n=await ingest(p,file)
      if(origin) attach(p,n,origin)
      ids.push(n.id)
    }
    if(s.p!==before) throw Error('Document changed during import. Please retry.')
    const next=parse(write(p))
    if(fresh){
      const first=next.nodes.get(ids[0])
      if(ids.length===1&&first.op==='video'){
        const cut=timeline('timeline1',title(first.label))
        cut.clips.push(placement(first));next.nodes.set(cut.id,cut)
        start(parse(write(next)),false,cut.id)
        if(!first.sound) notify('Opened as video only. No decodable audio track.')
      }else start(next,ids.length>1)
    }else{
      const cut=!origin&&current()?.clips&&!s.graph
      if(!s.full&&!cut) s.full=true
      change(p=>{
        for(const id of ids) p.nodes.set(id,next.nodes.get(id))
        if(cut){
          const n=p.nodes.get(s.id)
          for(const id of ids) appendClip(p,n,id)
        }
      },()=>{
        if(cut){s.clip=current().clips.length-ids.length;s.t=current().clips[s.clip].at/s.p.fps}
        else if(!s.graph){focus(origin?.ref??ids.at(-1),true);s.pan=null}
        if(origin) notify(ids.length+' returned · existing connections preserved')
      },context)
    }
  }finally{s.busy=false}
}
function create(op,wrap=false,context){
  const fresh=!s.p,src=s.p?.nodes.get(context.source??s.id)
  const name=wrap?title(src.label)+' sequence':op==='title'?'Title':op==='timeline'?'Untitled timeline':'Untitled image'
  modal(op==='timeline'?'New timeline':op==='title'?'New title':'New image',field('Name','name',name)+
    '<div class="pair">'+input('Width','w',op==='image'?1920:1280,'number','min="1" max="8192"')+
    input('Height','h',op==='image'?1080:720,'number','min="1" max="8192"')+'</div>'+
    (wrap?'<p>The first clip will reference the selected output.</p>':''),'Create',()=>{
      const p=s.p??project(value('name')),id=idFor(p,op)
      const n=op==='title'?titleNode(id,value('name'),number('w'),number('h')):op==='timeline'?timeline(id,value('name')):{id,label:value('name'),op:'canvas',strokes:[]}
      n.w=number('w');n.h=number('h')
      if(wrap) appendClip(p,n,src.id)
      if(fresh){
        p.nodes.set(id,n)
        start(parse(write(p)),false,id)
      }else change(d=>d.nodes.set(id,n),()=>{if(!s.graph){focus(id);s.pan=null}},context)
      dialog.close()
    })
}
function addEffect(onClip=false,context={},op){
  const owner=current(),n=onClip?s.p.nodes.get(owner.clips[s.clip].ref):s.p.nodes.get(context.source??s.id)
  const options=compatible(n)
  op??=options[0][0]
  modal('Add operation',select('Operation','effect',options.map(([id,o])=>[id,o.title]),op)+
    '<div id="second"></div>'+field('Output name','name',effects[op].title),'Add operation',()=>{
      const op=value('effect'),id=idFor(s.p,op),refs=[n.id]
      if($('#other')) refs.push(value('other'))
      change((p,cut)=>{
        p.nodes.set(id,effect(id,op,refs,value('name')))
        if(onClip) cut.clips[s.clip].ref=id
      },()=>{
        if(onClip&&!s.full) s.full=true
        if(!s.graph){focus(id,!onClip);s.pan=null}
      },context)
      dialog.close()
    })
  $('#effect').onchange=()=>{
    const op=value('effect')
    $('#name').value=effects[op].title
    $('#second').innerHTML=effects[op].ports.length===2?
      select(effects[op].ports[1],'other',[...s.p.nodes.values()].filter(op==='mix'?audible:visual).sort((a,b)=>Number(a.id===n.id)-Number(b.id===n.id)).map(m=>[m.id,m.label])):''
  }
  $('#effect').onchange()
}
function insert(ref,lane,at){
  change((p,n)=>n.clips.push(placement(p.nodes.get(ref),at,lane,p.fps)),()=>{s.clip=current().clips.length-1;s.t=at/s.p.fps})
}
function addClip(){
  const n=current(),blocked=downstream(s.p,n.id)
  const options=[...s.p.nodes.values()].filter(m=>m.id!==n.id&&!blocked.has(m.id))
  if(!options.length) return $('#file').click()
  modal('Add clip',select('Source','ref',options.map(m=>[m.id,m.label]))+'<div id="lanes"></div>'+
    input('Start frame','at',n.clips.length?n.frames:0,'number','min="0"')+
    B('import','FolderOpen','Import and append files'),'Add clip',()=>{
      insert(value('ref'),value('track'),number('at'));dialog.close()
    })
  const tracks=()=>{
    const m=s.p.nodes.get(value('ref'))
    const names=[...(visual(m)?['V']:[]),...(audible(m)?['A']:[])].flatMap(prefix=>Array.from({length:9},(_,i)=>prefix+(i+1)))
    $('#lanes').innerHTML=select('Track','track',names.map(k=>[k,k]))
    $('#at').value=Math.max(0,...n.clips.filter(c=>c.lane===names[0]).map(c=>c.at+c.length))
    $('#track').onchange=()=>$('#at').value=Math.max(0,...n.clips.filter(c=>c.lane===value('track')).map(c=>c.at+c.length))
  }
  $('#ref').onchange=tracks;tracks()
}
async function save(backup=false){
  if(s.busy) return
  s.busy=true
  try{
    const p=s.p
    if(LIVE&&!backup) await commit(p)
    else await archive(p)
    if(p===s.p&&(!LIVE||!backup)) s.dirty=false
    refresh();notify(LIVE&&!backup?'Saved to disk':'Project ZIP downloaded')
  }finally{s.busy=false}
}
async function exportFile(){
  const n=current(),p=s.p,name=title(n.label)||'Export'
  if(n.type==='image'){
    const img=await s.draw(n.id)
    download(name+'.png',await new Promise(ok=>img.toBlob(ok)))
    return
  }
  const audio=n.type==='audio',seconds=duration(p,n)
  if(!audio){
    const check=new Set([n.id])
    for(const id of check){
      const node=p.nodes.get(id)
      if(node.clips?.some(c=>c.conflict)) throw Error('Resolve short clips in '+node.label+' before export')
      for(const ref of inputs(node)) check.add(ref)
    }
  }
  const ext=audio?'wav':'webm',filename=name+'.'+ext
  const total=audio?Math.max(1,Math.round(seconds*48000)):n.frames
  const controller=new AbortController()
  const cancel=()=>controller.abort()
  s.busy=true
  let out
  try{
    out=await output(filename,audio?'audio/wav':'video/webm',audio?total*4:seconds*641000)
    modal('Rendering '+ext.toUpperCase(),'<progress max="'+total+'" value="0"></progress>')
    const bar=$('progress'),progress=value=>bar.value=value
    dialog.addEventListener('close',cancel)
    const blob=await (audio?wave(p,n,total,out,progress,controller.signal):movie(p,n,s.draw,out,progress,controller.signal))
    if(blob) download(filename,blob)
    else notify('Export saved')
    dialog.close()
  }catch(e){
    await out?.abort()
    throw e
  }finally{
    dialog.removeEventListener('close',cancel)
    s.busy=false
  }
}
let fileContext
async function action(command,context={}){
  const [a,id]=command.split(' '),n=context.source?s.p.nodes.get(context.source):current()
  if(a==='play') return transport.play()
  transport.stop()
  switch(a){
    case 'home':
      if(LIVE) {focus(s.id,true);refresh()}
      else if(safeToLeave()){s.p=null;s.dirty=false;resetFiles();refresh()}
      break
    case 'close': dialog.close();break
    case 'open':case 'import':fileContext=context;dialog.close();$('#file').click();break
    case 'example':{
      const data=$('#example')
      if(!data||s.p||s.busy) return
      const bytes=Uint8Array.from(atob(data.textContent),c=>c.charCodeAt(0))
      await load([new File([bytes],'Observatory.zip')])
      if(s.p?.nodes.has('film')){focus('film');refresh()}
      break
    }
    case 'folder':$('#folder').click();break
    case 'project':
      modal('New project',field('Project name','name','Untitled'),'Create',()=>{
        start(parse(write(project(value('name')))),true)
        dialog.close()
      });break
    case 'promote':
      modal('Save as Genesis project',field('Project name','name',s.p.title)+'<p>Keep the originals and editable operations together in one ZIP.</p>','Save project',async()=>{
        change(p=>p.title=value('name'),()=>{s.full=true})
        await save();dialog.close()
      });break
    case 'save':case 'backup':await save(a==='backup');break
    case 'export':await exportFile();break
    case 'create':modal('Create',B('image','Image','New image')+B('title','Type','New title')+B('timeline','Clapperboard','New timeline')+B('import','FolderOpen','Import media'));break
    case 'title':case 'timeline':case 'image':case 'wrap':create(a==='wrap'?'timeline':a,a==='wrap',context);break
    case 'overlayTitle':{
      const id=idFor(s.p,'title')
      modal('Title at playhead',field('Text','wording','Title'),'Insert',()=>{
        const at=Math.min(Math.floor(s.t*s.p.fps),n.frames-1)
        change((p,cut)=>insertTitle(p,cut,titleNode(id,value('wording'),n.w,n.h),at),()=>s.clip=current().clips.length-1)
        dialog.close()
      })
      break
    }
    case 'addEffect':addEffect(false,context,id);break
    case 'clipEffect':addEffect(true);break
    case 'extend':
      modal('Use this output',B('addEffect','Workflow','Add operation')+B('wrap','Clapperboard','Create timeline'))
      for(const item of dialog.querySelectorAll('article button')) item.onclick=e=>{
        e.stopPropagation()
        run(item.dataset.do,context)
      }
      break
    case 'request':{
      const opts=n.origin
      modal('Request image edit',field('Instructions','note',opts?.note??'')+
        '<div class="pair">'+input('Variants','count',1,'number','min="1" max="9999"')+
        input('Cents per result','price',opts?.cents??0,'number','min="0" max="99999999"')+
        '</div><p id="estimate"></p><p>The ZIP contains this image, a mask and a brief for your worker. Transparent areas form the mask. Opaque images use the entire frame.</p>',
        'Download request',async()=>{
          await requestImage(n,s.draw,value('count'),value('price'),value('note'))
          dialog.close()
        })
      $('#note').maxLength=2000
      const estimate=()=>$('#estimate').textContent='Estimated total $'+(number('count')*number('price')/100).toFixed(2)+' · No provider is called.'
      $('#count').oninput=$('#price').oninput=estimate;estimate()
      break
    }
    case 'return':
      modal('Import edit results','<p>Select the original edit.brief together with the finished PNG files. The source must match the request.</p>'+B('files','FolderOpen','Select brief and results','outline'))
      break
    case 'files':dialog.close();$('#results').click();break
    case 'use':{
      const uses=consumers(s.p,n.origin.ref)
      const list=uses.map(m=>[m.id,m.label])
      if(list.length>1) list.push(['*','All '+list.length+' uses'])
      modal('Use this result',select('Replace original in','target',list)+'<p>All placements in the chosen asset will use this result. The source and alternatives stay available.</p>','Replace',()=>{
        change(p=>substitute(p,n.id,value('target')))
        dialog.close()
      })
      break
    }
    case 'compare':{
      modal('Original and result','<div class="comparison"><div>Original<canvas id="before"></canvas></div><div>Result<canvas id="after"></canvas></div></div>')
      for(const [id,el] of [[n.origin.ref,$('#before')],[n.id,$('#after')]]){
        const img=await s.draw(id,0,1200)
        el.width=img.width;el.height=img.height;el.getContext('2d').drawImage(img,0,0)
      }
      break
    }
    case 'addClip':addClip();break
    case 'undo':undo(s.undo,s.redo);break
    case 'redo':undo(s.redo,s.undo);break
    case 'scope':
      s.extra=null;s.offset=s.graph?0:Math.floor(s.clip/6)*6
      s.scope=s.graph&&s.scope===s.id?null:s.id;s.pan=null;focus(s.id,true);refresh();break
    case 'prevPage':case 'nextPage':
      s.extra=null;s.offset+=a==='prevPage'?-6:6;s.pan=null;refresh();break
    case 'whole':s.scope=null;s.pan=null;refresh();break
    case 'map':
      if(s.scope&&!s.graph){s.scope=s.id;s.offset=Math.floor(s.clip/6)*6;s.pan=null}
      focus(s.id,true);refresh();break
    case 'edit':case 'view':focus(id||s.id);refresh();break
    case 'back':focus([...s.p.nodes.values()].find(m=>m.clips).id);refresh();break
    case 'closeTab':
      s.tabs=s.tabs.filter(k=>k!==id)
      if(id===s.id&&!s.graph) focus(s.tabs.at(-1)??id,!s.tabs.length)
      refresh();break
    case 'tool':s.tool=id;refresh();break
    case 'clear':change((p,n)=>n.strokes=[]);break
    case 'rename':
    case 'fork':
      modal(a==='fork'?'Fork':'Rename',field('Name','name',n.label+(a==='fork'?' copy':'')),a==='fork'?'Fork':'Rename',()=>{
        const key=a==='fork'?idFor(s.p,n.op):n.id
        change(p=>p.nodes.set(key,{...n,id:key,label:value('name'),pos:a==='fork'?undefined:n.pos}),()=>{
          if(!s.graph){focus(key);s.pan=null}
        },{source:n.id})
        dialog.close()
      });break
    case 'delete':
      if(s.p.used.get(n.id).size) throw Error('Remove references first')
      change(p=>p.nodes.delete(s.id),()=>{focus(s.p.order.at(-1),true);s.pan=null});break
    case 'layout':change(p=>{for(const n of p.nodes.values()) delete n.pos},()=>s.pan=null);break
    case 'fit':fit(s);break
    case 'more':case 'less':transform(s,a==='more'?1.2:1/1.2);break
    case 'zoom':s.zoom=0;refresh();break
    case 'out':case 'in':s.zoom=clamp((s.zoom||$('#picture').clientWidth/n.w)*(a==='in'?1.25:.8),.025,12);refresh();break
    case 'rewind':transport.seek(s.selection?.[0]??0);break
    case 'all':s.selection=[0,duration(s.p,n)];transport.seek(0);break
    case 'trim':
      if(s.selection) change((p,n)=>{
        const [a,b]=s.selection
        n.end=Math.min(n.end,n.start+Math.round(b*1000));n.start+=Math.round(a*1000)
      },()=>{s.t=0;s.selection=null})
      break
    case 'untrim':change((p,n)=>{n.start=0;n.end=n.ms},()=>{s.t=0;s.selection=null});break
    case 'fitTime':
      s.px=clamp(($('#tracks').clientWidth-65)*s.p.fps/n.frames,.01,500)
      refresh();$('#tracks').scrollLeft=0;break
    case 'wide':case 'narrow':s.px=clamp(s.px*(a==='wide'?1.5:1/1.5),.05,500);refresh();break
    case 'remove':change((p,n)=>n.clips.splice(s.clip,1),()=>s.clip=0);break
    case 'timing':
      change((p,n)=>{
        const c=n.clips[s.clip]
        c.at=number('at')
        c.rule=value('policy')==='follow'?'follow':(value('policy')==='hold'?'hold ':'')+'trim '+number('first')+'..'+(number('first')+number('length'))
      });break
    case 'split':
      change((p,n)=>{
        const c=n.clips[s.clip],at=Math.round(s.t*p.fps)
        if(!c||at<=c.at||at>=c.at+c.length) throw Error('Move the playhead inside the selected clip')
        const rule='hold trim ',middle=c.first+at-c.at
        n.clips.splice(s.clip,1,{...c,rule:rule+c.first+'..'+middle},{...c,at,rule:rule+middle+'..'+(c.first+c.length)})
      },()=>s.clip++);break
  }
}
function run(command,context){action(command,context).catch(error)}
const dismissMenu=graphMenu(s,run)
document.onclick=e=>{
  const b=e.target.closest('[data-do],[data-open]')
  if(b) run(b.dataset.do||'view '+b.dataset.open)
}
// Coalesce continuous typing or a slider drag into a single undo step.
// Preserve the active DOM control and its caret while repainting the title.
function typeset(el){
  const prev=snapshot(),p=structuredClone(s.p),n=p.nodes.get(s.id)
  if(el.id==='words') n.lines=el.value.replaceAll('\t','    ').split('\n')
  else if(el.dataset.range) n[el.dataset.range]=+el.value
  else n[el.id==='ink'?'color':el.id]=el.id==='weight'?+el.value:el.value
  const next=parse(write(p))
  if(!el.dataset.editing){
    s.undo.push(prev)
    if(s.undo.length>100) s.undo.shift()
    el.dataset.editing='1'
  }
  s.p=next;s.draw=renderer(next);s.redo=[];s.dirty=true
  $('[data-do=undo]').disabled=false
  $('[data-do=redo]').disabled=true
  if($('[data-do=save] span')) $('[data-do=save] span').textContent='Save project •'
  transport.seek(0)
}
document.oninput=e=>{
  const el=e.target,k=el.dataset.range
  if(el.closest('#typeset')){
    if(k) el.previousElementSibling.textContent=el.value
    try{typeset(el)}catch(e){error(e);refresh()}
    return
  }
  if(el.id==='seek'){transport.stop();transport.seek(+el.value)}
  if(el.id==='search') for(const b of document.querySelectorAll('[data-open]')) b.hidden=!b.textContent.toLowerCase().includes(el.value.toLowerCase())
  if(el.id==='color') s.color=el.value
  if(['first','length'].includes(el.id)&&value('policy')==='follow') $('#policy').value='hold'
  if(k){
    el.previousElementSibling.textContent=el.value
    if(k==='width') s.width=+el.value
  }
}
document.onchange=e=>{
  const el=e.target,k=el.dataset.range
  try{
    if(el.closest('#typeset')){delete el.dataset.editing;return}
    if(el.id==='color'){s.tool='brush';refresh()}
    if(el.files){load([...el.files],el.id==='results'?{results:true}:fileContext).catch(error);fileContext=undefined;el.value='';return}
    if(el.dataset.connect!=null) change((p,n)=>rewire(p,n,+el.dataset.connect,el.value))
    if(k&&k!=='width') change((p,n)=>{(n.clips?n.clips[s.clip]:n)[k]=+el.value})
  }catch(ex){error(ex);refresh()}
}
document.onpaste=e=>{
  if(dialog.open||e.target.matches('input,textarea')) return
  const files=[...e.clipboardData.files]
  if(files.length) load(files).catch(error)
}
document.onkeydown=e=>{
  if(dialog.open||e.target.matches('input,select,textarea')) return
  const mod=e.ctrlKey||e.metaKey,k=e.key.toLowerCase()
  let cmd=mod&&k==='o'?'open':null
  if(s.p){
    if(mod&&k==='s') cmd=s.full?'save':'export'
    if(mod&&k==='z') cmd=e.shiftKey?'redo':'undo'
    if(k===' '&&$('#seek')) cmd='play'
    if(k==='escape'&&s.full) cmd='map'
    if(k==='delete'&&!s.graph&&current()?.clips?.[s.clip]) cmd='remove'
    if(k==='enter'&&s.graph&&current()) cmd='edit'
    if(!mod&&current()?.strokes&&!s.graph&&['b','e'].includes(k)) cmd=k==='b'?'tool brush':'tool erase'
  }
  if(cmd){e.preventDefault();run(cmd)}
}
window.addEventListener('beforeunload',e=>{if(s.dirty){e.preventDefault();e.returnValue=true}})
gestures(s,{refresh,focus,change,load,transport,insert,run})
if(LIVE){
  let pulling=false
  const update=async()=>{
    if($('#context')||pulling||s.busy||s.dirty||dialog.open||s.play||s.pointer) return
    pulling=true
    const before=s.p
    try{
      const next=await pull()
      if(!next||s.busy||s.dirty||s.p!==before||dialog.open||s.play||s.pointer) return
      accept(next.tag)
      if(!before) start(next.p,true)
      else{
        s.p=next.p;s.draw=renderer(s.p);s.undo=[];s.redo=[];s.pan=null
        if(s.id&&!current()) focus(undefined,true)
        refresh();notify('Updated from disk')
      }
    }catch(e){error(e)}finally{pulling=false}
  }
  update();setInterval(update,1500)
}else refresh()
