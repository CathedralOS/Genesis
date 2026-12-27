import {$,esc,icon,btn,key,usd,pad,clamp,dialog,notify,error,modal,download,input,select,fmt} from './ui.js'
import {active,allClips,parse,write,edit,impact,work,brief,mediaPath,kind,audio,movie} from './project.js'
import {decode,files,url,clearFiles,sample,persist,readDisk,openFolder,saveFolder} from './storage.js'
import {probe,posters} from './posters.js'
import {engine,waveform,clearSound} from './audio.js'
import {composition} from './composition.js'

const history=[],future=[],previews=posters(url)
const array=map=>[...map.values()]
const allSets=()=>array(p.sets)
const kindIcon=file=>audio(file)?'AudioLines':movie(file)?'Film':'Image'
const media=id=>p.media.get(id)
let p,route='all',group='',selected='',folder='-',branch='',layout='grid',filter='all',q='',busy=false,closed=new Set(),audioPlayer,importMode,compareA,compareB
const current=()=>p.sets.get(group)
const selectedTake=()=>current()?.takes.get(selected)
const fileOf=id=>media(id).file
const nameOf=id=>allSets().find(s=>s.takes.has(id))?.takes.get(id).label||id
const studio=composition({url,files,decode,preview:thumb,change,openSet,plan:review,openBranch})
function stop(){
  audioPlayer?.pause()
  audioPlayer=null
  studio.stop()
  document.querySelectorAll('video,audio').forEach(el=>el.pause())
}
function reset(next){
  stop()
  p=next;history.length=future.length=0
  studio.reset();clearSound();previews.clear()
  closed=new Set(array(p.folders).map(f=>f.id))
  route='all';group=selected=branch=q='';folder='-';filter='all';layout='grid'
  const first=allSets()[0]
  if(first) openSet(first.id)
  else refresh()
}
async function sync(){
  const skip=()=>busy||dialog.open||studio.running()||audioPlayer&&!audioPlayer.paused||document.activeElement?.matches('input,textarea')
  if(skip()) return
  const next=await readDisk(skip)
  if(!next) return
  if(!p) return reset(next)
  const following=current()?.pick===selected
  p=next
  if(following) selected=current()?.pick
  history.length=future.length=0
  refresh()
  notify('Updated from disk')
}
async function commit(next,mode='edit',imports=[]){
  if(busy) throw Error('Saving another change')
  busy=true
  stop()
  try{
    await persist(next,imports)
    if(mode==='undo'){history.pop();future.push(p)}
    else{
      if(mode==='redo') future.pop()
      else future.length=0
      history.push(p)
      if(history.length>60) history.shift()
    }
    p=next
    if(dialog.open) dialog.close()
    refresh()
  }finally{busy=false}
}
async function change(...ops){await commit(edit(p,ops,decode))}
function parents(id){
  const chain=[]
  for(let f=p.folders.get(id);f;f=p.folders.get(f.parent)) chain.unshift(f)
  return chain
}
function openSet(id,take){
  const s=p.sets.get(id)
  if(!s) throw Error('Select a set')
  route='set';group=id;selected=take||s.pick;folder=s.parent
  filter='all';q=''
  parents(folder).forEach(f=>closed.delete(f.id))
  document.body.dataset.panel='main'
  refresh(true)
}
function openBranch(id){
  branch=id;route='composition';document.body.dataset.panel='main'
  studio.select(0);refresh(true)
}
function thumb(id,cls=''){
  const file=fileOf(id)
  if(audio(file)) return '<div class="sound '+cls+'">'+icon('AudioLines',22)+'</div>'
  if(movie(file)) return '<movie-poster data-file="'+file+'"></movie-poster>'
  return '<img class="'+cls+'" alt="" loading="lazy" src="'+esc(url(file))+'">'
}
function refresh(top=false){
  stop()
  if(!current()&&route==='set'||!p.folders.has(folder)&&route==='folder'||route==='composition'&&(!p.branches.has(branch)||p.branches.get(branch).archived)) route='all'
  if(!selectedTake()) selected=current()?.pick
  if(route==='set') folder=current().parent
  const pos=top?0:$('#main').scrollTop
  document.title=p.title+' · Genesis'
  document.body.dataset.route=route
  $('#project').innerHTML='<span>'+esc(p.title)+'</span>'+icon('ChevronDown',14)
  $('#find').innerHTML=icon('Search')+'<span>Search project</span><kbd>Ctrl K</kbd>'
  $('#actions').innerHTML=(LIVE?'<small class="live">Live</small>':'')+
    btn('undo','Undo2','','','Undo',!history.length)+btn('redo','Redo2','','','Redo',!future.length)+
    '<i></i>'+btn('show','PanelRight','','restorePanel','Show inspector')+btn('save','Save','','','Save project with media')+btn('import','Plus','Import','primary')
  $('#mobile').innerHTML=btn('panel side','PanelLeft','Library')+btn('panel main','LayoutGrid',route==='composition'?'Editor':'Browse')+btn('panel detail','PanelRight','Details')
  sidebar()
  if(route==='composition') studio.show(p,branch)
  else library()
  $('#main').scrollTop=pos
}
function sidebar(){
  const y=$('#tree')?.scrollTop||0
  const tree=(id,depth=0)=>{
    const folders=array(p.folders).filter(f=>f.parent===id)
    return folders.map(f=>{
      const open=!closed.has(f.id)
      return '<div class="treeRow '+(route==='folder'&&idSelected(f)?'current':'')+'" style="--n:'+depth+'">'+
        btn('fold '+f.id,open?'ChevronDown':'ChevronRight','','fold',open?'Collapse':'Expand')+
        btn('folder '+f.id,open?'FolderOpen':'Folder',f.label)+'</div>'+(open?tree(f.id,depth+1):'')
    }).join('')+allSets().filter(s=>s.parent===id).map(s=>{
      const count=array(s.takes).filter(t=>t.mark!=='prune').length
      return '<button class="treeRow leaf '+(route==='set'&&group===s.id?'current':'')+'" style="--n:'+depth+'" data-do="set '+s.id+'">'+icon(kindIcon(fileOf(s.pick)))+'<span>'+esc(s.label)+'</span><small>'+count+'</small></button>'
    }).join('')
  }
  function idSelected(f){return folder===f.id}
  const w=work(p)
  const branches=active(p)
  const rows=(id,d=0)=>branches.filter(b=>(id==='-'?(b.parent==='-'||p.branches.get(b.parent)?.archived):b.parent===id)).map(b=>{
    const kids=branches.filter(a=>a.parent===b.id)
    const show=closed.has(':'+b.id)
    return '<div class="treeRow '+(route==='composition'&&branch===b.id?'current':'')+'" style="--n:'+d+'">'+
      (kids.length?btn('fold :'+b.id,show?'ChevronDown':'ChevronRight','','fold','Show forks'):'<i class="fold"></i>')+
      btn('branch '+b.id,d?'GitBranch':'Clapperboard',b.label)+(kids.length?'<small>'+kids.length+'</small>':'')+'</div>'+(show?rows(b.id,d+1):'')
  }).join('')
  $('#side').innerHTML='<div id="tree"><div class="shortcuts">'+[['all','Library','All assets'],['picks','CircleCheck','Picks'],['dependencies','Workflow','Dependencies'],['trash','Trash2','Trash']].map(([r,k,text])=>btn('go '+r,k,text,r===route?'current':'')+(r==='dependencies'&&w.jobs.length?'<span class="alert">'+w.jobs.length+'</span>':'')).join('')+'</div>'+
    '<div class="section">Collections'+btn('newFolder','Plus','','','Create collection')+'</div>'+tree('-')+
    '<div class="section">Compositions'+btn('newComp','Plus','','','New composition')+'</div>'+rows('-')+
    (array(p.branches).some(b=>b.archived)?btn('archived','Archive','Archived'):'')+'</div><div class="asideBottom">'+btn('keys','Keyboard','Shortcuts')+btn('source','FileText','','','View source')+'</div>'
  $('#tree').scrollTop=y
}
function entries(){
  let sets=allSets()
  if(route==='folder') sets=sets.filter(s=>parents(s.parent).some(f=>f.id===folder))
  if(route==='set') sets=[current()]
  return sets.flatMap(s=>array(s.takes).filter(t=>{
    if((t.mark==='prune')!==(route==='trash')||route==='picks'&&s.pick!==t.id) return false
    if(route==='set') return true
    return (filter==='all'||kind(fileOf(t.id))===filter)&&
      [t.label,t.id,s.label,fileOf(t.id),media(t.id).note,...parents(s.parent).map(f=>f.label)].join(' ').toLowerCase().includes(q.toLowerCase())
  }).map(t=>({s,t})))
}
function title(){
  return ({all:'All assets',trash:'Trash',picks:'Picks',dependencies:'Dependencies',folder:p.folders.get(folder)?.label,set:current()?.label})[route]
}
function library(){
  const isSet=route==='set',graph=route==='dependencies'
  const path=isSet||route==='folder'?parents(folder).slice(0,route==='folder'?-1:undefined):[]
  const items=entries()
  const sound=items.length&&items.every(({t})=>audio(fileOf(t.id)))
  const trail=path.map(f=>btn('folder '+f.id,null,f.label)).join(icon('ChevronRight',13))
  $('#main').innerHTML='<section class="heading"><div class="crumb">'+(trail||btn('go all','Library',p.title))+'</div>'+
    '<div class="headingRow"><h1>'+esc(title())+'</h1><small>'+(graph?p.recipes.size+' recipes':items.length+' '+(isSet?'variant':'asset')+(items.length===1?'':'s'))+'</small><div class="push"></div>'+
    (graph?btn('plan','Download','Work list','outline'):((isSet?btn('compare','Columns2','Compare','outline','Compare variants',items.length<2):'')+
    (sound?'':'<div class="toggle">'+btn('layout grid','LayoutGrid','',layout==='grid'?'on':'','Grid')+btn('layout list','List','',layout==='list'?'on':'','List')+'</div>')+
    (isSet||route==='folder'?btn('manage','Ellipsis','','','Manage '+title()):'')))+'</div>'+
    (!isSet&&!graph?'<div class="filters">'+['all','Image','Audio','Video'].map(type=>btn('filter '+type,null,type==='all'?'All':type,type===filter?'on':'')).join('')+
      (q?btn('clear','X',q,'outline'):'')+'</div>':'')+'</section><div id="items"></div>'
  if(graph){dependencies();return}
  if(!items.some(({s,t})=>s.id===group&&t.id===selected)){group=items[0]?.s.id;selected=items[0]?.t.id}
  const container=$('#items')
  container.className=sound?'voices':layout
  container.innerHTML=items.map(({s,t},i)=>{
    const id=t.id,m=media(id),isAudio=audio(m.file)
    const pick=s.pick===id?'<span class="pick">'+icon('Check',12)+'Pick</span>':''
    const tag=m.stale?'<span class="stale">Stale</span>':''
    const badge=movie(m.file)?'<span class="duration">'+icon('Play',12)+fmt(m.frames/p.fps)+'</span>':''
    const name='<div class="caption"><small>'+pad(i+1)+'</small><span>'+esc(t.label)+'</span></div>'
    const active=selected===id&&group===s.id
    const body=sound?'<div class="voicehead">'+name+pick+tag+'<time>'+fmt(m.frames/p.fps)+'</time></div><div class="audition">'+
      btn('listen '+s.id+' '+id,'Play','','play','Play '+t.label)+'<canvas data-sound="'+id+'" width="1100" height="90"></canvas></div>':
      '<div class="art">'+(isAudio?'<canvas data-sound="'+id+'" width="520" height="110"></canvas>':thumb(id))+pick+badge+tag+
      btn('open '+s.id+' '+id,'Expand','','expand','Open '+t.label)+'</div>'+name+
      (layout==='list'?'<small>'+kind(m.file)+'</small><small>'+esc(s.label)+'</small>':'')
    return '<div class="card '+(active?'selected':'')+'" role="button" tabindex="0" aria-pressed="'+active+'" data-do="choose '+s.id+' '+id+'">'+body+'</div>'
  }).join('')||'<div class="empty">'+icon('Inbox',35)+'<h2>'+(route==='trash'?'Trash is empty':q||filter!=='all'?'No matching assets':'No assets here yet')+'</h2>'+(route!=='trash'?btn('import','Plus','Import media','primary'):'')+'</div>'
  inspect()
  for(const el of container.querySelectorAll('canvas')) waveform(el,fileOf(el.dataset.sound))
}
function choose(s,id){
  group=s;selected=id
  for(const card of document.querySelectorAll('.card')){
    const on=card.dataset.do==='choose '+s+' '+id
    card.classList.toggle('selected',on)
    card.setAttribute('aria-pressed',on)
  }
  inspect()
}
function related(id,action='locate'){
  return '<button class="related" data-do="'+action+' '+id+'">'+thumb(id)+'<span>'+esc(nameOf(id))+'</span>'+icon('ArrowUpRight',14)+'</button>'
}
function inspect(){
  const detail=$('#detail'),t=selectedTake()
  const heading='<div class="inspector">Inspector'+btn('hide','PanelRight','','','Hide inspector')+'</div>'
  if(!t){detail.innerHTML=heading+'<p>Select an asset to inspect it.</p>';return}
  const m=media(selected),s=current(),picked=s.pick===t.id,trashed=t.mark==='prune',r=p.recipes.get(t.id)
  const refs=array(p.recipes).filter(x=>x.inputs.includes(t.id))
  const used=active(p).filter(b=>allClips(b).some(c=>c.id===t.id))
  const playable=movie(m.file)||audio(m.file)
  const inUse=picked||array(p.branches).some(b=>allClips(b).some(c=>c.shot===group&&c.pin===selected))
  detail.innerHTML=heading+'<section class="identity"><button data-do="open" class="mini">'+thumb(t.id)+'</button><div><h2>'+esc(t.label)+'</h2><small>'+esc(s.label)+' &nbsp;/&nbsp; '+kind(m.file)+'</small></div></section>'+
    '<div class="row decision">'+(trashed?btn('trash','RotateCcw','Restore','primary'):
      (picked?'<div class="picked">'+icon('CircleCheck')+'Current pick</div>':btn('pick','Check','Set as pick','primary'))+
      btn('trash','Trash2','','outline',inUse?'Choose another pick or unpin before trashing':'Move to trash',inUse))+'</div>'+
    '<section><div class="sub">Details'+btn('edit','PenLine','','','Edit name and notes')+'</div>'+
    '<dl><dt>File type</dt><dd>'+m.file.split('.').at(-1).toUpperCase()+'</dd>'+
    (playable?'<dt>Duration</dt><dd>'+Number((m.frames/p.fps).toFixed(2))+' s</dd>':'')+
    (!audio(m.file)?'<dt>Dimensions</dt><dd id="dimensions">…</dd>':'')+
    '<dt>Media ID</dt><dd title="'+t.id+'">'+t.id+'</dd></dl>'+
    (m.note?'<p class="note">'+esc(m.note)+'</p>':btn('edit','Plus','Add notes','muted'))+'</section>'+
    (r?'<section><div class="sub">Source inputs</div>'+r.inputs.map(id=>related(id)).join('')+'<p>'+esc(r.note)+'</p><small class="'+(m.stale?'warn':'')+'">'+(m.stale?(r.blocked?'Blocked':'Stale'):'Current')+' · '+usd(r.cents)+'</small></section>':'')+
    '<section><div class="sub">Used by <small>'+(refs.length+used.length)+'</small></div>'+refs.map(id=>related(id.id)).join('')+
    used.slice(0,2).map(b=>btn('branch '+b.id,'Clapperboard',b.label,'relation')).join('')+
    (used.length>2?btn('uses',null,'+'+(used.length-2)+' compositions','muted'):'')+
    (refs.length+used.length?'':'<p>No links yet</p>')+'</section>'+
    '<section class="actions">'+btn('open','Expand',audio(m.file)?'Audition':'Open preview')+
    (!trashed?btn('addTo','Plus','Add to composition')+btn('brief','GitBranch','Create from this'):'')+btn('more','Ellipsis','More actions')+'</section>'
  if(!audio(m.file)){
    const out=$('#dimensions'),el=movie(m.file)?document.createElement('video'):new Image()
    el.preload='metadata'
    el[movie(m.file)?'onloadedmetadata':'onload']=()=>{
      out.textContent=(el.videoWidth||el.naturalWidth)+' × '+(el.videoHeight||el.naturalHeight)
      el.removeAttribute('src')
    }
    el.src=url(m.file)
  }
}
function dependencies(){
  const w=work(p)
  $('#items').className='graph'
  $('#items').innerHTML='<div class="summary"><b>'+w.jobs.length+' '+(w.jobs.length===1?'result':'results')+' to refresh</b><span>'+usd(w.cents)+' estimated</span></div>'+
    array(p.recipes).map(r=>'<section><div>'+r.inputs.map(id=>related(id)).join('')+'</div>'+icon('ArrowRight')+
    '<div>'+related(r.id)+'<p>'+esc(r.note)+'</p><small class="'+(media(r.id).stale?'warn':'')+'">'+(media(r.id).stale?(r.blocked?'Waiting for inputs':'Ready to refresh'):'Current')+' · '+usd(r.cents)+'</small></div></section>').join('')+
    (p.recipes.size?'':'<p>Record inputs for a variant under More actions to track its dependencies.</p>')
  inspect()
}
function forecast(next){
  const {changes,jobs,cents}=impact(p,next)
  return '<div class="summary"><b>'+changes.length+' composition changes</b><span>'+usd(cents)+' estimated</span></div>'+
    (changes.length?'<div class="changes">'+changes.map(c=>'<div>'+esc(c.label)+'<small class="'+(c.conflict?'warn':'')+'">'+(c.conflict?'Trim conflict':c.freeze?'Hold last frame':c.delta?(c.delta>0?'+':'')+Number((c.delta/p.fps).toFixed(2))+' s':'Fixed duration')+'</small></div>').join('')+'</div>':'')+
    (jobs.length?'<h3>'+jobs.length+' results to refresh</h3>'+jobs.map(r=>'<div class="job">'+esc(nameOf(r.id))+' · '+(r.blocked?'Waiting':'Ready')+'<small>'+usd(r.cents)+'</small></div>').join('')+'<p>Last results stay available. Estimates include all active work. No generation runs here.</p>':'')
}
function review(title,ops){
  const next=edit(p,ops,decode)
  modal(title,forecast(next),'Apply change',()=>commit(next))
}
function pick(){
  if(!selectedTake()||current().pick===selected||selectedTake().mark==='prune') return
  const next=edit(p,[['pick',group,selected]],decode)
  const info=impact(p,next)
  if(info.changes.length||info.jobs.length||array(p.recipes).some(r=>r.refs.includes('@'+group))){
    modal('Set '+selectedTake().label+' as pick',forecast(next),'Set as pick',()=>commit(next))
  }else return commit(next)
}
async function discard(){
  if(!selectedTake()) return
  if(current().pick===selected) return notify('Set a different pick before moving this variant to trash.')
  const restoring=selectedTake().mark==='prune',items=entries(),i=items.findIndex(({s,t})=>s.id===group&&t.id===selected)
  const next=items[i+1]||items[i-1]
  await change(['mark',group,selected,restoring?'open':'prune'])
  if(next) choose(next.s.id,next.t.id)
  notify(restoring?'Restored':'Moved to trash · Ctrl Z to undo')
}
function audition(s,id,fraction){
  const same=audioPlayer?.dataset.key===id&&!audioPlayer.paused
  if(audioPlayer) audioPlayer.pause()
  if(same&&fraction===undefined) return
  choose(s,id)
  const player=new Audio(url(fileOf(id)))
  player.dataset.key=id;audioPlayer=player
  const button=document.querySelector('[data-do="listen '+s+' '+id+'"]')
  const canvas=button?.nextElementSibling
  if(button) button.innerHTML=icon('Pause')
  if(fraction!==undefined) player.onloadedmetadata=()=>player.currentTime=fraction*player.duration
  player.ontimeupdate=()=>{if(canvas) canvas.style.setProperty('--play',player.currentTime/player.duration*100+'%')}
  player.onpause=player.onended=()=>{if(button) button.innerHTML=icon('Play')}
  player.play().catch(error)
}
function frame(id){
  const file=fileOf(id),src=esc(url(file))
  return audio(file)?'<div class="listen"><canvas data-sound="'+id+'" width="720" height="180"></canvas><audio controls src="'+src+'"></audio></div>':
    movie(file)?'<video src="'+src+'" controls playsinline></video>':'<img alt="'+esc(nameOf(id))+'" src="'+src+'">'
}
function compare(left,right){
  stop()
  const options=array(current().takes).filter(t=>t.mark!=='prune').map(t=>[t.id,t.label])
  compareA=left||current().pick
  compareB=right||(selected!==compareA&&selectedTake().mark!=='prune'?selected:options.find(([id])=>id!==compareA)?.[0])
  if(!compareB) throw Error('Add a second variant to compare')
  const pane=(id,k)=>'<section>'+frame(id)+select('Variant '+k,'side'+k,options,id)+
    (id===current().pick?'<div class="picked">'+icon('Check')+'Current pick</div>':btn('pickSide '+id,'Check','Set as pick','primary'))+'</section>'
  modal('Compare · '+current().label,'<div class="duo">'+pane(compareA,'A')+pane(compareB,'B')+'</div>',null,null,'wide')
  $('#sideA').onchange=e=>compare(e.target.value,e.target.value===compareB?compareA:compareB)
  $('#sideB').onchange=e=>compare(e.target.value===compareA?compareB:compareA,e.target.value)
  for(const el of dialog.querySelectorAll('canvas')) waveform(el,fileOf(el.dataset.sound))
  const players=[...dialog.querySelectorAll('audio,video')]
  for(const el of players) el.onplay=()=>players.forEach(other=>{if(other!==el) other.pause()})
}
function open(){
  stop()
  modal(selectedTake().label,frame(selected)+'<div class="lightControls">'+btn('step -1','ChevronLeft','Previous')+
    (current().pick===selected?'<div class="picked">'+icon('Check')+'Current pick</div>':btn('pick','Check','Set as pick','primary','Pick',selectedTake().mark==='prune'))+
    btn('step 1','ChevronRight','Next')+'</div>',null,null,'wide light')
  if($('dialog canvas')) waveform($('dialog canvas'),fileOf(selected))
}
function step(delta){
  const items=entries()
  if(!items.length) return
  const pos=items.findIndex(({t,s})=>selected===t.id&&group===s.id)
  const {s,t}=items[(pos+delta+items.length)%items.length]
  stop()
  choose(s.id,t.id)
  $('.card.selected')?.scrollIntoView({block:'nearest'})
  if(dialog.open) open()
}
const folders=()=>[['-','Project root'],...array(p.folders).map(f=>[f.id,parents(f.id).map(a=>a.label).join(' / ')])]
function requestFiles(mode){
  importMode=mode
  $('#input').multiple=mode!=='replace'
  $('#input').click()
}
async function importing(selection){
  const mode=importMode,replace=mode==='replace',derive=mode==='derive'
  const items=selection.map(file=>{
    const id=key('m'),path=id+'.'+file.name.split('.').at(-1).toLowerCase()
    if(!mediaPath.test(path)||!file.size||file.size>268435456) throw Error('Choose supported files up to 256 MiB')
    return {id,path,file,label:file.name.replace(/\.[^.]+$/,'').trim()||id}
  })
  const sound=audio(items[0].path)
  if(items.some(t=>audio(t.path)!==sound)) throw Error('Import audio and visual variants separately')
  const sets=allSets().filter(s=>audio(fileOf(s.pick))===sound)
  const add=key('s')
  const target=derive||route!=='set'||!sets.includes(current())?add:group
  const refs=derive?input('Reference IDs · @set follows its pick','refs',selected)+input('Instructions','instructions','', 'text','placeholder="Describe the external operation"')+input('Estimated cents per result','price',0,'number','min="0"'):''
  modal(replace?'Replace source':derive?'Attach derived results':'Import '+items.length+' file'+(items.length===1?'':'s'),
    (replace?'':select('Destination','target',[[add,'New variant set'],...sets.map(s=>[s.id,s.label])],target)+
      '<div id="newFields">'+input('Set name','setName',items[0].label)+select('Collection','dest',folders(),folder)+'</div>')+refs+
    (items.some(t=>kind(t.path)==='Image')?input('Default placement for stills · frames','frames',p.fps*5,'number','min="1"'):'')+
    '<p id="progress">Reading media…</p><div id="impact"></div>','Import',async()=>{
      const {next,id}=result()
      await commit(next,'edit',items)
      if(!replace) openSet(id,items[0].id)
    })
  const submit=$('#submit')
  submit.disabled=true
  const result=()=>{
    const id=replace?group:$('#target').value,ops=[]
    for(const item of items){
      const frames=String(item.duration?Math.max(1,Math.round(item.duration*p.fps)):$('#frames').value)
      if(replace){
        ops.push(['replace',selected,frames,item.path,p.recipes.get(selected)?.expected||''])
      }else{
        ops.push(['media',item.id,frames,item.path])
        if(id===add&&item===items[0]) ops.push(['set',id,$('#dest').value,item.id,$('#setName').value.trim()])
        ops.push(['take',id,item.id,item.label])
        if(derive) ops.push(['recipe',item.id,$('#price').value,$('#refs').value.trim(),$('#instructions').value.trim()])
      }
    }
    return {id,next:edit(p,ops,decode)}
  }
  if(!replace){
    const update=()=>{
      $('#newFields').hidden=$('#target').value!==add
      $('#setName').required=!$('#newFields').hidden
    }
    $('#target').onchange=update;update()
  }
  let cursor=0
  const inspectFile=async()=>{
    while(cursor<items.length&&dialog.open&&submit===$('#submit')){
      const t=items[cursor++]
      if(audio(t.path)){
        const data=await engine().decodeAudioData(await t.file.arrayBuffer())
        t.duration=data.duration
      }else{
        const src=URL.createObjectURL(t.file)
        try{
          const {duration,poster}=await probe(src,movie(t.path))
          if(poster){previews.remember(t.path,poster);t.duration=duration}
        }finally{URL.revokeObjectURL(src)}
      }
    }
  }
  await Promise.all([inspectFile(),inspectFile()])
  if(!dialog.open||submit!==$('#submit')) return
  $('#progress').textContent=items.length+' files ready'
  if(replace){
    const update=()=>{$('#impact').innerHTML=forecast(result().next)}
    update()
    if($('#frames')) $('#frames').onchange=update
  }
  submit.disabled=false
}
function prepareBatch(){
  const target=group
  modal('Create from '+selectedTake().label,
    '<label>Instructions<input required maxlength="1800" id="prompt" placeholder="What should change across the variants?"></label>'+
    input('Reference IDs · comma separated','refs',selected)+
    input('Output set ID · existing or new','destination',target)+
    '<div class="pair">'+input('Variants','amount',6,'number','min="1" max="10000"')+
    input('Cents per variant','cents',0,'number','min="0" max="100000000"')+'</div>'+
    '<div class="summary"><span>Estimate</span><strong id="total"></strong></div>'+
    '<p>Give this brief to your own worker. It lists the input files and records their versions. Genesis won’t send anything.</p>'+
    btn('derive','Upload','Attach existing results','muted'),
    'Download brief',()=>{
      const text=brief(p,$('#destination').value.trim(),$('#amount').value,$('#cents').value,$('#refs').value.replaceAll(' ',''),$('#prompt').value.trim())
      download('variants.brief',text)
      dialog.close()
    })
  const recalculate=()=>$('#total').textContent=usd(Number($('#amount').value)*Number($('#cents').value))
  $('dialog article').oninput=recalculate
  recalculate()
}
function manage(){
  const isSet=route==='set',obj=isSet?current():p.folders.get(folder),type=isSet?'set':'folder'
  modal(isSet?'Manage set':'Manage collection',input('Name','name',obj.label)+select('Parent collection','dest',folders().filter(([id])=>isSet||!parents(id).includes(obj)),obj.parent),'Save changes',async()=>{
    await change(['rename',type,obj.id,$('#name').value.trim()],['organize',type,obj.id,$('#dest').value])
    if(isSet) openSet(obj.id,selected)
    else{parents(obj.id).forEach(f=>closed.delete(f.id));sidebar()}
  })
}
function addTo(){
  const options=active(p).map(b=>[b.id,b.label])
  modal('Add to composition',select('Composition','target',[...options,['-','Create a new composition']],options[0]?.[0]||'-')+
    select('Variant','binding',[['*','Follow pick · '+current().takes.get(current().pick).label],[selected,'Pin · '+selectedTake().label]],selected===current().pick?'*':selected)+
    select('Track','track',audio(fileOf(selected))?[['A1','Audio 1'],['A2','Audio 2']]:[['V1','Append to main sequence'],['V2','Overlay 2'],['V3','Overlay 3']])+
    input('Start frame for overlays or audio','at',0,'number','min="0"'),'Add',async()=>{
      let id=$('#target').value
      const ops=[],track=$('#track').value,pin=$('#binding').value
      if(id==='-'){id=key('b');ops.push(['composition',id,'New composition'])}
      if(track==='V1'){
        ops.push(['append',id,group],['pin',id,String((p.branches.get(id)?.cuts.length||0)+1),pin])
      }else ops.push(['layer',id,key('l'),track,$('#at').value,group,pin,'100','50','50','60','follow'])
      await change(...ops)
      openBranch(id)
      studio.select(track==='V1'?p.branches.get(id).cuts.length-1:allClips(p.branches.get(id)).length-1)
      refresh()
    })
}
function projectMenu(){
  modal(p.title,'<div class="menu">'+(LIVE?'<p>Live project · edits are saved on disk</p>':btn('new','FolderPlus','New project')+btn('openFolder','FolderOpen','Open project folder'))+
    btn('save','Save','Save project with media')+btn('manifest','Download','Download .genesis file')+btn('source','FileText','Read project source')+btn('keys','Keyboard','Keyboard shortcuts')+'</div>')
}
function more(){
  modal(selectedTake().label,'<div class="menu">'+btn('file','Download','Download original')+btn('replace','Upload','Replace source','','Upload a revision',p.recipes.get(selected)?.blocked)+
    (p.recipes.has(selected)?'':btn('recipe','Workflow','Record dependencies'))+btn('reveal','FolderOpen','Go to set')+'</div>')
}
function search(){
  modal('Search project','<input type="search" placeholder="Name, media ID or note" autofocus id="query"><div id="matches" class="menu"></div>')
  function show(){
    const term=$('#query').value.toLowerCase()
    $('#matches').innerHTML=allSets().flatMap(s=>array(s.takes).filter(t=>t.mark!=='prune'&&[s.label,t.id,t.label,media(t.id).note].join(' ').toLowerCase().includes(term))
      .map(t=>btn('result '+s.id+' '+t.id,kindIcon(fileOf(t.id)),s.label+' / '+t.label))).slice(0,30).join('')||'<p>No matches</p>'
  }
  $('#query').oninput=show;show();$('#query').focus()
}
function copyPlan(){
  const w=work(p),lines=['estimate '+w.cents+' cents']
  for(const r of w.jobs){
    lines.push([r.blocked?'blocked':'ready',r.id,r.expected,r.cents,r.note].join(' '))
    for(const id of r.inputs) lines.push('  input '+id+' '+fileOf(id))
  }
  download('work.txt',lines.join('\n')+'\n')
}
async function act(action){
  const [op,id,arg]=action.split(' ')
  if(busy) return
  if(op==='studio') return studio.act(id,arg)
  switch(op){
    case 'panel':document.body.dataset.panel=id;return
    case 'show':document.body.classList.remove('hiddenDetail');return
    case 'hide':if(innerWidth>990) document.body.classList.toggle('hiddenDetail');document.body.dataset.panel='main';return
    case 'close':return dialog.close()
    case 'undo':if(history.length) return commit(history.at(-1),'undo');return
    case 'redo':if(future.length) return commit(future.at(-1),'redo');return
    case 'project':return projectMenu()
    case 'save':stop();return saveFolder(p)
    case 'manifest':download('project.genesis',write(p));return dialog.close()
    case 'source':return modal('Project source','<pre>'+esc(write(p))+'</pre>')
    case 'openFolder':return $('#directory').click()
    case 'new':return modal('New project',input('Project name','name','Untitled')+input('Frames per second','fps',24,'number','min="1" max="120"')+'<p>Save your current project before starting a new one.</p>','Create',()=>{
      const next=parse('genesis 2 '+$('#fps').value+' '+$('#name').value.trim()+'\n',decode)
      dialog.close();clearFiles();reset(next)
    })
    case 'keys':return modal('Keyboard shortcuts','<p>Arrow keys · Browse variants</p><p>Space · Preview or play</p><p>P · Set as pick</p><p>C · Compare</p><p>X · Trash or restore</p><p>Ctrl K · Search</p><p>Ctrl Z / Ctrl Shift Z · Undo / redo</p>')
    case 'go':route=id;filter='all';q='';folder='-';document.body.dataset.panel='main';return refresh(true)
    case 'search':return search()
    case 'clear':q='';return refresh(true)
    case 'result':dialog.close();return openSet(id,arg)
    case 'reveal':dialog.close();return openSet(group,selected)
    case 'folder':route='folder';folder=id;closed.delete(id);filter='all';q='';document.body.dataset.panel='main';return refresh(true)
    case 'fold':closed.has(id)?closed.delete(id):closed.add(id);return sidebar()
    case 'set':return openSet(id)
    case 'branch':dialog.close();return openBranch(id)
    case 'choose':stop();choose(id,arg);document.body.classList.remove('hiddenDetail');return
    case 'locate':{
      const s=allSets().find(s=>s.takes.has(id))
      if(!s) throw Error('This source has no set')
      return openSet(s.id,id)
    }
    case 'layout':layout=id;return refresh()
    case 'filter':filter=id;return refresh(true)
    case 'open':if(arg) choose(id,arg);return open()
    case 'step':return step(+id)
    case 'compare':return compare()
    case 'listen':return audition(id,arg)
    case 'pickSide':choose(group,id);return pick()
    case 'pick':return pick()
    case 'trash':return discard()
    case 'edit':return modal('Variant details',input('Name','name',selectedTake().label)+'<label>Notes<input id="note" maxlength="2000" value="'+esc(media(selected).note||'')+'"></label>','Save',()=>change(['renameTake',group,selected,$('#name').value.trim()],['note',selected,$('#note').value.trim()||'-']))
    case 'more':return more()
    case 'addTo':return addTo()
    case 'import':case 'replace':case 'derive':return requestFiles(op)
    case 'brief':return prepareBatch()
    case 'recipe':return modal('Record dependencies',input('Input IDs','refs','','text','placeholder="mara1,@voice"')+input('Instructions','instructions','')+input('Estimated cents','price',0,'number','min="0"'),'Record',()=>change(['recipe',selected,$('#price').value,$('#refs').value.trim(),$('#instructions').value.trim()]))
    case 'newFolder':return modal('New collection',input('Name','name','')+select('Parent collection','dest',folders(),route==='folder'?folder:'-'),'Create',async()=>{
      const id=key('f')
      await change(['folder',id,$('#dest').value,$('#name').value.trim()])
      parents(id).forEach(f=>closed.delete(f.id));await act('folder '+id)
    })
    case 'newComp':return modal('New composition',input('Name','name',''),'Create',async()=>{
      const id=key('b')
      await change(['composition',id,$('#name').value.trim()])
      openBranch(id)
    })
    case 'archived':return modal('Restore compositions','<div class="menu">'+array(p.branches).filter(b=>b.archived).map(b=>btn('restore '+b.id,'ArchiveRestore',b.label)).join('')+'</div>')
    case 'restore':return change(['restore',id])
    case 'uses':return modal('Linked compositions','<div class="menu">'+active(p).filter(b=>allClips(b).some(c=>c.id===selected)).map(b=>btn('branch '+b.id,'Clapperboard',b.label)).join('')+'</div>')
    case 'manage':return manage()
    case 'file':download(fileOf(selected),await (await fetch(url(fileOf(selected)))).blob());return dialog.close()
    case 'plan':return copyPlan()
  }
}
document.addEventListener('click',e=>{
  const target=e.target.closest('[data-do]')
  if(e.target.dataset.sound&&e.target.closest('.voicehead + .audition')){
    const box=e.target.getBoundingClientRect()
    return audition(target.dataset.do.split(' ')[1],e.target.dataset.sound,(e.clientX-box.left)/box.width)
  }
  if(target) act(target.dataset.do).catch(error)
})
document.addEventListener('dblclick',e=>{if(e.target.closest('.card')&&!e.target.closest('button,canvas')) open()})
dialog.onclose=()=>{if(!dialog.open) dialog.replaceChildren()}
document.addEventListener('keydown',e=>{
  if(!p||busy||e.target.matches('input,textarea,select')) return
  const k=e.key.toLowerCase()
  if(dialog.open){
    if(dialog.classList.contains('light')&&k.startsWith('arrow')) step(k==='arrowright'?1:-1)
    return
  }
  let cmd
  if(e.ctrlKey||e.metaKey) cmd=k==='k'?'search':k==='z'?(e.shiftKey?'redo':'undo'):null
  else if(route==='composition'){if(k===' ') cmd='studio play'}
  else if(selectedTake()&&route!=='dependencies'){
    const per=Math.max(1,document.querySelectorAll('.card').length&&[...document.querySelectorAll('.card')].filter(c=>c.offsetTop===$('.card').offsetTop).length)
    cmd=({arrowleft:'step -1',arrowright:'step 1',arrowup:'step -'+per,arrowdown:'step '+per,x:'trash',p:'pick',c:'compare',' ':audio(fileOf(selected))?'listen '+group+' '+selected:'open',enter:'open'})[k]
  }
  if(cmd){e.preventDefault();act(cmd).catch(error)}
})
for(const [input,handler] of [['#directory',async files=>{const next=await openFolder(files);dialog.close();reset(next)}],['#input',importing]]) $(input).onchange=async e=>{
  const selection=[...e.target.files];e.target.value=''
  if(selection.length) try{await handler(selection)}catch(e){error(e)}
}
if(LIVE){
  sync().catch(error)
  setInterval(()=>sync().catch(error),1400)
}else reset(sample())
