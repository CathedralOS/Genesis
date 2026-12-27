import {btn as B,esc as E,icon as I,select,input,fmt} from '../studio/ui.js'
import {fonts,alignments} from './titles.js'
import {consumers} from './edits.js'
import {effects,isEffect,inputs,types,visual,audible,downstream} from './model.js'

export const symbol=n=>n.op==='title'?'Type':n.clips?'Clapperboard':isEffect(n)?'Workflow':n.type==='audio'?'AudioLines':n.type==='image'?'Image':'Film'
const small=n=>'<small>'+E(n)+'</small>'
const label=n=>n.op==='title'?'Title':n.origin?'Edit result':effects[n.op]?.title??(n.clips?'Timeline':types[n.type])
export const duration=(p,n)=>n.op==='audio'?(n.end-n.start)/1000:n.frames/p.fps
export const time=t=>fmt(t)+'.'+String(Math.floor((t+1e-8)*1000)%1000).padStart(3,'0')
export const description=(p,n)=>(visual(n)?n.w+' × '+n.h:'')+(n.type==='image'?'':(visual(n)?'   /   ':'')+time(duration(p,n)))
const count=(p,n)=>p.used.get(n.id).size
const mark='<svg class="mark" viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"><path d="M31 11A15 15 0 1 0 32 18H18M25 11A10 10 0 1 0 24 26"/></svg>'
const brand='<button class="brand" data-do="home" title="Home">'+mark+'Genesis</button>'
export function welcome(example=false){
  let lines=''
  for(let i=0;i<62;i++){
    const x=i*5
    lines+='<path d="M '+(200-x)+' 550 C '+(940-x*1.5)+' '+(430-x)+' '+(20+x)+' '+(260+x*.46)+' '+(450+x)+' -80" stroke="url(#ink)" stroke-width="1.55"/>'
  }
  return '<div class="welcome"><header>'+brand+'</header><section><div class="art"><svg viewBox="0 0 620 480" fill="none"><defs><linearGradient id="ink" x1="0" y1="1" x2=".85" y2="0"><stop stop-color="#574334"/><stop offset=".35" stop-color="#ff9355"/><stop offset=".62" stop-color="#ffd0a4"/><stop offset="1" stop-color="#ac5936"/></linearGradient></defs>'+lines+'</svg></div>'+
  '<div class="start"><h1>Open or create</h1><p>Drop an image, recording, video or project here.</p>'+
  '<div class="openers">'+B('open','FolderOpen','Open file','primary')+B('folder','FolderInput','Open project folder')+'</div>'+
  '<div class="create">'+B('image','Image','New image')+B('timeline','Clapperboard','New timeline')+B('project','Workflow','New project')+
    (example?B('example','CirclePlay','Open example · Observatory'):'')+'</div></div></section>'+
  '<footer><span>Ctrl O &nbsp; Open</span><span>Ctrl V &nbsp; Paste image</span></footer></div>'
}
export function header(s,n){
  return '<header>'+brand+'<em></em>'+(!LIVE?B('open','FolderOpen','','','Open file or project'):'')+
    (s.full?B('map','Workflow',s.p.title,s.graph?'active':'','Project graph'):'')+
    (n&&(!s.graph||!s.full)?I('ChevronRight',14)+'<b class="filename">'+E(n.label)+'</b>':'')+
    '<div class="space"></div>'+B('undo','Undo2','','','Undo',!s.undo.length)+B('redo','Redo2','','','Redo',!s.redo.length)+'<em></em>'+
    (!s.full?B('promote','Workflow','Save as project','outline'):(LIVE?B('backup','Download','','','Download project ZIP'):'')+B('save','Save',s.dirty?'Save project •':'Save project','outline'))+
    (n?B('export','ArrowDownToLine',s.full?'Export':'Save copy','primary'):'')+'</header>'
}
export function rail(s){
  const nodes=[...s.p.nodes.values()]
  return '<aside class="rail"><div class="row">'+B('map','Workflow','Project graph',s.graph?'active':'')+B('create','Plus','','outline','Create')+'</div>'+
    '<div class="search">'+I('Search',14)+'<input id="search" placeholder="Find in project"></div><div class="tree">'+
    [['Timelines',n=>n.clips],['Operations',isEffect],['Sources',n=>!n.clips&&!isEffect(n)]].map(([title,filter])=>{
      const group=nodes.filter(filter)
      return group.length?'<h4>'+title+' <span>'+group.length+'</span></h4>'+group.map(n=>'<button data-open="'+n.id+'" draggable="true" class="'+n.type+(s.id===n.id?' current':'')+'" title="'+E(n.label)+'">'+I(symbol(n))+'<span>'+E(n.label)+'</span></button>').join(''):''
    }).join('')+'</div>'+B('import','Plus','Import media','outline')+'</aside>'
}
export function tabs(s){
  return '<nav>'+s.tabs.map(id=>s.p.nodes.get(id)).filter(Boolean).map(n=>'<div class="tab '+(!s.graph&&s.id===n.id?'on':'')+'">'+B('view '+n.id,symbol(n),n.label)+B('closeTab '+n.id,'X','','','Close tab')+'</div>').join('')+'</nav>'
}
const port=(ref,i,y)=>'<i class="port" data-index="'+i+'" data-from="'+ref+'" style="top:'+y+'px"></i>'
// A local view shows one dependency hop in either direction. The full
// graph and every timeline still share the original node identities.
const batch=6
function ports(s,n){
  const refs=inputs(n)
  if(refs.length<=batch) return refs.map((ref,index)=>({index,ref}))
  // Keep each timeline compact in the overview. When tracing a specific
  // timeline, retain real clip indices so rewiring changes just that use.
  if(n.id!==s.scope) return null
  return refs.slice(s.offset,s.offset+batch).map((ref,i)=>({ref,index:s.offset+i}))
}
function neighborhood(p,id,ports,extra){
  if(!id) return p
  const include=new Set([id,...extra,...ports.get(id).map(port=>port.ref),...p.used.get(id)])
  return {nodes:new Map([...p.nodes].filter(([key])=>include.has(key))),order:p.order.filter(key=>include.has(key))}
}
export function layout(p,local,rows){
  const cols=new Map(),box=new Map()
  for(const id of p.order){
    const n=p.nodes.get(id),col=cols.get(n.depth)??{height:0,items:[]}
    const h=151+(rows.get(id)?.length??1)*23
    box.set(id,{x:n.depth*294,y:col.height,h})
    col.items.push(n);col.height+=h+46;cols.set(n.depth,col)
  }
  const height=Math.max(...[...cols.values()].map(c=>c.height))
  const depths=[...cols.keys()].sort((a,b)=>a-b)
  for(const col of cols.values()) for(const n of col.items){
    const b=box.get(n.id)
    b.y+=Math.round((height-col.height)/2)
    if(local) b.x=depths.indexOf(n.depth)*294
    else if(n.pos) [b.x,b.y]=n.pos
  }
  return box
}
export const curve=(x,y,a,b)=>{
  const d=Math.max(46,Math.abs(a-x)*.5)
  return 'M'+x+' '+y+' C'+(x+d)+' '+y+' '+(a-d)+' '+b+' '+a+' '+b
}
export function wires(s){
  const edges=[]
  for(const n of s.p.nodes.values()){
    const end=s.box.get(n.id)
    if(!end) continue
    const ports=s.ports.get(n.id)
    const refs=ports?ports.map(p=>p.ref):[...new Set(inputs(n))]
    refs.forEach((ref,i)=>{
      const start=s.box.get(ref)
      if(!start) return
      edges.push('<path class="'+(s.id===ref||s.id===n.id?'lit':'')+'" d="'+curve(start.x+204,start.y+63,end.x,end.y+152+(ports?i:0)*23)+'"/>')
    })
  }
  return edges.join('')
}
export function graph(s){
  const total=s.p.nodes.get(s.scope)?.clips?.length??0
  if(!s.offset||s.offset>=total) s.offset=0
  s.ports=new Map([...s.p.nodes.values()].map(n=>[n.id,ports(s,n)]))
  const local=s.scope&&s.scope===s.extra?.scope?s.extra:null
  const visible=neighborhood(s.p,s.scope,s.ports,local?.ids??[])
  s.box=layout(visible,!!s.scope,s.ports)
  if(local) for(const [id,b] of local.boxes) if(s.box.has(id)) s.box.set(id,{...b})
  const pages=total>batch?'<div class="row pages">'+B('prevPage','ChevronLeft','','','Previous clips',!s.offset)+'Clips '+(s.offset+1)+'–'+Math.min(total,s.offset+batch)+' of '+total+B('nextPage','ChevronRight','','','Next clips',s.offset+batch>=total)+'</div>':''
  if(!s.p.nodes.size) return '<section class="empty">'+I('Workflow',32)+'<h2>'+E(s.p.title)+'</h2><p>Drop media here to start a graph.</p><div class="row">'+B('import','FolderOpen','Import media','primary')+B('image','Image','New image','outline')+B('title','Type','New title','outline')+B('timeline','Clapperboard','New timeline','outline')+'</div></section>'
  return '<div class="toolbar">'+I('Workflow')+(s.scope?B('whole','ArrowLeft','Full graph'):'<b>Project graph</b>')+'<em></em>'+(s.id?B('addEffect','Plus','Operation','outline')+B('wrap','Clapperboard','Create timeline'):B('create','Plus','Create','outline'))+
    '<div class="space"></div>'+B('layout','LayoutGrid','','','Auto arrange')+B('less','ZoomOut','','','Zoom out')+B('fit','Scan','Fit')+B('more','ZoomIn','','','Zoom in')+'</div>'+
    '<div id="map"><div id="world"><svg id="lines">'+wires(s)+'</svg>'+
    [...visible.nodes.values()].map(n=>{
      const sockets=s.ports.get(n.id)
      const {x,y,h}=s.box.get(n.id)
      return '<div class="node '+n.type+(n.id===s.id?' chosen':'')+'" data-node="'+n.id+'" style="left:'+x+'px;top:'+y+'px;height:'+h+'px">'+
        '<div class="nhead">'+I(symbol(n))+'<b>'+E(n.label)+'</b></div><canvas width="364" height="126" data-mini="'+n.id+'"></canvas>'+
        '<div class="meta">'+E(label(n))+(n.stale?'<strong class="old">Stale</strong>':'')+small(n.type==='image'?'Still':fmt(duration(s.p,n)))+'</div><i class="port out" title="Drag to empty space, an input or a timeline"></i>'+
        (sockets?sockets.map(({ref,index},i)=>(n.origin?'':port(ref,index,152+i*23))+'<div class="inlet">'+(n.origin?'Original':n.clips?n.clips[index].lane+' · '+fmt(n.clips[index].at/s.p.fps):effects[n.op].ports[index])+'<span>'+E(s.p.nodes.get(ref).label)+'</span></div>').join(''):
          '<div class="inlet">'+n.clips.length+' clips <span>'+new Set(inputs(n)).size+' sources</span></div>')+'</div>'
    }).join('')+'</div>'+pages+'<div class="hint">Double-click to edit &nbsp; · &nbsp; Drag an output to an input or empty space &nbsp; · &nbsp; Scroll to zoom</div></div>'
}
const range=(k,v,max=100,min=0,name=k)=>'<label class="range"><span>'+E(name)+'</span><output>'+v+'</output><input data-range="'+k+'" type="range" min="'+min+'" max="'+max+'" value="'+v+'"></label>'
const group=(txt,body)=>'<section><h4>'+txt+'</h4>'+body+'</section>'
function fields(n){
  return effects[n.op].params.map(([k,min,max])=>range(k,n[k],max,min)).join('')
}
function choices(s,n,ref,attr,test){
  const exclude=downstream(s.p,n.id)
  return '<select '+attr+'>'+[...s.p.nodes.values()].filter(m=>n.id!==m.id&&!exclude.has(m.id)&&test(m))
    .map(m=>'<option value="'+m.id+'" '+(m.id===ref?'selected':'')+'>'+E(m.label)+'</option>').join('')+'</select>'
}
export function inspector(s,n){
  const used=[...s.p.used.get(n.id)].map(id=>s.p.nodes.get(id))
  let content=''
  const head='<div class="row name">'+I(symbol(n))+'<b>'+E(n.label)+'</b>'+B('rename','PenLine','','','Rename')+'</div>'+small(label(n)+'   /   '+description(s.p,n))
  if(s.graph){
    content='<canvas id="preview" width="440" height="248"></canvas>'+B('edit',symbol(n),'Open editor','outline wide')
  }
  if(n.stale) content+='<p class="warn">An edit input has changed. The last result is still visible.</p>'
  if(n.origin){
    const uses=consumers(s.p,n.origin.ref)
    content+=group('External edit','<p>'+E(n.origin.note)+'</p>'+B('compare','Columns2','Compare','outline wide')+
      (uses.length?B('use','Link2','Use in…','outline wide','Use this result',n.stale):'')+
      B('view '+n.origin.ref,'CornerDownRight','Open original','wide'))
  }
  if(n.op==='title'&&!s.graph){
    content+='<section id="typeset"><h4>Typography</h4><label>Text<textarea rows="4" id="words">'+E(n.lines.join('\n'))+'</textarea></label>'+
      select('Typeface','family',fonts.map(f=>[f,f]),n.family)+
      '<div class="pair">'+select('Weight','weight',[...new Set([300,400,500,600,700,800,900,n.weight])].map(w=>[w,w]),n.weight)+
      input('Color','ink',n.color,'color')+'</div>'+
      select('Alignment','align',alignments.map(a=>[a,a]),n.align)+range('size',n.size,Math.max(n.h,n.size),1,'Size · px')+range('x',n.x)+range('y',n.y)+'</section>'
  }
  if(n.type==='image') content+=group('External worker',B('request','ArrowUpRight','Request image edit','wide','Request image edit',n.stale)+B('return','ArrowDownToLine','Import results','wide'))
  if(isEffect(n)){
    content+=group('Inputs',n.refs.map((ref,i)=>'<label>'+effects[n.op].ports[i]+choices(s,n,ref,'data-connect="'+i+'"',['gain','mix'].includes(n.op)?audible:visual)+'</label>').join(''))+group(effects[n.op].title,fields(n))
  }
  if(!s.graph&&n.strokes){
    content+=group('Tools','<div class="row tools">'+[['brush','Brush','Paint'],['erase','Eraser','Erase'],['restore','RotateCcw','Restore']].map(([id,ic,txt])=>B('tool '+id,ic,txt,s.tool===id?'active':'')).join('')+'</div>'+
      '<label class="row color">Color<input id="color" type="color" value="'+s.color+'"></label>'+range('width',s.width,300,1,'Size · px'))+
      group('Layers','<div class="row">'+I('Layers')+'Brushwork<div class="space"></div>'+B('clear','Trash2','','','Clear strokes',!n.strokes.length)+'</div><div class="row">'+I('Image')+(n.file?'Original':'Transparent base')+'</div>')
  }
  if(n.op==='audio'&&!s.graph){
    content+=group('Signal',range('gain',n.gain,300)+range('fadeIn',n.fadeIn,Math.max(n.fadeIn,Math.floor((n.end-n.start)/2)),0,'Fade in · ms')+range('fadeOut',n.fadeOut,Math.max(n.fadeOut,Math.floor((n.end-n.start)/2)),0,'Fade out · ms'))+
      group('Range',small(n.start+' – '+n.end+' ms')+B('untrim','RotateCcw','Restore full range','outline wide'))
  }
  if(n.clips&&!s.graph){
    const c=n.clips[s.clip]
    if(!c) content+=group('Placement','<p>Add a source or drag one onto a track. Select a clip to change its timing.</p>')
    else{
      const src=s.p.nodes.get(c.ref)
      content+=group('Clip · '+c.lane,choices(s,n,c.ref,'data-connect="'+s.clip+'"',c.lane[0]==='V'?visual:audible)+
        '<div class="row">'+B('view '+src.id,'CornerDownRight','Edit source')+B('clipEffect','Workflow','','','Insert operation on this clip')+B('remove','Trash2','','','Remove clip')+'</div>'+
        '<div class="pair">'+input('Start · fr','at',c.at,'number','min="0"')+input('Source in','first',c.first,'number','min="0"')+input('Length · fr','length',c.length,'number','min="1"')+
        select('Duration','policy',[['follow','Follow'],['hold','Hold'],['trim','Fixed']],c.rule.split(' ')[0])+'</div>'+
        (c.conflict?'<p class="warn">Source too short. Trim or hold before export.</p>':c.freeze?'<p>Last frame held beyond the source.</p>':'')+
        B('timing','Check','Apply timing','outline wide'))+
        group('Placement',range('level',c.level,100,0,c.lane[0]==='A'?'Gain':'Opacity / volume')+(c.lane[0]==='V'?range('scale',c.scale,400,1)+range('x',c.x)+range('y',c.y):''))
    }
  }
  if(s.full) content+=group('Used by · '+count(s.p,n),used.map(m=>B('view '+m.id,symbol(m),m.label,'wide')).join('')||small('No downstream uses'))+
    '<section>'+B('scope','Scan',s.scope===n.id?'Full graph':'Focus connections','wide')+B('fork','GitFork','Fork '+(n.clips?'timeline':'asset'),'wide')+B('delete','Trash2','Delete','wide','Delete',!!used.length)+'</section>'
  return '<aside class="inspector"><section>'+head+'</section>'+content+'</aside>'
}
export function transport(s,n){
  return '<div class="transport">'+B('rewind','SkipBack','','','Start')+B('play',s.play?'Pause':'Play','','active','Play or pause')+
    '<code id="time">'+time(s.t)+'</code><input aria-label="Seek" id="seek" type="range" min="0" max="'+duration(s.p,n)+'" step=".001" value="'+s.t+'"><code>'+time(duration(s.p,n))+'</code></div>'
}
export function editor(s,n){
  const sound=n.type==='audio'
  return '<div class="toolbar">'+(!s.full&&!n.clips&&[...s.p.nodes.values()].some(m=>m.clips)?B('back','ArrowLeft','Timeline'):'')+I(symbol(n))+'<b>'+E(n.label)+'</b><div class="space"></div>'+
    (n.op==='audio'?B('trim','Scissors','Trim to selection','outline','Trim to selection',!s.selection)+B('all','Scan','Select all'):'')+
    (n.strokes?B('out','ZoomOut','','','Zoom out')+B('zoom','Scan',s.zoom?Math.round(s.zoom*100)+'%':'Fit')+B('in','ZoomIn','','','Zoom in'):'')+
    (s.full?B('addEffect','Plus','Operation','outline')+B('wrap','Clapperboard','Create timeline'):'')+'</div>'+
    (sound?'<div id="sound"><div id="wave"><canvas id="picture" width="2200" height="640"></canvas><div id="selection"></div><i class="cursor"></i></div><code id="interval"></code></div>':
    '<div id="stage" class="'+(s.zoom?'zoomed':'')+'"><canvas class="'+(n.strokes?'paint':'')+'" id="picture"></canvas></div>')+
    (n.type!=='image'?transport(s,n):'')+(n.clips?tracks(s,n):'')
}
export function tracks(s,n){
  const fps=s.p.fps,px=s.px/fps
  const lanes=['V2','V1','A1','A2']
  for(const c of n.clips) if(!lanes.includes(c.lane)) lanes.push(c.lane)
  lanes.sort((a,b)=>a[0]!==b[0]?b.localeCompare(a):a[0]==='V'?b.localeCompare(a):a.localeCompare(b))
  const width=Math.max(720,n.frames*px+220),step=Math.max(1,Math.ceil(78/s.px),Math.ceil(n.frames/fps/12000))
  let ruler=''
  for(let at=0;at<width/s.px;at+=step) ruler+='<span style="left:'+at*s.px+'px">'+fmt(at)+'</span>'
  return '<div class="bar">'+B('addClip','Plus','Add clip','outline')+B('overlayTitle','Type','Title','','Insert title at playhead')+B('split','Scissors','Split')+B('fork','GitFork','Fork')+
    '<div class="space"></div>'+small(fps+' fps')+B('fitTime','Scan','','','Fit timeline')+B('narrow','ZoomOut','','','Zoom out')+B('wide','ZoomIn','','','Zoom in')+'</div>'+
    '<div id="tracks"><div class="strip" style="width:'+(width+49)+'px"><div class="ruler">'+ruler+'</div>'+
    lanes.map(lane=>'<div class="lane" data-lane="'+lane+'"><strong>'+lane+'</strong>'+n.clips.map((c,i)=>{
      if(c.lane!==lane) return ''
      const src=s.p.nodes.get(c.ref)
      return '<div class="clip '+(lane[0]==='A'?'audio':src.type)+(s.clip===i?' selected':'')+(c.conflict?' conflict':'')+'" data-clip="'+i+'" title="'+E(src.label)+'" style="left:'+(49+c.at*px)+'px;width:'+Math.max(3,c.length*px)+'px"><i data-end="left"></i><canvas data-mini="'+src.id+'" width="210" height="70"></canvas><b>'+E(src.label)+'</b><i data-end="right"></i></div>'
    }).join('')+'</div>').join('')+'<i class="cursor"></i></div></div>'
}
