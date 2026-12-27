import {$,esc,icon,btn,key,pad,clamp,dialog,notify,error,modal,download,input,select,fmt} from './ui.js'
import {active,allClips,audio,movie,edit} from './project.js'
import {surface,composite,render} from './view.js'
import {engine,waveform,schedule} from './audio.js'

const tracks=['V1','V2','V3','V4','V5','V6','V7','V8','V9','A1','A2','A3','A4','A5','A6','A7','A8','A9']
export function composition({files,decode,preview,change,openSet,plan,refresh,openBranch}){
  const view=surface(files)
  let p,b,idx=0,at=0,run=0,playing=false,stopAudio,painting=false,dirty=false,zoom=1
  const clips=()=>allClips(b),clip=()=>clips()[idx],set=c=>p.sets.get(c.shot),media=c=>p.media.get(c.id)
  const button=(op,shape,label='',cls='',title=label,disabled=false)=>btn('studio '+op,shape,label,cls,title,disabled)
  const time=frame=>pad(Math.floor(frame/p.fps/60))+':'+pad(Math.floor(frame/p.fps)%60)+':'+pad(frame%p.fps)
  function stop(){
    run++
    playing=false
    stopAudio?.();stopAudio=null
    const el=$('[data-do="studio play"]')
    if(el) el.innerHTML=icon('Play')
  }
  async function paint(){
    if(!$('#picture')) return
    if(painting){dirty=true;return}
    painting=true
    const destination=$('#picture'),ctx=destination.getContext('2d')
    const frame=document.createElement('canvas')
    frame.width=1280;frame.height=720
    try{
      do{
        dirty=false
        await composite(frame.getContext('2d'),view,b,p,at)
        ctx.drawImage(frame,0,0)
      }while(dirty&&destination===$('#picture'))
    }catch(e){stop();error(e)}finally{
      painting=false
      if(dirty&&destination!==$('#picture')) paint()
    }
  }
  function seek(n){
    at=clamp(Math.floor(n),0,Math.max(0,b.length-1))
    $('#cursor').style.left=100*at/Math.max(1,b.length)+'%'
    $('#counter').textContent=time(at)+' / '+time(b.length)
    paint()
  }
  async function play(){
    if(playing){stop();return}
    if(!b.length) return
    if(at>=b.length-1) seek(0)
    const token=++run
    playing=true
    $('[data-do="studio play"]').innerHTML=icon('Pause')
    const ctx=engine()
    await ctx.resume()
    const cancel=await schedule(ctx,b,p,at)
    if(token!==run){cancel();return}
    stopAudio=cancel
    const start=ctx.currentTime,origin=at
    const tick=()=>{
      if(token!==run) return
      const frame=origin+Math.floor((ctx.currentTime-start)*p.fps)
      if(frame!==at) seek(frame)
      if(frame>=b.length) stop()
      else requestAnimationFrame(tick)
    }
    tick()
  }
  function inspector(){
    const c=clip(),el=$('#detail')
    if(!c){
      el.innerHTML='<div class="inspector">Composition</div><section><h2>'+esc(b.label)+'</h2><p>Add a set from your library to start.</p>'+button('add','Plus','Add clip','primary')+'</section>'
      return
    }
    const s=set(c),m=media(c),isAudio=audio(m.file)
    const choices=[['*','Follow · '+s.takes.get(s.pick).label],...[...s.takes.values()].filter(t=>t.mark!=='prune').map(t=>[t.id,'Pin · '+t.label])]
    const label=isAudio?'Gain':'Opacity'
    const num=(label,id,n,min=0,max=4294967295)=>input(label,id,n,'number','min="'+min+'" max="'+max+'"')
    const sliders=(label,id,n,min=0,max=100)=>'<label>'+label+'<output>'+n+'%</output><input type="range" id="'+id+'" min="'+min+'" max="'+max+'" value="'+n+'"></label>'
    el.innerHTML='<div class="inspector">'+esc(c.track||'V1')+' · '+esc(s.label)+button('browse','ArrowUpRight','','','Go to set')+'</div>'+
      '<section class="properties">'+select('Source','pin',choices,c.pin)+
      (m.stale?'<p class="warn">Source is stale</p>':'')+
      (c.conflict?'<p class="warn">Trim exceeds source</p>':'')+
      (c.track?'<div class="pair">'+select('Track','track',tracks.filter(t=>isAudio?t[0]==='A':t[0]==='V'&&t!=='V1').map(t=>[t,t]),c.track)+num('Start frame','at',c.at)+'</div>':'')+
      select('Duration','mode',[['follow','Follow source'],['hold','Hold slot'],['trim','Fixed trim']],c.rule.split(' ')[0])+
      '<div class="pair">'+num('In frame','first',c.first)+num('Out · exclusive','stop',c.first+c.length,1)+'</div>'+
      '<small>'+m.frames+' source frames · '+p.fps+' fps</small>'+
      (c.track?'<div class="sliders">'+sliders(label,'level',c.level)+(isAudio?'':sliders('Scale','scale',c.scale,1,200)+sliders('Horizontal','x',c.x)+sliders('Vertical','y',c.y))+'</div>':'')+
      '<div class="row">'+button('apply','Check','Apply','primary')+button('revert','RotateCcw','','outline','Reset fields')+button('remove','Trash2','','outline','Remove clip')+'</div></section>'+
      '<section class="actions">'+button('browse','Images','Browse variants')+button('duplicate','Copy','Duplicate clip')+
      (!c.track?'<div class="row">'+button('earlier','ArrowLeft','Earlier','','Move earlier',idx===0)+button('later','ArrowRight','Later','','Move later',idx===b.cuts.length-1)+'</div>':'')+'</section>'
    for(const node of el.querySelectorAll('input[type=number]')) node.oninput=()=>{
      if(['first','stop'].includes(node.id)&&$('#mode').value==='follow') $('#mode').value='trim'
    }
    for(const node of el.querySelectorAll('input[type=range]')) node.oninput=()=>{
      node.previousElementSibling.textContent=node.value+'%'
      const tmp={...c}
      for(const v of el.querySelectorAll('input[type=range]')) tmp[v.id]=+v.value
      b={...b,layers:b.layers.map(x=>x.key===c.key?tmp:x)}
      paint()
    }
  }
  function layer(c){
    return ['layer',b.id,c.key,c.track,String(c.at),c.shot,c.pin,String(c.level),String(c.x),String(c.y),String(c.scale),c.rule]
  }
  function apply(){
    const c=clip(),mode=$('#mode').value
    const rule=mode==='follow'?mode:(mode==='hold'?'hold ':'')+'trim '+$('#first').value+'..'+$('#stop').value
    const pin=$('#pin').value
    const ops=c.track?[layer({...c,track:$('#track').value,at:$('#at').value,pin,rule})]:
      [['pin',b.id,String(idx+1),pin],['time',b.id,String(idx+1),rule]]
    plan('Review clip edit',ops)
  }
  function sequence(){
    const total=Math.max(1,b.length)
    const lanes=[...new Set(['V1','A1',...b.layers.map(c=>c.track)])].sort((a,b)=>a[0]!==b[0]?b.localeCompare(a):a[0]==='V'?b.localeCompare(a):a.localeCompare(b))
    const major=Math.max(1,Math.ceil(total/p.fps/(8*zoom)))
    let ticks=''
    for(let n=0;n<total/p.fps;n+=major) ticks+='<small style="left:'+100*n*p.fps/total+'%">'+fmt(n)+'</small>'
    const list=clips()
    const rows=lanes.map(track=>{
      const sound=track[0]==='A'
      const cells=list.map((c,i)=>{
        if((c.track||'V1')!==track) return ''
        const art=sound?'<canvas width="620" height="80" data-sound="'+media(c).file+'"></canvas>':preview(c.id)
        return '<button class="segment '+(idx===i?'selected':'')+'" data-clip="'+i+'" style="width:'+100*c.length/total+'%;left:'+100*c.at/total+'%" title="'+esc(set(c).label)+' · '+esc(c.rule)+'">'+art+'<span>'+esc(set(c).label)+'</span>'+
          (media(c).stale||c.conflict?'<b>!</b>':'')+'</button>'
      }).join('')
      return '<div class="lane '+(sound?'soundLane':'')+'">'+cells+'</div>'
    })
    return '<div class="rulerLabels"><div></div>'+lanes.map(t=>'<div>'+icon(t[0]==='V'?'Film':'AudioLines',14)+t+'</div>').join('')+'</div>'+
      '<div id="trackScroll"><div id="strips" style="width:'+100*zoom+'%"><div class="ticks">'+ticks+'</div>'+rows.join('')+'<i id="cursor"></i></div></div>'
  }
  function show(project,id){
    p=project;b=p.branches.get(id);idx=clamp(idx,0,Math.max(0,clips().length-1))
    if(at<0) at=clip()?.at||0
    const scroll=$('#trackScroll')?.scrollLeft||0
    $('#main').innerHTML='<div class="editor"><div class="editorTop">'+icon('GitBranch')+'<strong>'+esc(b.label)+'</strong><div class="push"></div>'+
      button('fork','GitFork','Fork','outline')+button('export','Download','Export','outline','Render WebM',!b.length||clips().some(c=>c.conflict))+
      button('archive','Archive','','','Archive composition')+'</div>'+
      '<div class="stage"><canvas id="picture" width="1280" height="720"></canvas>'+(!b.length?button('add','Plus','Add first clip','primary'):'')+'</div>'+
      '<div class="controls"><small id="counter"></small><div>'+button('prev','SkipBack','','','Previous clip')+
      button('play','Play','','play','Play or pause',!b.length)+button('next','SkipForward','','','Next clip')+'</div><small>'+p.fps+' fps</small></div>'+
      '<div class="bar">'+button('add','Plus','Add clip')+button('split','Scissors','Split','','Split at playhead',!clip())+
      '<div class="push"></div>'+button('shrink','ZoomOut','','','Zoom out',zoom===1)+button('grow','ZoomIn','','','Zoom in',zoom>=8)+'</div>'+
      '<div class="tracks">'+sequence()+'</div></div>'
    $('#trackScroll').scrollLeft=scroll
    $('#strips').onpointerdown=drag
    for(const el of document.querySelectorAll('canvas[data-sound]')) waveform(el,el.dataset.sound)
    seek(at);inspector()
  }
  function drag(e){
    e.preventDefault();stop()
    const target=e.target.closest('[data-clip]'),strips=$('#strips')
    const rect=strips.getBoundingClientRect()
    const pos=x=>Math.floor((x-rect.left)*b.length/rect.width)
    if(target){
      idx=+target.dataset.clip
      for(const node of strips.querySelectorAll('.segment')) node.classList.toggle('selected',node===target)
      inspector()
    }
    const c=target&&clip()
    const origin=e.clientX
    let next
    seek(pos(origin))
    strips.setPointerCapture(e.pointerId)
    strips.onpointermove=event=>{
      if(!target||!c.track){seek(pos(event.clientX));return}
      next=Math.max(0,c.at+pos(event.clientX)-pos(origin))
      target.style.left=next/Math.max(1,b.length)*100+'%'
      $('#at').value=next
    }
    strips.onpointerup=()=>{
      strips.onpointermove=null
      if(next!==undefined&&next!==c.at) change(layer({...c,at:next})).catch(error)
    }
    strips.onpointercancel=()=>show(p,b.id)
  }
  function add(){
    const sets=[...p.sets.values()]
    if(!sets.length) return notify('Import media into the library first')
    modal('Add clip',select('Asset set','asset',sets.map(s=>[s.id,s.label]),sets[0].id)+
      '<div id="channels"></div>'+input('Start frame for overlays and audio','start',at,'number','min="0"'),'Add clip',async()=>{
      const track=$('#channel').value,s=$('#asset').value
      const op=track==='V1'?['append',b.id,s]:['layer',b.id,key('l'),track,$('#start').value,s,'*','100','50','50','60','follow']
      idx=track==='V1'?b.cuts.length:clips().length
      at=-1
      await change(op)
    })
    function options(){
      const isSound=audio(p.media.get(p.sets.get($('#asset').value).pick).file)
      $('#channels').innerHTML=select('Track','channel',tracks.filter(t=>t.startsWith(isSound?'A':'V')).map(t=>[t,t==='V1'?'V1 · Append to sequence':t]))
    }
    $('#asset').onchange=options;options()
  }
  async function act(op){
    if(op==='play') return play()
    stop()
    const c=clip(),n=String(idx+1)
    switch(op){
      case 'browse':return openSet(c.shot,c.id)
      case 'apply':return apply()
      case 'revert':return show(p,b.id)
      case 'add':return add()
      case 'shrink':case 'grow':zoom=clamp(zoom+(op==='grow'?1:-1),1,8);return show(p,b.id)
      case 'earlier':case 'later':idx+=op==='earlier'?-1:1;at=-1;return change(['move',b.id,n,String(idx+1)])
      case 'prev':case 'next':idx=clamp(idx+(op==='prev'?-1:1),0,clips().length-1);at=-1;return show(p,b.id)
      case 'fork':
        return modal('Fork composition',input('Name','name',b.label+' copy'),'Create fork',async()=>{
          const id=key('b')
          await change(['fork',b.id,id,$('#name').value.trim()])
          openBranch(id)
        })
      case 'archive':return modal('Archive '+b.label+'?','The composition and its clips can be restored from the sidebar.','Archive',()=>change(['archive',b.id]))
      case 'remove':return change(c.track?['unlayer',b.id,c.key]:['remove',b.id,n])
      case 'duplicate':case 'split':{
        const split=op==='split',f=c.first+at-c.at
        if(split&&(at<=c.at||at>=c.at+c.length||c.conflict||c.freeze)) throw Error('Place the playhead inside a clip with valid source frames.')
        const end=c.first+c.length
        const left='trim '+c.first+'..'+f
        const right=split?'trim '+f+'..'+end:c.rule
        if(c.track){
          const ops=split?[layer({...c,rule:left})]:[]
          ops.push(layer({...c,key:key('l'),at:split?at:c.at+c.length,rule:right}))
          idx=clips().length
          return change(...ops)
        }
        const last=String(b.cuts.length+1)
        const ops=[['append',b.id,c.shot],['pin',b.id,last,c.pin],['time',b.id,last,right]]
        if(split) ops.push(['time',b.id,n,left])
        ops.push(['move',b.id,last,String(idx+2)])
        idx++
        return change(...ops)
      }
      case 'export':{
        const controller=new AbortController()
        modal('Export '+b.label,'<p>1280 × 720 · WebM · '+p.fps+' fps</p>'+
          (clips().some(c=>media(c).stale)?'<p class="warn">Stale clips use the last result.</p>':'')+
          '<progress id="rendering" max="'+b.length+'" value="0"></progress>')
        dialog.addEventListener('close',()=>controller.abort(),{once:true})
        const progress=$('#rendering')
        const blob=await render(p.branches.get(b.id),p,files,x=>progress.value=x,controller.signal)
        controller.signal.throwIfAborted()
        download(b.label+'.webm',blob)
        dialog.close()
      }
    }
  }
  return {act,show,stop,reset(){stop();view.clear();idx=at=0},select(i){idx=i;at=-1},running:()=>playing}
}
