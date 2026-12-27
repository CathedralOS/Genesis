import {loopControls,shadeLoop} from './loop.js'
import {guideEditor} from './guides.js'
import {addGuides,setGuides,sharedGuides} from '../src/guides.js'
import {audioEditor,wavBlob} from './audio.js'
import {soundtrack,waveform} from './sound.js'
import {renderWave} from '../src/audio.js'
import {templateEditor} from './template.js'
import {sequenceDialog} from './sequence.js'
import {captionEditor} from './captions.js'
import {reframeEditor} from './reframe.js'
import {proposalPicker} from './review.js'
import {maskIndex,maskValues,maskTracks} from '../src/mask.js'
import {gradientEditor,ramp} from './gradient.js'
import {paints,recolor} from '../src/paint.js'
import {timingChoices} from '../src/pace.js'
import {rollEditor} from './roll.js'
import {paceEditor} from './pace.js'
import {insertion} from './insert.js'
import {extract,insert} from '../src/transfer.js'
import {createElement, MoveHorizontal, Scissors, Repeat, Flag, AudioLines, PanelsTopLeft, Captions, Timer, FileInput, Group, Move, Search, ListFilter, PenTool, History, ChevronLeft, ChevronRight, ImagePlus, FilePlus2, FolderOpen, Save, Undo2, Redo2, Sparkles, Download, Type, Square, Circle, Copy, Trash2, Frame, SkipBack, StepForward, DiamondPlus, ArrowUp, ArrowDown, X, Play, Pause, Lock, LockOpen, Eye, EyeOff, Diamond} from 'lucide'
import initial from '../samples/phase.genesis.json'
import wasm from '../build/animation/genesis_motion.wasm'
import {sampler} from '../src/motion.js'
import {nextPiece} from '../src/split.js'
import {effectRange} from '../src/pace.js'
import {trimSpan,rangeGesture,positionBar} from './range.js'
import {cropPanel} from './crop.js'
import {cropTracks} from '../src/crop.js'
import {arranger,extent} from './arrange.js'
import {colorReview} from './palette.js'
import {layerSearch,layerPicker} from './layer-search.js'
import {visibleLayers,freeLayers,parents,groupMembers,localDelta} from '../src/group.js'
import {ungroup,releaseMember,shareable, paintable, editableText, layerRange, entranceLength, shiftBounds, placeImage, validate, edit, brief, propose, atFrame, animatable, easing, upsertKey, keyedProperties} from '../src/document.js'
import {maxDocument,imageInfo,imageBytes,checkPixels} from '../src/assets.js'
import {importStill} from './image.js'
import {svg} from '../src/render.js'
import {exportsPanel} from './export.js'
import {pointIndex,pointTracks} from '../src/path.js'
import {pathEditor} from './pen.js'
import {wording} from './wording.js'
import {recovery} from './recovery.js'
import {contactSheets} from './sheets.js'

const sample = sampler(wasm)
const $ = id=>document.getElementById(id)
const icons = {MoveHorizontal,Scissors,Flag,AudioLines,PanelsTopLeft,Captions,Eye,Play,Timer,FileInput,Group,Move,Search,ListFilter,PenTool,History,ChevronLeft,ChevronRight,ImagePlus,FilePlus2,FolderOpen,Save,Undo2,Redo2,Sparkles,Download,Type,Square,Circle,Copy,Trash2,Frame,SkipBack,StepForward,DiamondPlus,ArrowUp,ArrowDown,X}
for(const tag of document.querySelectorAll('i[data-icon]')) tag.replaceWith(createElement(icons[tag.dataset.icon]))
$('brand').firstChild.innerHTML = Array.from({length:12},(_,i)=>'<path fill="currentColor" transform="rotate('+i*30+' 16 16)" d="M15 1h3l-1 11h-2Z"/>').join('')
const button=(title,icon,action)=>{
  const b=document.createElement('button')
  b.title=title
  if(icon) b.append(createElement(icon))
  b.onclick=action
  return b
}
const el=(tag,text,cls)=>{
  const node=document.createElement(tag)
  if(text != null) node.textContent=text
  if(cls) node.className=cls
  return node
}
let timer
function notify(message) {
  clearTimeout(timer)
  $('toast').textContent=message
  $('toast').hidden=false
  timer=setTimeout(()=>$('toast').hidden=true,3500)
}
const transport=soundtrack(sample,notify)
let doc=validate(initial), selected='sun', frame=0, play=false, zoom=1
let candidate=null, comparing=false, dirty=false, drag=null, scrubbing=false
const history=[], future=[]
const current=()=>candidate && !comparing ? candidate : doc
const find=(d=current())=>d.layers.find(l=>l.id===selected)
const state=()=>({doc,selected,frame})
let range=null
const getLoop=()=>range
const loop=loopControls($('loop-controls'),()=>({doc:current(),frame,range}), (next,at)=>{
  pause()
  range=next
  if(at!==undefined) frame=at
  refresh()
})
function showLoop(){
  loop.show()
  $('restart').title=range?'Go to In':'First frame'
  $('wave-loop').hidden=!doc.audio || !range
  if(range) $('wave-loop').textContent='WAV · '+range.first+'–'+range.last
  $('loop').setAttribute('aria-pressed',!!range)
  shadeLoop($('loop-region'),doc,range)
}
const copies=recovery({state,pause,notify,download,
  restore:(snapshot,entry)=>load(snapshot.doc,snapshot,entry)})
function restore(snapshot,continuous=false) {
  if(snapshot.doc.frames!==doc.frames || snapshot.doc.fps!==doc.fps) range=null
  ;({doc,selected,frame}=snapshot)
  dirty=true
  copies.changed()
  if(continuous){
    $('title').textContent=doc.title+' •'
    $('undo').disabled=false
    $('redo').disabled=true
    timeline()
    draw()
  }else refresh()
}
function commit(next,id=selected,at=frame,continuous=false) {
  if(candidate) return
  validate(next)
  const sameAudio=next.audio===doc.audio || next.audio && doc.audio &&
    next.audio.trim?.start===doc.audio.trim?.start && next.audio.trim?.end===doc.audio.trim?.end &&
    ['wav','offset','gain','muted','fadeInMs','fadeOutMs'].every(k=>next.audio[k]===doc.audio[k])
  if(next.assets===doc.assets && sameAudio &&
      JSON.stringify({...next,assets:undefined,audio:undefined})===JSON.stringify({...doc,assets:undefined,audio:undefined})) return
  history.push(state())
  if(history.length>80) history.shift()
  future.length=0
  restore({doc:next,selected:id,frame:Math.min(at,next.frames-1)},continuous)
}
function change(ops,id=selected) {
  if(candidate) return
  try {commit(edit(doc,ops),id)}
  catch(error){notify(error.message);refresh()}
}
function set(values){change([{op:'set',id:selected,values}])}
function select(id) {selected=id;refresh()}
function undo(from,to) {
  if(candidate || !from.length) return
  to.push(state())
  restore(from.pop())
}
$('undo').onclick=()=>undo(history,future)
$('redo').onclick=()=>undo(future,history)
window.onbeforeunload=e=>{if(dirty){e.preventDefault();e.returnValue=true}}

function load(next,recovered,entry) {
  validate(next)
  if(dirty && !confirm('Replace this unsaved project?')) return
  search.write()
  folded.clear()
  copies.switchProject(entry)
  range=null
  doc=next;frame=recovered?.frame??0;zoom=1;history.length=0;future.length=0
  dirty=!!recovered
  select(recovered?recovered.selected:doc.layers.at(-1)?.id)
  return true
}
$('new').onclick=()=>load({...initial,title:'Untitled',layers:[]})
$('open').onclick=()=>$('file').click()
$('file').onchange=async e=>{
  const file=e.target.files[0]
  e.target.value=''
  if(!file || candidate) return
  try {
    const snapshot=doc
    if(file.size>maxDocument) throw Error('Maximum document size is 16 MiB')
    const next=await checkPixels(validate(JSON.parse(await file.text())))
    if(snapshot===doc && !candidate && !document.querySelector('dialog[open]')) load(next)
  } catch(error){ notify(error.message) }
}
function download(blob,ext,title=doc.title) {
  const link=el('a')
  link.href=URL.createObjectURL(blob)
  link.download=(title.replace(/[^\p{L}\p{N}_-]+/gu,'-') || 'Genesis')+ext
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),30000)
}
$('save').onclick=()=>{
  download(new Blob([JSON.stringify(doc,null,2)],{type:'application/json'}),'.genesis.json')
  dirty=false;refresh()
}
$('export').onclick=()=>{$('exports').hidden=!$('exports').hidden;pause()}
document.addEventListener('click',e=>{if(!e.target.closest('#export')) $('exports').hidden=true})
exportsPanel({state,sample,source,notify,download,getLoop})
const openSheet=contactSheets(sample,download)
let reviewScope,reviewPatch,layoutOp,paceOp
$('sheet-export').onclick=()=>openSheet(doc)
$('sheet-model').onclick=()=>openSheet(exchange.snapshot,exchange.only)
$('sheet-review').onclick=()=>{pause();openSheet(doc,reviewScope,candidate,comparing)}

const types={group:Group,path:PenTool,text:Type,rect:Square,ellipse:Circle,image:ImagePlus}
async function importImage(file,replaceId) {
  if(!file || candidate) return
  const snapshot=doc
  pause()
  try {
    const encoded=await importStill(file)
    const next=placeImage(snapshot,encoded,replaceId)
    await checkPixels({assets:{image:encoded}})
    if(snapshot!==doc || candidate || document.querySelector('dialog[open]')) throw Error('Project changed during import. Try again.')
    commit(next,replaceId??next.layers.at(-1).id)
  }catch(error){notify(error.message)}
}
const openSequence=sequenceDialog({source,sample,apply:(result,at)=>acceptArtwork(result.doc,result.id,at),cancel:()=>draw()})
function importFiles(files,replaceId){
  if(!files.length || candidate || document.querySelector('dialog[open]')) return
  if(files.length===1 && !replaceId && /\.wav$/i.test(files[0].name)){
    pause()
    return openSound(doc,frame,files[0])
  }
  if(files.length===1 && !/\.zip$/i.test(files[0].name)) return importImage(files[0],replaceId)
  pause()
  openSequence(doc,Array.from(files),replaceId,frame)
}
function chooseImage(replaceId) {
  const input=$('png-file')
  input.value=''
  input.onchange=()=>importFiles(input.files,replaceId)
  input.click()
}
$('add-image').onclick=()=>chooseImage()
$('stage').ondragover=e=>e.preventDefault()
$('stage').ondrop=e=>{
  e.preventDefault()
  importFiles(e.dataTransfer.files)
}
function freeId(type) {
  let i=1
  while(doc.layers.some(l=>l.id===type+i)) i++
  return type+i
}
function add(type,copy) {
  const id=freeId(type)
  const x=Math.round(doc.width/2), y=Math.round(doc.height/2)
  const layer=copy ? {...copy,x:copy.x+20,y:copy.y+20,name:(copy.name||copy.id)+' copy',id}
    : {id,type,x,y,fill:'#5550e5',...type==='text'?{size:64,text:'Type here'}:{width:200,height:160}}
  delete layer.locked
  const owner=copy && parents(doc.layers).get(copy.id)
  if(owner || type==='image') {
    const layers=doc.layers.map(l=>l===owner?{...l,members:[...l.members,id]}:l)
    try {commit({...doc,layers:[...layers,layer]},id)}
    catch(error){notify(error.message)}
  } else change([{op:'add',layer}],id)
}
for(const type of ['text','rect','ellipse']) $('add-'+type).onclick=()=>add(type)
$('split').onclick=()=>{
  const layer=find()
  if(candidate || !layer || scrubbing || timelineDrag) return
  pause()
  const newId=nextPiece(doc.layers,layer.id)
  try{
    const next=edit(doc,[{op:'split',id:layer.id,frame,newId}])
    const owner=parents(doc.layers).get(layer.id)
    if(owner) folded.delete(owner.id)
    if(filtering() && !listed(next.layers.find(l=>l.id===newId))) search.write()
    commit(next,newId)
    notify('Split at frame '+frame+' · Selected '+newId)
  }catch(error){draw();inspector();notify(error.message)}
}
$('duplicate').onclick=()=>{
  const layer=find()
  if(layer.type!=='group') return add(layer.type,layer)
  try{
    const result=insert(doc,doc,selected,sample,{x:layer.x+20,y:layer.y+20})
    acceptArtwork(result.doc,result.id,frame)
  }catch(error){notify(error.message)}
}
$('remove').onclick=()=>change([{op:'remove',id:selected}],null)
$('composition').onclick=()=>select(null)
for(const [btn,dir] of [['up',1],['down',-1]]) $(btn).onclick=()=>change([{op:'order',id:selected,index:doc.layers.indexOf(find())+dir}])
const search=layerSearch('layer',()=>{
  $('layers').scrollTop=$('tracks').scrollTop=0
  layers()
  timeline()
  draw()
})
const folded=new Set()
function listedLayers(d){
  if(filtering()) return d.layers.filter(listed)
  if(candidate || !folded.size) return d.layers
  const owners=parents(d.layers)
  return d.layers.filter(l=>!folded.has(owners.get(l.id)?.id))
}
const filtering=()=>!candidate && search.active()
const listed=layer=>!filtering() || search.match(layer)
$('layer-search').addEventListener('keydown',e=>{
  if(e.key!=='Enter' || e.isComposing) return
  const term=e.target.value.toLowerCase().trim()
  const matches=doc.layers.filter(listed).reverse()
  const layer=matches.find(l=>l.id.toLowerCase()===term)??matches.find(l=>l.name?.toLowerCase()===term)??matches[0]
  if(layer){e.target.blur();select(layer.id);revealSelection()}
})
$('reveal').onclick=()=>{search.clear();revealSelection()}
function revealSelection(){
  const list=$('layers'),row=list.querySelector('.selected')
  if(!row) return
  const area=list.getBoundingClientRect(),rect=row.getBoundingClientRect()
  if(rect.bottom>area.bottom) list.scrollTop+=rect.bottom-area.bottom
  if(rect.top<area.top) list.scrollTop-=area.top-rect.top
}
function layers() {
  const d=current(),l=find()
  const index=d.layers.indexOf(l)
  const owners=parents(d.layers)
  if(l && !filtering()) folded.delete(owners.get(l.id)?.id)
  const matches=listedLayers(d).toReversed()
  $('count').textContent=filtering()?matches.length+'/'+d.layers.length:d.layers.length
  $('reveal').hidden=!l || listed(l)
  $('layer-filters').hidden=!!candidate
  $('arrange').disabled=!freeLayers(d).some(shareable)
  $('edit-text').disabled=!visibleLayers(d).some(editableText)
  $('undo').disabled=!history.length
  $('redo').disabled=!future.length
  $('up').disabled=!l || l.type==='group' || l.locked || index===d.layers.length-1
  $('down').disabled=!l || l.type==='group' || l.locked || index===0
  $('remove').disabled=!l || l.locked || l.type==='group' || owners.has(l.id)
  $('duplicate').disabled=!l || l.type==='group' && !!l.hidden || !!owners.get(l.id)?.locked
  $('extract').disabled=!l || !!l.hidden || owners.has(l.id)
  $('extract').title=owners.has(l?.id)?'Select the parent group first':'Save only this artwork in an editable project'
  $('key').disabled=!l || l.locked || !!candidate
  $('split').disabled=!l || l.type==='group' || !!l.locked || !!owners.get(l?.id)?.locked || !!candidate
  $('composition').classList.toggle('selected',!l)
  $('layers').replaceChildren(...matches.map(item=>{
    const row=el('div',null,'row'+(item===l?' selected':'')+(item.hidden?' off':''))
    const owner=owners.get(item.id)
    if(owner){
      row.dataset.group=owner.id
      row.classList.toggle('member',owner===l)
      row.classList.toggle('off',!!(item.hidden || owner.hidden))
    }
    if(item.type==='group') row.classList.add('controller')
    const label=button(item.id,types[item.type],()=>select(item.id))
    label.append(el('span',item.name||item.id))
    if(owner) label.title=item.id+' · '+(owner.name||owner.id)
    if(item.type==='group'){
      const count=el('small',item.members.length)
      label.append(count)
      label.title=item.id+' · '+item.members.length+' members'
    }
    const lock=button(item.locked?'Unlock':'Lock',item.locked?Lock:LockOpen,()=>{
      const layers=doc.layers.map(l=>l===item?{...l,locked:!l.locked}:l)
      commit({...doc,layers},item.id)
    })
    const eye=button(item.hidden?'Show':'Hide',item.hidden?EyeOff:Eye,()=>change([{op:'set',id:item.id,values:{hidden:!item.hidden}}]))
    eye.disabled=!!item.locked
    if(item.hidden) eye.className='on'
    if(item.locked) lock.className='on'
    row.dataset.id=item.id
    row.append(label,lock,eye)
    return row
  }))
  if(!matches.length && filtering()){
    const clear=button('Clear search and filters',null,()=>search.clear())
    clear.textContent='Clear filters'
    $('layers').append(el('p','No matching layers'),clear)
  }
  if($('layers').dataset.selected!==String(selected)){
    $('layers').dataset.selected=String(selected)
    revealSelection()
  }
}

// Live scrubbing reuses decoded images. Saved SVGs always embed their PNGs.
const images=new Map()
function source(encoded) {
  if(!images.has(encoded)) images.set(encoded,URL.createObjectURL(new Blob([imageBytes(encoded)],{type:'image/png'})))
  return images.get(encoded)
}
function draw(d=current()) {
  const paper=$('paper')
  if(images.size) {
    const active=new Set(Object.values(d.assets??{}))
    for(const [data,url] of images) if(!active.has(data)){
      URL.revokeObjectURL(url)
      images.delete(data)
    }
  }
  paper.classList.toggle('transparent',!!d.transparent)
  paper.innerHTML=svg(d,frame,sample,source)
  for(const l of d.layers) if(l.locked) paper.querySelector('[data-layer="'+l.id+'"]')?.setAttribute('data-fixed','')
  if(selected && !play && !candidate && !scrubbing){
    const layer=find(d)
    const ids=new Set(layer?.members??[selected])
    const byId=new Map(d.layers.map(l=>[l.id,l]))
    const boxes=Array.from(paper.querySelectorAll('[data-layer]')).filter(n=>ids.has(n.dataset.layer))
      .map(n=>{
        const item=byId.get(n.dataset.layer)
        return item.type==='image' && item.fit==='cover'?extent(n,item):n.getBoundingClientRect()
      })
    if(boxes.length){
      const left=Math.min(...boxes.map(b=>b.left)),top=Math.min(...boxes.map(b=>b.top))
      const right=Math.max(...boxes.map(b=>b.right)),bottom=Math.max(...boxes.map(b=>b.bottom))
      const origin=paper.getBoundingClientRect()
      const outline=el('div');outline.id='outline'
      Object.assign(outline.style,{left:left-origin.left+'px',top:top-origin.top+'px',width:right-left+'px',height:bottom-top+'px'})
      paper.append(outline)
      if(layer?.type==='group'){
        outline.className='controller'
        const point=atFrame(d,frame,sample)[d.layers.indexOf(layer)]
        const pivot=el('div',null,'arrange-pivot')
        pivot.style.left=point.x/d.width*100+'%'
        pivot.style.top=point.y/d.height*100+'%'
        paper.append(pivot)
      }
    }
  }
  const seconds=Math.floor(frame/d.fps)
  $('clock').textContent=[Math.floor(seconds/60),seconds%60,frame%d.fps].map(n=>String(n).padStart(2,'0')).join(':')
  if(document.activeElement!==$('frame-number')) $('frame-number').value=frame
  $('prev-key').disabled=!jumpFrames.length || frame<=jumpFrames[0]
  $('next-key').disabled=!jumpFrames.length || frame>=jumpFrames.at(-1)
  for(const node of $('tracks').querySelectorAll('i')) node.style.left=percent(frame)
}
function size() {
  const stage=$('stage'), w=stage.clientWidth, h=stage.clientHeight
  const factor=Math.max(.01,Math.min((w-52)/doc.width,(h-52)/doc.height))*zoom
  $('paper').style.width=doc.width*factor+'px'
  $('paper').style.height=doc.height*factor+'px'
  $('fit').textContent=(factor*100).toFixed(factor<.1?1:0)+'%'
  draw()
}
new ResizeObserver(size).observe($('stage'))
$('fit').onclick=()=>{zoom=1;size()}
$('minus').onclick=()=>{zoom=Math.max(.25,zoom/1.25);size()}
$('plus').onclick=()=>{zoom=Math.min(6,zoom*1.25);size()}

function keyAt(l,property,value) {
  const track=l.tracks?.[property] || []
  const old=track.find(k=>k.frame===frame)
  return upsertKey(track,frame,value,old?undefined:'smooth')
}
function transform(l,values) {
  const result={}
  for(const [key,value] of Object.entries(values)){
    if(l.tracks?.[key]){
      result.tracks??={...l.tracks}
      result.tracks[key]=keyAt(l,key,value)
    } else result[key]=value
  }
  return result
}
$('paper').onpointerdown=e=>{
  if(candidate || e.button!==0) return
  const id=e.target.closest('[data-layer]')?.dataset.layer
  const owner=parents(doc.layers).get(id)
  select(owner && (e.altKey || owner.id===selected)?owner.id:id||null)
  const l=find()
  if(!l || l.locked) return
  const posed=atFrame(doc,frame,sample)
  const position=posed[doc.layers.indexOf(l)]
  const controller=owner && owner!==l?posed[doc.layers.indexOf(owner)]:null
  drag={l,position,controller,cx:e.clientX,cy:e.clientY,ratio:doc.width/$('paper').getBoundingClientRect().width}
  $('paper').setPointerCapture(e.pointerId)
}
$('paper').onpointermove=e=>{
  if(!drag) return
  const {l,position,cx,cy,ratio}=drag
  const [dx,dy]=localDelta((e.clientX-cx)*ratio,(e.clientY-cy)*ratio,drag.controller)
  const x=Math.round(position.x+dx)
  const y=Math.round(position.y+dy)
  try {
    drag.next=edit(doc,[{op:'set',id:l.id,values:transform(l,{x,y})}])
    draw(drag.next)
  }catch{drag.next=null;draw()}
}
$('paper').onpointerup=()=>{
  if(drag?.next) commit(drag.next)
  drag=null
}
$('paper').onpointercancel=()=>{drag=null;draw()}

function section(name,locked=false) {
  const box=el('fieldset')
  box.disabled=locked
  box.append(el('b',name))
  $('properties').append(box)
  return box
}
function field(box,label,value,update,options={}) {
  const row=el('label',label,options.wide?'wide':'')
  const line=el('div',null,'line')
  const input=el(options.choices?'select':options.multiline?'textarea':'input')
  input.setAttribute('aria-label',label)
  if(options.choices) {
    for(const choice of options.choices) input.add(new Option(choice,choice))
  } else if(options.multiline){
    input.wrap='off'
    input.spellcheck=false
    input.rows=3
  } else input.type=typeof value==='number'?'number':'text'
  if(options.color) {
    const picker=el('input')
    picker.type='color'
    picker.setAttribute('aria-label',label+' picker')
    picker.value=value
    picker.onchange=()=>update(picker.value)
    line.append(picker)
  }
  if(input.type==='number') input.step=options.step||'any'
  input.value=typeof value==='number'?Number(value.toFixed(3)):value
  input.onchange=()=>update(typeof value==='number'?Number(input.value):input.value)
  input.onkeydown=e=>{
    if(e.isComposing) return
    if(e.key==='Enter' && !(options.multiline && e.shiftKey)){
      if(options.multiline) e.preventDefault()
      input.blur()
    }else if(options.multiline && e.key==='Escape'){
      input.value=value
      input.blur()
    }
  }
  line.append(input);row.append(line);box.append(row)
}
function lineEntrance(box,l,d){
  const {first,last}=effectRange(l,d.frames)
  const action=button(l.entrance?'Remove line entrance':'Add line entrance',null,()=>{
    if(l.entrance) return set({entrance:{}})
    const gaps=l.text.split('\n').length-1
    const duration=Math.min(last-first,Math.max(1,Math.round(d.fps*0.5)))
    const stagger=gaps?Math.min(Math.round(d.fps*0.2),Math.floor((last-first-duration)/gaps)):0
    set({entrance:{duration,stagger,rise:Math.round(l.size*0.4)}})
  })
  action.id='entrance-toggle'
  action.append(l.entrance?'Remove':'Add')
  action.disabled=last===first
  box.firstChild.append(action)
  if(!l.entrance){
    box.append(el('small',last===first?'Extend the layer to at least two frames.':'Fade and move lines into place.','wide'))
    return
  }
  const {duration,stagger=0,rise=0}=l.entrance
  const change=(k,v)=>set({entrance:{...l.entrance,[k]:v}})
  field(box,'Duration',duration,n=>change('duration',n),{step:1})
  field(box,'Stagger',stagger,n=>change('stagger',n),{step:1})
  field(box,'Rise px',rise,n=>change('rise',n),{step:1})
  const end=first+entranceLength(l)
  const jump=button('Go to final line entrance frame',null,()=>seek(end))
  jump.id='entrance-end'
  jump.disabled=end<0 || end>=d.frames
  jump.append('Frame '+end)
  box.append(jump,el('small','Duration and stagger use frames. Negative rise moves down.','wide'))
}

function groupPanel(box,layer,d){
  field(box,'Group name',layer.name??layer.id,name=>set({name}),{wide:true})
  const info=el('small',layer.members.length+' members · Pivot '+layer.pivot.join(', '),'wide')
  const toggle=button('Toggle group members in Layers and the timeline',Group,()=>{
    if(!folded.delete(layer.id)) folded.add(layer.id)
    refresh()
  })
  toggle.id='toggle-members'
  toggle.append(folded.has(layer.id)?'Show members':'Fold members')
  toggle.disabled=filtering()
  toggle.className='wide'
  const choose=el('select')
  choose.id='group-member'
  choose.className='wide'
  choose.setAttribute('aria-label','Select a member')
  choose.add(new Option('Select a member…',''))
  for(const member of groupMembers(d,layer).reverse()) choose.add(new Option(member.name||member.id,member.id))
  choose.onchange=()=>{if(choose.value) select(choose.value)}
  const release=button('Remove controller and restore original local motion',null,()=>{
    commit(ungroup(doc,layer.id),layer.members[0])
  })
  release.id='ungroup'
  release.className='wide'
  release.append('Ungroup')
  box.append(info,toggle,choose,release,el('small','Ungroup removes group motion and restores local poses.','wide'))
}
function memberPanel(box,layer,owner){
  const jump=button('Select group '+owner.id,Group,()=>select(owner.id))
  jump.append(owner.name||owner.id)
  jump.className='wide'
  jump.id='select-group'
  const release=button('Restore the local pose without group motion',null,()=>commit(releaseMember(doc,layer.id)))
  release.id='release-member'
  release.append('Release from group')
  release.className='wide'
  release.disabled=!!owner.locked
  box.append(jump,el('small','Transform values are local. Release restores the local pose.','wide'),release)
}
function inspector() {
  const d=current(), l=find()
  const panel=$('properties'),scroll=panel.scrollTop
  panel.replaceChildren()
  if(!l) {
    const box=section('Composition')
    for(const prop of ['title','width','height','frames','fps','background']) {
      field(box,prop,d[prop],value=>{
        try{commit({...doc,[prop]:value})}
        catch(error){notify(error.message);inspector()}
      },{wide:['title','background'].includes(prop),color:prop==='background'})
    }
    const resize=button('Resize the canvas and reposition artwork',Frame,()=>$('reframe').click())
    resize.id='reframe-composition'
    resize.className='wide'
    resize.append('Reframe artwork')
    box.append(resize)
    const toggle=el('label',null,'wide background-toggle'),input=el('input')
    input.type='checkbox'
    input.id='transparent'
    input.checked=!!d.transparent
    input.onchange=()=>{
      const next={...doc}
      if(input.checked) next.transparent=true
      else delete next.transparent
      commit(next)
    }
    toggle.append(input,'Transparent background')
    box.append(toggle,el('small',d.transparent?'The checkerboard stays out of exports. The saved color returns when you uncheck this.':'Use transparency for overlays and cutouts.','wide'))
    return
  }
  const view=atFrame(d,frame,sample)[d.layers.indexOf(l)]
  const group=name=>section(name,!!l.locked)
  const basic=group(l.name||l.id)
  if(l.locked) basic.firstChild.append(createElement(Lock))
  const owner=parents(d.layers).get(l.id)
  if(owner) memberPanel(basic,l,owner)
  if(l.type==='group') groupPanel(basic,l,d)
  else if(l.type==='text') {
    field(basic,'Text',l.text,text=>set({text}),{wide:true,multiline:true})
    basic.append(el('small','Shift + Enter for a new line','wide text-help'))
    field(basic,'Font',view.font,font=>set({font}),{choices:['sans','mono','serif']})
    field(basic,'Weight',view.weight,weight=>set({weight}),{choices:[400,700]})
    field(basic,'Size',l.size,size=>set({size}))
    field(basic,'Spacing',view.spacing,spacing=>set({spacing}))
    field(basic,'Align',view.align,align=>set({align}),{choices:['left','center','right']})
    field(basic,'Line height',view.lineHeight,lineHeight=>set({lineHeight}),{step:0.05})
    lineEntrance(group('Line entrance'),l,d)
  } else if(l.type==='path'){
    const editPath=button('Edit path points',PenTool,()=>{pause();openPath(doc,frame,l.id)})
    editPath.id='edit-path'
    editPath.className='wide'
    editPath.append('Edit path · '+l.points.length+' points')
    basic.append(editPath)
    const moving=pointTracks(l).length
    if(moving) basic.append(el('small',moving+' animated point'+(moving===1?'':'s')+' · Edit keys in the pen','wide'))
    field(basic,'Draw frames',l.draw??0,draw=>set({draw}),{step:1})
    field(basic,'Draw easing',l.drawEase??'linear',drawEase=>set({drawEase}),{choices:easing})
    basic.append(el('small',l.draw?'Stroke finishes at frame '+(effectRange(l,d.frames).first+l.draw):'Set draw frames to animate the stroke.','wide'))
    if(l.draw && (!l.stroke || !l.strokeWidth)) basic.append(el('small','Choose a stroke color and width below.','wide'))
  } else {
    field(basic,'Width',l.width,width=>set({width}))
    field(basic,'Height',l.height,height=>set({height}))
    if(l.type==='ellipse') {
      field(basic,'Copies',view.copies,copies=>set({copies}))
      field(basic,'Turn °',view.turn,turn=>set({turn}))
    } else if(l.type==='image'){
      field(basic,'Fit',l.fit??'contain',fit=>set({fit}),{choices:['contain','cover','stretch'],wide:true})
      const info=imageInfo(d.assets[l.asset])
      const replace=button('Replace image',ImagePlus,()=>chooseImage(l.id))
      replace.className='wide'
      replace.append(l.sequence?'Replace media':'Replace image')
      basic.append(el('small',info.width+' × '+info.height+' px source','wide'),replace)
      if(l.fit==='cover') cropPanel(group('Crop'),l,view,info,source(d.assets[view.asset]),{
        field,button,el,
        start:()=>{
          if(play){pause();draw();inspector();return false}
          return true
        },
        preview:values=>{
          try{draw(values?edit(doc,[{op:'set',id:l.id,values:transform(l,values)}]):doc)}
          catch(error){draw();notify(error.message)}
        },
        apply:values=>set(transform(l,values)),
        key:()=>set({tracks:{...l.tracks,...Object.fromEntries(cropTracks.map(k=>[k,keyAt(l,k,view[k])]))}})
      })
      if(l.sequence){
        const box=group('Sequence · '+l.sequence.length+' frames')
        const playback=values=>set({playback:{...l.playback,...values}})
        field(box,'Source fps',l.playback.fps,fps=>playback({fps}))
        field(box,'Offset',l.playback.offset??0,offset=>playback({offset}))
        field(box,'Playback',l.playback.mode,mode=>playback({mode}),{choices:['hold','loop','bounce']})
        field(box,'Direction',l.playback.reverse?'reverse':'forward',v=>playback({reverse:v==='reverse'}),{choices:['forward','reverse']})
        box.append(el('small','Source frame '+(view.sourceFrame+1)+' of '+l.sequence.length+' · Offset counts from the chosen end.','wide'))
      }
    } else field(basic,'Radius',view.radius,radius=>set({radius}))
  }
  const pos=group('Transform')
  for(const [i,k] of animatable.entries()) field(pos,['X','Y','Rotation °','Scale','Opacity'][i]+(l.tracks?.[k]?' ◆':''),view[k],v=>set(transform(l,{[k]:v})),{step:i>=3?.01:1})
  if(l.type!=='image' && l.type!=='group'){
    const colors=group('Appearance')
    for(const name of ['fill','stroke']){
      const paint=l[name]
      if(!paint?.stops){
        if(name==='fill') field(colors,'Fill',paint,fill=>set({fill}),{wide:true,color:paint!=='none'})
        else field(colors,'Stroke',paint||'#111111',stroke=>set({stroke,strokeWidth:view.strokeWidth||1}),{wide:true,color:true})
      }
      const action=button('Edit gradient '+name,null,()=>{pause();openGradient(doc,frame,l.id,name)})
      action.id='gradient-'+name
      action.className='wide gradient-button'
      const swatch=el('span')
      if(paint?.stops) swatch.style.backgroundImage=ramp(paint.stops)
      action.append(swatch,paint?.stops?paint.type+' '+name+' · '+paint.stops.length+' stops':'Gradient '+name)
      colors.append(action)
    }
    field(colors,'Stroke width',view.strokeWidth,strokeWidth=>set({stroke:l.stroke||'#111111',strokeWidth}),{wide:true})
  }
  const clip=group('Mask')
  const mask=button('Draw or edit a clipping mask',PenTool,()=>{pause();openPath(doc,frame,l.id,false,true)})
  mask.className='wide'
  mask.id='edit-mask'
  mask.append(l.mask?'Edit mask · '+l.mask.points.length+' points':'Add mask')
  clip.append(mask)
  if(l.mask){
    const invert=button('Switch the visible side of the mask',null,()=>set({mask:{...l.mask,invert:!l.mask.invert}}))
    invert.id='invert-mask'
    invert.append(l.mask.invert?'Keep inside':'Invert')
    const remove=button('Remove mask and its keys',null,()=>set(maskValues(l)))
    remove.id='remove-mask'
    remove.append('Remove')
    clip.append(invert,remove)
    const count=maskTracks(l).length
    clip.append(el('small',(l.mask.invert?'Outside':'Inside')+' visible'+(count?' · '+count+' keyed points':''),'wide'))
  }
  const timing=group('Layer timing')
  const reset=button('Reset range and fades',null,()=>set({span:{}}))
  reset.id='reset-span'
  reset.disabled=!l.span
  reset.append('Reset')
  timing.firstChild.append(reset)
  const range=layerRange(l,d.frames)
  const trim=(k,value)=>set({span:trimSpan(l,d.frames,k,value)})
  for(const [k,label] of [['first','Start frame'],['last','End frame'],['fadeIn','Fade in'],['fadeOut','Fade out']])
    field(timing,label,range[k],v=>trim(k,v),{step:1})
  if('lead' in range || 'trail' in range){
    const {lead=0,trail=0}=range
    timing.append(el('small','Split piece · '+lead+' earlier and '+trail+' later source frames hidden. Trim an edge to reveal them.','wide'))
  }
  const commands=el('div',null,'line wide')
  for(const [edge,label] of [['first','Start here'],['last','End here']]){
    const command=button('Set '+edge+' frame to playhead',null,()=>trim(edge,frame))
    command.append(label)
    commands.append(command)
  }
  const speed=button('Retime selected artwork',Timer,()=>{pause();openPace(doc,frame,{timing:[l.id]})})
  speed.className='wide'
  speed.id='pace-selection'
  speed.disabled=!timingChoices(d).includes(l)
  speed.append(l.type==='group'?'Retime group':'Retime layer')
  timing.append(commands,speed)
  const motion=group('Motion')
  if(keyedProperties(l,frame).length){
    const from=frame
    const timing=button('Edit timing at current frame',null,()=>openKey(l,from))
    timing.id='edit-keys'
    timing.append('Edit keys')
    motion.firstChild.append(timing)
  }
  const controls=l.type==='image' && l.fit==='cover'?[...animatable,...cropTracks]:animatable
  for(const k of controls) {
    const track=l.tracks?.[k], key=track?.find(f=>f.frame===frame)
    const row=el('div',null,'line wide')
    const add=button((key?'Delete ':'Add ')+k+' key',Diamond,()=>{
      const op=key?{op:'unkey'}:{op:'key',value:view[k],ease:'smooth'}
      change([{...op,id:l.id,property:k,frame}])
    })
    add.append((key?'− ':'+ ')+k);row.append(add)
    if(key){
      const ease=el('select')
      ease.setAttribute('aria-label',k+' easing')
      for(const e of easing) ease.add(new Option(e,e))
      ease.value=key.ease||'linear'
      ease.onchange=()=>change([{op:'key',id:l.id,property:k,frame,value:key.value,ease:ease.value}])
      row.append(ease)
    }
    motion.append(row)
  }
  panel.scrollTop=scroll
}
$('key').onclick=()=>{
  const l=find(), view=atFrame(doc,frame,sample)[doc.layers.indexOf(l)]
  set({tracks:{...l.tracks,...Object.fromEntries(animatable.map(k=>[k,keyAt(l,k,view[k])]))}})
}
let jumpFrames=[],timelineDrag=null
function seek(target){
  frame=target
  refresh()
}
$('frame-number').onfocus=()=>{pause();draw();inspector()}
$('frame-number').onchange=e=>{
  const target=e.target.valueAsNumber
  if(Number.isInteger(target) && target>=0 && target<doc.frames) seek(target)
  else notify('Enter a frame from 0 to '+(doc.frames-1))
  e.target.value=frame
}
$('frame-number').onkeydown=e=>{
  if(e.key==='Escape') e.target.value=frame
  if(e.key==='Enter'||e.key==='Escape') e.target.blur()
}
$('prev-key').onclick=()=>seek(jumpFrames.findLast(k=>k<frame)??frame)
$('next-key').onclick=()=>seek(jumpFrames.find(k=>k>frame)??frame)

function trackName(property){
  if(maskIndex(property)>=0) return 'Mask point '+(maskIndex(property)+1)
  if(property==='fillLine') return 'Fill gradient'
  if(property==='strokeLine') return 'Stroke gradient'
  const index=pointIndex(property)
  return index<0?property:'Point '+(index+1)
}
function openKey(layer,from){
  if(candidate || layer.locked) {seek(from);return}
  frame=from
  select(layer.id)
  const properties=keyedProperties(layer,from)
  const property=$('key-property')
  property.replaceChildren()
  if(properties.length>1) property.add(new Option('All ('+properties.length+')',''))
  for(const key of properties) property.add(new Option(trackName(key),key))
  $('key-layer').textContent=layer.name||layer.id
  $('key-title').textContent='Keyframe '+from
  $('key-to').value=from
  $('key-to').max=doc.frames-1
  $('key-error').textContent=''
  $('timing').showModal()
  $('key-to').focus()
  $('key-to').select()
}
function applyTiming(action){
  const to=$('key-to').valueAsNumber
  const property=$('key-property').value
  const op=action==='delete'?{op:'unkey',frame}:{op:'retime',from:frame,to,copy:action==='copy'}
  if(property) op.property=property
  try{
    const result=edit(doc,[{...op,id:selected}])
    $('timing').close()
    commit(result,selected,action==='delete'?frame:to)
  }catch(error){$('key-error').textContent=error.message}
}
$('key-close').onclick=()=>$('timing').close()
for(const action of ['copy','move','delete']) $('key-'+action).onclick=()=>applyTiming(action)
$('key-to').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();applyTiming('move')}}

function cancelTimelineDrag(){
  if(!timelineDrag) return
  frame=timelineDrag.previous
  timelineDrag=null
  scrubbing=false
  refresh()
}
function markerFor(l,from,strip){
  const fixed=!!(candidate||l.locked)
  const marker=el('button',null,'marker'+(fixed?' fixed':''))
  marker.dataset.frame=from
  marker.style.left=percent(from)
  const {first,last}=layerRange(l,doc.frames)
  const outside=from<first || from>last
  marker.classList.toggle('outside',outside)
  marker.title=(l.name||l.id)+' · Frame '+from+(outside?' · Outside visible range':'')+(fixed?'':' · Click to edit, drag to move, Shift-drag to copy')
  marker.setAttribute('aria-label',marker.title)
  marker.onclick=e=>{if(e.detail===0) openKey(l,from)}
  marker.onpointerdown=e=>{
    if(e.button!==0 || !e.isPrimary || timelineDrag) return
    e.stopPropagation()
    pause()
    const width=strip.getBoundingClientRect().width
    timelineDrag={marker,doc,previous:frame,start:e.clientX,width,pointer:e.pointerId,copy:e.shiftKey,moved:false}
    marker.setPointerCapture(e.pointerId)
    frame=from
    scrubbing=true
    draw()
  }
  function move(e){
    const drag=timelineDrag
    if(drag?.marker!==marker || drag.pointer!==e.pointerId || fixed) return
    const delta=e.clientX-drag.start
    if(!drag.moved && Math.abs(delta)<3) return
    if(!drag.moved && drag.copy){
      const origin=el('b',null,'origin')
      origin.style.left=percent(from)
      strip.append(origin)
    }
    drag.moved=true
    frame=Math.min(doc.frames-1,Math.max(0,from+Math.round(delta/drag.width*(doc.frames-1))))
    marker.classList.add('dragging')
    marker.classList.toggle('start',frame<doc.frames/2)
    marker.dataset.hint=(drag.copy?'Copy ':'Move ')+frame
    marker.style.left=percent(frame)
    drag.next=null
    drag.error=null
    if(frame!==from) {
      try {drag.next=edit(doc,[{op:'retime',id:l.id,from,to:frame,copy:drag.copy}])}
      catch(error){drag.error=error.message}
    }
    marker.classList.toggle('invalid',!!drag.error)
    draw(drag.next||doc)
  }
  marker.onpointermove=move
  marker.onpointerup=e=>{
    if(timelineDrag?.marker!==marker || timelineDrag.pointer!==e.pointerId) return
    if(timelineDrag.doc!==doc) return cancelTimelineDrag()
    move(e)
    const {moved,next,error}=timelineDrag
    timelineDrag=null
    scrubbing=false
    if(!moved) return openKey(l,from)
    const to=frame
    frame=from
    if(error) notify(error)
    if(next) commit(next,l.id,to)
    else refresh()
  }
  marker.onlostpointercapture=marker.onpointercancel=()=>{
    if(timelineDrag?.marker===marker) cancelTimelineDrag()
  }
  return marker
}

function rangeBar(l,strip){
  const bar=el('div',null,'range-bar')
  const limits=shiftBounds(l,doc.frames)
  const movable=limits.min<0 || limits.max>0
  positionBar(bar,layerRange(l,doc.frames),doc.frames)
  bar.title='Frames '+bar.dataset.hint+(movable?' · Drag to move with all keys':' · Drag an edge to trim')
  if(l.locked || candidate || doc.frames===1){
    bar.classList.add('fixed')
    return bar
  }
  if(movable) bar.classList.add('movable')
  for(const edge of ['first','last']){
    const handle=el('span',null,'handle')
    handle.dataset.edge=edge
    handle.title='Drag to set '+edge+' frame'
    bar.append(handle)
  }
  bar.onpointerdown=e=>{
    const edge=e.target.dataset.edge
    if(e.button!==0 || !e.isPrimary || timelineDrag || (!edge && !movable)) return
    e.stopPropagation()
    pause()
    const rect=strip.getBoundingClientRect()
    const anchor=Math.round((e.clientX-rect.left)/rect.width*(doc.frames-1))
    const gesture=rangeGesture(l,doc.frames,edge,anchor)
    const markers=[...strip.querySelectorAll('.marker')]
    timelineDrag={bar,doc,previous:frame,pointer:e.pointerId,gesture,markers,start:e.clientX,width:rect.width}
    bar.setPointerCapture(e.pointerId)
    scrubbing=true
    bar.classList.add('adjusting')
    move(e)
  }
  function move(e){
    const drag=timelineDrag
    if(drag?.bar!==bar || drag.pointer!==e.pointerId) return
    const delta=Math.round((e.clientX-drag.start)/drag.width*(doc.frames-1))
    const result=drag.gesture(delta)
    frame=result.frame
    drag.next=null
    if(result.op) drag.next=edit(doc,[result.op])
    const visible=layerRange({span:result.span},doc.frames)
    positionBar(bar,visible,doc.frames)
    for(const marker of drag.markers){
      const at=Number(marker.dataset.frame)+result.offset
      marker.style.left=percent(at)
      marker.classList.toggle('outside',at<visible.first || at>visible.last)
    }
    draw(drag.next||doc)
  }
  bar.onpointermove=move
  bar.onpointerup=e=>{
    if(timelineDrag?.bar!==bar || timelineDrag.pointer!==e.pointerId) return
    if(timelineDrag.doc!==doc) return cancelTimelineDrag()
    move(e)
    const {next,previous}=timelineDrag
    timelineDrag=null
    scrubbing=false
    if(next){
      const destination=frame
      frame=previous
      commit(next,l.id,destination)
    }else select(l.id)
  }
  bar.onlostpointercapture=bar.onpointercancel=()=>{
    if(timelineDrag?.bar===bar) cancelTimelineDrag()
  }
  return bar
}

function percent(n){return n/Math.max(doc.frames-1,1)*100+'%'}
function frameAt(e,strip) {
  const rect=strip.getBoundingClientRect()
  return Math.min(doc.frames-1,Math.max(0,Math.round((e.clientX-rect.left)/rect.width*(doc.frames-1))))
}
function scrub(e,strip) {
  frame=frameAt(e,strip)
  draw()
}
function timeline(){
  const d=current()
  const scroll=$('tracks').scrollTop
  $('tracks').replaceChildren()
  $('frame-number').max=d.frames-1
  const all=new Set()
  jumpFrames=[]
  $('rate').textContent=d.fps+' fps'
  function lane(l,keys,audio=false){
    const row=el('div',null,l||audio?'lane':'lane ruler')
    const label=el('button',l?l.name||l.id:'Time',l?.id===selected?'active':'')
    label.onclick=()=>select(l?.id)
    const strip=el('div',null,'strip')
    if(audio){
      row.classList.add('sound-lane')
      label.textContent=d.audio.muted?'Audio · muted':'Audio'
      label.onclick=()=>$('sound').click()
      label.disabled=!!candidate
      const canvas=el('canvas')
      waveform(canvas,d,sample)
      strip.append(canvas)
    }else if(!l) for(let t=0;t<=4;t++) strip.append(el('span',Math.round((d.frames-1)*t/4)))
    const ruler=!l && !audio
    if(ruler){
      label.id='loop'
      label.title='Loop range · Shift-drag the ruler, I for In, O for Out, L for ±1s'
      label.setAttribute('aria-label','Loop range')
      label.replaceChildren(createElement(Repeat),'Loop')
      label.onclick=()=>loop.run(range?'clear':'all')
      const region=el('div',null,'loop-region')
      region.id='loop-region'
      strip.prepend(region)
    }
    if(ruler) for(const guide of d.guides??[]){
      const pin=el('button',null,'guide-pin')
      pin.title=guide.label+' · '+guide.frame
      pin.style.left=percent(guide.frame)
      pin.onpointerdown=e=>e.stopPropagation()
      pin.onclick=()=>seek(guide.frame)
      strip.append(pin)
    }
    if(l){
      row.dataset.id=l.id
      if(keys.length) row.classList.add('animated')
      if(l.id===selected) row.classList.add('current')
      if(l.hidden) row.classList.add('hidden-layer')
      strip.append(rangeBar(l,strip))
    }
    for(const key of keys){
      all.add(key)
      strip.append(markerFor(l,key,strip))
    }
    strip.append(el('i'))
    let anchor
    function moveHead(e){
      scrub(e,strip)
      if(anchor!==undefined){
        range={first:Math.min(anchor,frame),last:Math.max(anchor,frame)}
        showLoop()
      }
    }
    strip.onpointerdown=e=>{
      if(e.button!==0 || timelineDrag || !e.isPrimary) return
      pause()
      scrubbing=true
      strip.setPointerCapture(e.pointerId)
      if(ruler && e.shiftKey) anchor=frameAt(e,strip)
      moveHead(e)
    }
    strip.onpointermove=e=>{if(strip.hasPointerCapture(e.pointerId)) moveHead(e)}
    strip.onlostpointercapture=()=>{anchor=undefined;scrubbing=false;draw();inspector()}
    row.append(label,strip);$('tracks').append(row)
  }
  lane(null,[])
  showLoop()
  if(d.audio) lane(null,[],true)
  for(const l of listedLayers(d).toReversed()){
    const keys=new Set(Object.values(l.tracks||{}).flat().map(k=>k.frame))
    if(l.type==='group' || filtering() || keys.size || l.span || l.entrance || l.draw || l.id===selected) {
      const ordered=[...keys].sort((a,b)=>a-b)
      if(l.id===selected) jumpFrames=ordered
      lane(l,ordered)
    }
  }
  if(!jumpFrames.length) jumpFrames=[...all].sort((a,b)=>a-b)
  const tracks=$('tracks')
  tracks.scrollTop=scroll
  if(tracks.dataset.selected!==String(selected)){
    tracks.dataset.selected=String(selected)
    const active=tracks.querySelector('.current')
    if(active){
      const rect=active.getBoundingClientRect(),area=tracks.getBoundingClientRect()
      if(rect.bottom>area.bottom) tracks.scrollTop+=rect.bottom-area.bottom
      else if(rect.top<area.top+29) tracks.scrollTop-=area.top+29-rect.top
    }
  }
}
let playbackId
function pause(){
  transport.stop()
  cancelAnimationFrame(playbackId)
  play=false
  $('play').replaceChildren(createElement(Play))
}
$('play').onclick=()=>{
  if(play){pause();draw();inspector();return}
  play=true
  $('play').replaceChildren(createElement(Pause))
  const advance=transport.play(current(),frame,range??undefined)
  function tick(){
    if(!play) return
    frame=advance()
    draw()
    playbackId=requestAnimationFrame(tick)
  }
  playbackId=requestAnimationFrame(tick)
}
$('restart').onclick=()=>{frame=range?.first??0;refresh()}
$('next').onclick=()=>{frame=(frame+1)%doc.frames;refresh()}
function refresh(){
  pause()
  $('dimensions').textContent=doc.width+' × '+doc.height+' px'
  $('title').textContent=doc.title+(dirty?' •':'')
  $('review').hidden=!candidate
  const colors=!!(candidate && reviewScope?.palette)
  $('changes').classList.toggle('paint-edits',colors)
  $('changes').inert=colors && comparing
  $('review-label').textContent=colors?'Original / proposed ('+$('changes').childElementCount+')':'Proposal preview'
  $('sheet-review').textContent=colors?'Swatches':'Frames'
  if(!candidate){
    reviewPatch=null
    $('changes').replaceChildren()
  }
  $('mask-review').hidden=!candidate || !reviewScope?.mask
  $('path-review').hidden=!candidate || typeof reviewScope!=='string' || !candidate.layers.some(l=>l.id===reviewScope && l.type==='path')
  $('sound').disabled=!!candidate
  $('wave-export').hidden=!doc.audio
  $('captions').disabled=!!candidate
  $('reframe').disabled=!!candidate
  $('guides').disabled=!!candidate
  $('pace').disabled=!!candidate
  $('roll').disabled=!!candidate
  $('adjust-roll').hidden=!candidate || reviewPatch?.ops.length!==1 || reviewPatch.ops[0].op!=='roll'
  $('adjust-timing').hidden=!candidate || !reviewScope?.timing
  $('adjust-layout').hidden=!candidate || !reviewScope?.layout
  $('word-review').hidden=!candidate || !Array.isArray(reviewScope)
  for(const tag of [$('left'),$('right'),document.querySelector('header')]) tag.inert=!!candidate
  $('exports').hidden=true
  layers();inspector();timeline();size()
}
function accept(next,id=selected,at=frame){
  candidate=null
  comparing=false
  commit(next,id,at)
  if(frame!==at) frame=at
  refresh()
}
function acceptArtwork(next,id,at){
  search.write()
  if(next.layers.find(l=>l.id===id)?.type==='group') folded.add(id)
  accept(next,id,at)
}
const pickEdits=proposalPicker({sample,source,trackName,download,transport,getLoop,
  setLoop:next=>{range=next;showLoop()},apply:(next,at)=>accept(next,selected,at)})
$('pick-open').onclick=()=>{
  pause()
  pickEdits(doc,reviewPatch,reviewScope,frame)
}
const openSound=audioEditor({sample,source,transport,download,apply:(next,at)=>accept(next,selected,at),cancel:()=>draw()})
$('sound').onclick=()=>{
  if(candidate) return
  pause()
  openSound(doc,frame)
}
$('wave-loop').onclick=()=>{
  if(!range) return
  const {first,last}=range
  try{download(wavBlob(renderWave(doc,sample,first,last)),'-'+first+'-'+last+'.wav')}
  catch(error){notify(error.message)}
}
$('wave-export').onclick=()=>{
  try{download(wavBlob(renderWave(doc,sample)),'.wav')}
  catch(error){notify(error.message)}
}
const openCaptions=captionEditor({sample,source,transport,download,apply:(result,at,translate)=>{
  acceptArtwork(result.doc,result.id,at)
  if(translate) openExchange(result.members)
}})
$('captions').onclick=()=>{
  if(candidate) return
  pause()
  openCaptions(doc,selected,frame)
}
const openTemplate=templateEditor({sample,source,download,apply:(next,at)=>accept(next,selected,at),cancel:()=>draw()})
$('templates').onclick=()=>{
  if(candidate) return
  pause()
  openTemplate(doc,frame,selected)
}
const openReframe=reframeEditor({sample,source,download,apply:(next,at)=>accept(next,selected,at)})
$('reframe').onclick=()=>{
  if(candidate) return
  pause()
  openReframe(doc,frame)
}
const openGuides=guideEditor({sample,source,transport,apply:(next,at)=>accept(next,selected,at)})
$('guides').onclick=()=>{
  if(candidate) return
  pause()
  openGuides(doc,frame)
}
function markFrame(){
  if(doc.guides?.some(g=>g.frame===frame)) return notify('There is already a guide here.')
  try{
    commit(setGuides(doc,addGuides(doc.guides??[],[frame])),selected,frame,play)
    notify('Marked frame '+frame)
  }catch(error){notify(error.message)}
}
const openRoll=rollEditor({sample,source,transport,notify,download,accept:(next,at,ids)=>{
  const id=ids.includes(selected)?selected:ids[0]
  if(filtering() && !listed(next.layers.find(l=>l.id===id))) search.write()
  const owner=parents(next.layers).get(id)
  if(owner) folded.delete(owner.id)
  accept(next,id,at)
}})
$('roll').onclick=()=>{pause();draw();inspector();openRoll(doc,frame)}
$('adjust-roll').onclick=()=>{pause();openRoll(doc,frame,reviewPatch.ops[0])}
const openPace=paceEditor({sample,source,transport,download,accept:(next,at)=>accept(next,selected,at)})
$('pace').onclick=()=>{pause();openPace(doc,frame)}
$('adjust-timing').onclick=()=>{pause();openPace(doc,frame,reviewScope,paceOp)}
const openInsert=insertion({sample,source,accept:acceptArtwork,cancel:()=>draw()})
$('insert').onclick=()=>{pause();$('insert-file').click()}
$('insert-file').onchange=async e=>{
  const file=e.target.files[0]
  e.target.value=''
  if(!file || candidate) return
  const snapshot=doc
  try{
    if(file.size>maxDocument) throw Error('Maximum document size is 16 MiB')
    const project=await checkPixels(validate(JSON.parse(await file.text())))
    if(snapshot===doc && !candidate && !document.querySelector('dialog[open]')){
      pause()
      openInsert(doc,project,frame)
    }
  }catch(error){notify(error.message)}
}
$('extract').onclick=()=>{
  try{
    const project=extract(doc,selected)
    download(new Blob([JSON.stringify(project,null,2)],{type:'application/json'}),'.genesis.json',project.title)
  }catch(error){notify(error.message)}
}
const openArrange=arranger({sample,source,download,groupId:()=>freeId('group'),
  accept:(next,id,at)=>{
    if(next.layers.find(l=>l.id===id)?.type==='group'){
      search.write()
      folded.add(id)
    }
    accept(next,id,at)
  }
})
$('arrange').onclick=()=>{
  pause()
  const layer=find()
  openArrange(doc,frame,search.read(),layer && freeLayers(doc).includes(layer) && shareable(layer) && listed(layer)?[selected]:[])
}
$('adjust-layout').onclick=()=>{pause();openArrange(doc,frame,{},layoutOp.ids,layoutOp)}
const openGradient=gradientEditor({sample,source,accept})
const openPath=pathEditor({sample,source,accept})
$('add-path').onclick=()=>{pause();openPath(doc,frame,freeId('path'))}
$('mask-review').onclick=()=>{pause();openPath(candidate,frame,reviewScope.mask,true,true)}
$('path-review').onclick=()=>{pause();openPath(candidate,frame,reviewScope,true)}
const openWording=wording({sample,source,download,commit:accept})
$('word-review').onclick=()=>{
  pause()
  openWording(doc,frame,candidate,reviewScope)
}
$('edit-text').onclick=()=>{
  pause()
  openWording(doc,frame)
}
let exchange
const picker=layerPicker(prepareBrief)
function chooseText(){
  const list=$('text-layers')
  list.replaceChildren()
  const layers=visibleLayers(doc).filter(editableText).toReversed()
  for(const layer of layers){
    const row=el('label')
    const box=el('input')
    box.type='checkbox'
    box.value=layer.id
    box.setAttribute('aria-label',layer.id)
    row.title=layer.id+' · '+layer.text
    row.append(box,el('b',layer.id),el('span',layer.text))
    list.append(row)
  }
  $('scope').querySelector('option[value=text]').disabled=!layers.length
}
$('text-layers').onchange=prepareBrief
for(const id of ['text-all','text-none']) $(id).onclick=()=>{
  for(const box of $('text-layers').querySelectorAll('input')) box.checked=id==='text-all'
  prepareBrief()
}
$('agent').onclick=()=>openExchange()
function openExchange(textIds){
  pause()
  inspector()
  const layer=find()
  const controller=layer?.type==='group'
  const scoped=!!layer && !layer.locked && layer.type!=='group'
  $('scope').querySelector('option[value=group]').disabled=!controller
  $('scope').querySelector('option[value=mask]').disabled=!layer?.mask || layer.hidden || layer.locked || !!parents(doc.layers).get(selected)?.hidden
  $('scope').firstElementChild.disabled=!scoped
  const eligible=visibleLayers(doc).some(shareable)
  $('scope').querySelector('option[value=many]').disabled=!eligible && !filtering()
  $('scope').querySelector('option[value=timing]').disabled=!timingChoices(doc).length
  $('scope').querySelector('option[value=layout]').disabled=!freeLayers(doc).some(shareable)
  $('scope').querySelector('option[value=palette]').disabled=!visibleLayers(doc).some(paintable)
  $('scope').value=controller?'group':filtering()?'many':scoped?'one':'all'
  chooseText()
  if(textIds){
    $('scope').value='text'
    for(const box of $('text-layers').querySelectorAll('input')) box.checked=textIds.includes(box.value)
  }
  $('exchange').showModal()
  chooseScope()
}
function active(request){
  return request===exchange && request.snapshot===doc && $('exchange').open
}
$('scope').onchange=chooseScope
function chooseScope(){
  const mode=$('scope').value
  if(mode==='timing') picker.reset(timingChoices(doc),search.read(),false,[],true)
  else if(mode==='many' || mode==='palette' || mode==='layout') picker.reset(mode==='layout'?freeLayers(doc):visibleLayers(doc),search.read(),mode==='palette')
  else picker.reset()
  prepareBrief()
}
async function prepareBrief(){
  // A slow digest for the entire project must never appear in a later
  // single-layer exchange, even if the person switched scope twice.
  const mode=$('scope').value
  const ids=Array.from($('text-layers').querySelectorAll('input:checked'),box=>box.value)
  $('group-scope').hidden=mode!=='group' && mode!=='mask'
  if(mode==='mask') $('group-scope').textContent='Share only the local mask outline and its keys for '+selected+', with frame count and rate. Model previews show a silhouette. You see the artwork here.'
  if(mode==='group') $('group-scope').textContent='Share the controller for '+selected+'. Previews reveal all '+find().members.length+' members on gray. Only group motion and timing can change.'
  $('text-options').hidden=mode!=='text'
  const chosen=mode==='timing' || mode==='many' || mode==='palette' || mode==='layout'
  $('share-options').hidden=!chosen
  $('share-pace').hidden=mode!=='timing'
  $('share-description').textContent=mode==='timing'?
    'Share IDs and timing events. A group includes all its members in timing edits and visual previews. The project length stays fixed.'+
      (sharedGuides(doc).length?' Includes '+sharedGuides(doc).length+' checked guides with labels.':''):mode==='layout'?
    'Share IDs, types, starting transforms and timing. Previews show the chosen artwork. Only a shared move and scale are allowed.':mode==='palette'?
    'Share IDs and colors, including gradient stops. Model previews show swatches. Stop positions and opacity stay fixed.':
    'Checked layers share their properties and keys. Previews show them together on gray.'
  $('text-count').textContent=ids.length+' selected'
  const picked=picker.ids()
  const only={all:undefined,mask:{mask:selected},group:{group:selected},text:ids,many:{layers:picked},timing:{timing:picked},layout:{layout:picked},palette:{palette:picked},one:selected}[mode]
  const request=exchange={snapshot:doc,only}
  const controls=['share-pace','copy','save-brief','sheet-model','example','preview','import-reply']
  for(const id of controls) $(id).disabled=true
  $('brief').value=''
  $('brief-size').textContent=''
  $('proposal').value=''
  $('error').textContent=''
  try{
    if(mode==='one' && !request.only) throw Error('Select an unlocked layer')
    if(mode==='text' && !ids.length || chosen && !picked.length) return
    const info=await brief(request.snapshot,request.only)
    if(!active(request)) return
    $('brief').value=JSON.stringify(info,null,2)
    const size=new Blob([$('brief').value]).size
    $('brief-size').textContent=(size/1024).toFixed(1)+' KiB'
    for(const id of controls) $(id).disabled=false
  }catch(error){
    if(active(request)) $('error').textContent=error.message
  }
}
$('share-pace').onclick=()=>{
  if(!active(exchange) || !exchange.only?.timing) return
  const {only}=exchange
  $('exchange').close()
  openPace(doc,frame,only)
}
$('exchange').onclose=()=>{
  if(!$('exchange').open){
    exchange=null
    picker.reset()
    $('text-layers').replaceChildren()
    $('brief').value=''
    $('proposal').value=''
  }
}
$('close').onclick=()=>$('exchange').close()
$('save-brief').onclick=()=>{
  if(!active(exchange) || !$('brief').value) return
  download(new Blob([$('brief').value],{type:'application/json'}),'.brief.json','Genesis')
}
$('copy').onclick=async()=>{
  try{await navigator.clipboard.writeText($('brief').value);$('copy').textContent='Copied'}
  catch{$('brief').select();$('error').textContent='Copy the selected brief with your keyboard.'}
  setTimeout(()=>$('copy').textContent='Copy brief',1400)
}
$('example').onclick=()=>{
  if(Array.isArray(exchange.only)){
    const {base,document:part}=JSON.parse($('brief').value)
    const ops=part.layers.slice(0,2).map(({id,text})=>{
      const value=text.split('\n').map(line=>line===line.toUpperCase()?line.toLowerCase():line.toUpperCase()).join('\n')
      return {op:'set',id,values:{text:value.length<=512?value:text}}
    })
    $('proposal').value=JSON.stringify({base,ops},null,2)
    return
  }
  if(exchange.only?.mask || exchange.only?.timing || exchange.only?.group || exchange.only?.palette || exchange.only?.layout){
    const {exampleReply}=JSON.parse($('brief').value)
    $('proposal').value=JSON.stringify(exampleReply,null,2)
    return
  }
  if(exchange.only?.layers){
    const {base,document:part}=JSON.parse($('brief').value)
    const ops=part.layers.slice(0,2).map(l=>({op:'set',id:l.id,
      values:l.type==='image'?transform(l,{opacity:0.5}):
        recolor(l,{[Object.keys(paints(l)).at(-1)??'fill']:'#59dbc6'})}))
    $('proposal').value=JSON.stringify({base,ops},null,2)
    return
  }
  const target=exchange.only?find():doc.layers.find(l=>shareable(l) && l.fill!=='none')
  const op=target?{op:'set',id:target.id,values:target.type==='image'?transform(target,{opacity:target.opacity===0.5?1:0.5}):
    recolor(target,{[target.fill?.stops?'fill:0':'fill']:target.fill==='#6954ef'?'#ff541d':'#6954ef'})}:
    {op:'add',layer:{id:'accent',type:'ellipse',x:doc.width/2,y:doc.height/2,width:200,height:200,fill:'#6954ef'}}
  $('proposal').value=JSON.stringify({base:JSON.parse($('brief').value).base,ops:[op]},null,2)
}
$('import-reply').onclick=()=>$('reply-file').click()
$('reply-file').onchange=async e=>{
  const file=e.target.files[0]
  e.target.value=''
  if(!file) return
  const request=exchange
  $('proposal').value=''
  $('error').textContent=''
  try {
    if(file.size>4194304) throw Error('Proposal too large')
    const raw=await file.text()
    const patch=JSON.parse(raw)
    await propose(request.snapshot,patch,request.only,sample)
    if(!active(request)) return
    $('proposal').value=JSON.stringify(patch,null,2)
  }catch(error){
    if(active(request)) $('error').textContent=error.message+' Check the selected layer and document revision.'
  }
}
$('preview').onclick=async()=>{
  const request=exchange
  try{
    const raw=$('proposal').value.trim().replace(/^```(?:json)?\s*/,'').replace(/\s*```$/,'')
    if(raw.length>4194304) throw Error('Proposal too large')
    const patch=JSON.parse(raw)
    const {only,snapshot}=request
    const result=await propose(snapshot,patch,only,sample)
    if(!active(request)) return
    const summary=patch.ops.map(op=>{
      if(op.op==='pace') return 'Retime '+only.timing.join(', ')+' · '+(op.markers.map(([x,y])=>x+' → '+y).join(' · ')||'No change')
      if(op.op==='layout') return 'Move '+op.ids.join(', ')+' by ('+(op.dx??0)+', '+(op.dy??0)+') · Scale '+Number(((op.scale??1)*100).toFixed(4))+'% about ['+(op.pivot??[0,0]).join(', ')+']'
      if(op.op==='point') return op.id+' point '+(op.index+1)+' → '+JSON.stringify(op.value)
      if(op.op==='roll') return 'Roll '+op.from+' → '+op.to+' · '+op.outgoing.join(', ')+' → '+op.incoming.join(', ')
      if(op.op==='split') return 'Split '+op.id+' at '+op.frame+' → '+op.newId
      if(op.op==='shift') return 'Shift '+op.id+' by '+op.by+' frames'
      if(op.op==='key') return 'Key '+op.id+'.'+trackName(op.property)+' at '+op.frame+' → '+JSON.stringify(op.value)+(op.ease?' ('+op.ease+')':'')
      if(op.op==='retime') return (op.copy?'Copy ':'Move ')+op.id+'.'+(op.property?trackName(op.property):'all keys')+' '+op.from+' → '+op.to
      if(op.op==='unkey') return 'Delete '+op.id+'.'+(op.property?trackName(op.property):'all keys')+' at '+op.frame
      if(op.op==='add') return 'Add '+op.layer.id+' ('+op.layer.type+')'
      if(op.op==='remove') return 'Remove '+op.id
      if(op.op==='order') return 'Move '+op.id+' to '+op.index
      const before=doc.layers.find(l=>l.id===op.id)
      return Object.entries(op.values).map(([key,value])=>op.id+'.'+key+'  '+JSON.stringify(before?.[key]??'default')+' → '+JSON.stringify(value)).join(' · ')
    }).join(' · ')
    if(only?.palette){
      $('changes').replaceChildren()
      colorReview($('changes'),snapshot,patch.ops,(id,property,color)=>{
        if(!candidate || comparing) return
        const layer=candidate.layers.find(l=>l.id===id)
        candidate=edit(candidate,[{op:'set',id,values:recolor(layer,{[property]:color})}])
        reviewPatch.ops.find(op=>op.id===id).values[property]=color
        draw()
        inspector()
      })
    }else $('changes').textContent=summary
    paceOp=only?.timing?patch.ops[0]:null
    layoutOp=only?.layout?patch.ops[0]:null
    reviewPatch=patch
    reviewScope=only
    candidate=result
    comparing=false
    $('compare').textContent='Show original'
    $('exchange').close()
    refresh()
  }catch(error){if(active(request)) $('error').textContent=error.message}
}
$('compare').onclick=()=>{
  comparing=!comparing
  $('compare').textContent=comparing?'Show proposal':'Show original'
  refresh()
}
$('reject').onclick=()=>{candidate=null;comparing=false;refresh()}
$('accept').onclick=()=>accept(candidate)
document.onkeydown=e=>{
  if(timelineDrag) {
    if(e.key==='Escape') cancelTimelineDrag()
    e.preventDefault()
    return
  }
  if(document.querySelector('dialog[open]') || e.target.matches('input,textarea,select') || drag) return
  if(e.target.matches('.marker,#edit-keys') && ['Enter','Space'].includes(e.code)) return
  if(!scrubbing && loop.shortcut(e)) return
  if(e.key==='[' || e.key===']') {
    e.preventDefault()
    $(e.key==='['?'prev-key':'next-key').click()
    return
  }
  if(e.code==='Space'){e.preventDefault();$('play').click();return}
  if(candidate){if(e.key==='Escape') $('reject').click();return}
  if((e.code==='KeyS' || e.code==='KeyR') && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey){
    e.preventDefault()
    if(!e.repeat) $(e.code==='KeyS'?'split':'roll').click()
    return
  }
  if(e.code==='KeyM' && !e.metaKey && !e.ctrlKey && !e.altKey){
    e.preventDefault()
    if(!e.repeat) markFrame()
    return
  }
  if(e.key==='/' && !e.metaKey && !e.ctrlKey && !e.altKey){
    e.preventDefault()
    $('layer-search').focus()
    $('layer-search').select()
    return
  }
  if(e.key==='Escape' && search.active()){search.clear();return}
  if(e.metaKey || e.ctrlKey) {
    const command={z:e.shiftKey?'redo':'undo',y:'redo',s:'save',o:'open',d:'duplicate'}[e.key.toLowerCase()]
    if(command){e.preventDefault();$(command).click()}
  }else if(e.key==='Delete') $('remove').click()
  else if(e.key==='ArrowRight') $('next').click()
  else if(e.key==='ArrowLeft'){frame=Math.max(0,frame-1);refresh()}
}
refresh()
