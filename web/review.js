import {feedbackPanel} from './feedback.js'
import {loopControls,shadeLoop} from './loop.js'
import {waveform} from './sound.js'
import {createElement,Play,Pause,Volume2,VolumeX} from 'lucide'
import {reviewProposal} from '../src/review.js'
import {inlineSvg} from '../src/render.js'
import {color,paints} from '../src/paint.js'

function node(tag,text){
  const el=document.createElement(tag)
  if(text!==undefined) el.textContent=text
  return el
}
function describe(value){
  if(value===undefined) return 'Default'
  if(value?.stops) return value.type+' · '+value.stops.length+' stops'
  if(value?.points) return value.points.length+' points'+(value.invert?' · inverted':'')
  if(Array.isArray(value) && value.length>6) return value.length+' entries'
  if(typeof value==='string') return value.replaceAll('\n',' / ')
  const text=JSON.stringify(value)
  return text.length>52?text.slice(0,50)+'…':text
}
function summary(row,layer,palette){
  const {kind,edits,property}=row,op=edits[0].operation
  if(kind==='field'){
    const before=palette?paints(layer)[property]:layer?.[property]
    const after=edits[0].value
    return [before,after].map(describe).join(' → ')
  }
  if(kind==='track') return edits.length+' key edit'+(edits.length===1?'':'s')+' · '+row.frames.length+' frame'+(row.frames.length===1?'':'s')
  if(kind==='layout') return op.ids.length+' layers · '+(op.dx??0)+', '+(op.dy??0)+' px · '+((op.scale??1)*100)+'%'
  if(kind==='pace') return op.markers.map(([a,b])=>a+' → '+b).join(' · ') || 'No markers'
  if(kind==='point') return 'Point '+(op.index+1)+' → '+describe(op.value)
  if(kind==='roll') return 'Cut '+op.from+' → '+op.to+' · '+op.outgoing.join(', ')+' → '+op.incoming.join(', ')
  if(kind==='split') return 'Frame '+op.frame+' starts '+op.newId
  if(kind==='shift') return op.by+' frames'
  if(kind==='retime') return (op.copy?'Copy':'Move')+' all keys · '+op.from+' → '+op.to
  if(kind==='unkey') return 'All keys at frame '+op.frame
  if(kind==='order') return 'Stack position '+(op.index+1)
  return op.layer?.type??layer?.type??op.id
}

export function proposalPicker({sample,source,trackName,download,apply,transport,getLoop,setLoop}){
  const $=id=>document.getElementById('pick-'+id)
  const dialog=$('dialog'),list=$('list'),board=$('board'),divider=$('divider')
  const time=$('time'),at=$('at'),player=$('play'),note=$('note')
  const track=$('track'),listen=$('listen')
  let session,raf,drag
  const notes=feedbackPanel({sample,download,getLoop,pause,seek,compare,read:()=>session,restore:numbers=>{
    const keep=new Set(numbers)
    for(const box of list.querySelectorAll('input')) box.checked=keep.has(Number(box.value))
    update()
  }})
  const percent=n=>100*n/Math.max(1,session.doc.frames-1)+'%'
  const loop=loopControls($('loop-controls'),()=>({
    doc:session.revised?.doc??session.result?.doc??session.doc,frame:session.frame,range:getLoop()
  }),(next,at)=>{
    pause()
    setLoop(next)
    showLoop()
    if(at!==undefined) draw(at)
  })
  function showLoop(){
    loop.show()
    $('loop').setAttribute('aria-pressed',!!getLoop())
    shadeLoop($('region'),session.doc,getLoop())
    notes.head()
  }
  $('loop').onclick=()=>loop.run(getLoop()?'clear':'all')
  function soundIcon(){
    listen.setAttribute('aria-pressed',session.sound)
    listen.replaceChildren(createElement(session.sound?Volume2:VolumeX))
  }
  listen.onclick=()=>{
    const playing=!!raf
    pause()
    session.sound=!session.sound
    soundIcon()
    if(playing) player.click()
  }
  track.onpointerdown=e=>{
    if(e.button!==0 || !e.isPrimary) return
    track.setPointerCapture(e.pointerId)
    track.onpointermove(e)
  }
  track.onpointermove=e=>{
    if(!track.hasPointerCapture(e.pointerId)) return
    const {left,width}=track.getBoundingClientRect()
    seek((e.clientX-left)/width*(session.doc.frames-1))
  }
  dialog.onkeydown=e=>{
    if(e.target.matches('input,textarea,select')) return
    if(loop.shortcut(e)) return
    if(e.code==='Space' && !e.target.matches('button,summary')){
      e.preventDefault()
      if(!e.repeat) player.click()
    }
  }
  function pause(){
    if(!raf) return
    transport.stop()
    cancelAnimationFrame(raf)
    raf=null
    player.replaceChildren(createElement(Play))
    player.setAttribute('aria-label','Play comparison')
  }
  function close(){
    pause()
    notes.close()
    session=drag=null
    $('wave').width=1
    $('events').replaceChildren()
    for(const panel of [list,$('before'),$('after')]) panel.replaceChildren()
    dialog.close()
  }
  $('close').onclick=close
  $('cancel').onclick=()=>session.revised?notes.back():close()
  dialog.oncancel=e=>{e.preventDefault();$('cancel').click()}

  // Each half has its own opaque matte. Otherwise transparency on the
  // right would let the original artwork show through the selected edits.
  function split(value){
    const percent=Math.min(100,Math.max(0,Math.round(value)))
    divider.setAttribute('aria-valuenow',percent)
    board.style.setProperty('--split',percent+'%')
  }
  function move(e){
    if(e.pointerId!==drag) return
    const bounds=board.getBoundingClientRect()
    split((e.clientX-bounds.left)*100/bounds.width)
  }
  board.onpointerdown=e=>{
    if(board.dataset.mode!=='wipe' || e.button!==0 || drag!=null) return
    e.preventDefault()
    drag=e.pointerId
    board.setPointerCapture(drag)
    move(e)
  }
  board.onpointermove=move
  board.onlostpointercapture=e=>{if(drag===e.pointerId) drag=null}
  divider.onkeydown=e=>{
    const value=Number(divider.getAttribute('aria-valuenow'))
    const change={ArrowLeft:value-1,ArrowRight:value+1,Home:0,End:100}
    if(Object.hasOwn(change,e.key)){e.preventDefault();split(change[e.key])}
  }
  const hints={
    wipe:'Original on the left · Drag to reveal the selection on the right',
    difference:'Matching colors appear black · Compared over the preview background',
    original:'Original composition',selected:'Selected edits in the full composition'
  }
  const revisedHints={...hints,wipe:'Reviewed proposal on the left · Revision on the right',
    original:'Reviewed proposal',selected:'Complete revision against the original project'}
  function markFrames(frames){
    session.frames=[...new Set(frames)].sort((a,b)=>a-b)
    $('events').replaceChildren(...session.frames.map(frame=>{
      const tick=node('span')
      tick.style.left=percent(frame)
      tick.title='Edit at frame '+frame
      return tick
    }))
  }
  function compare(revised){
    pause()
    session.revised=revised
    if(session.checkedFrames) markFrames([...session.checkedFrames,...(revised?.frames??[])])
    $('title').textContent=revised?'Compare revision':'Review edits'
    $('cancel').textContent=revised?'Notes':'Back'
    $('apply').textContent=revised?'Apply revision':'Apply selected'
    $('modes').querySelector('[data-mode=original]').textContent=revised?'Reviewed':'Original'
    $('modes').querySelector('[data-mode=selected]').textContent=revised?'Revision':'Selection'
    divider.setAttribute('aria-label',revised?'Reviewed on left, revision on right':'Original on left, selection on right')
    note.textContent=revised?'Applies the full revision in one undo step. Check all revised operations.':
      'Applies in one undo step. Back keeps the full proposal.'
    split(50)
    mode('wipe')
    draw(session.frame)
  }
  function mode(name){
    board.dataset.mode=name
    $('hint').textContent=(session.revised?revisedHints:hints)[name]
    for(const button of $('modes').children) button.setAttribute('aria-pressed',button.dataset.mode===name)
  }
  for(const button of $('modes').children) button.onclick=()=>mode(button.dataset.mode)

  function draw(n){
    const {doc,result,frames,revised}=session
    const frame=Math.min(doc.frames-1,Math.max(0,Math.round(n)||0))
    time.value=at.value=session.frame=frame
    $('head').style.left=percent(frame)
    notes.head()
    $('prev').disabled=!frames.some(f=>f<frame)
    $('next').disabled=!frames.some(f=>f>frame)
    if(!result) return
    $('before').innerHTML=inlineSvg(revised?result.doc:doc,frame,sample,source)
    $('after').innerHTML=inlineSvg((revised??result).doc,frame,sample,source)
  }
  function seek(n){pause();draw(n)}
  time.oninput=at.onchange=e=>seek(e.target.valueAsNumber)
  at.onkeydown=e=>{if(e.key==='Enter') at.blur()}
  $('prev').onclick=()=>seek(session.frames.findLast(n=>n<session.frame))
  $('next').onclick=()=>seek(session.frames.find(n=>n>session.frame))
  player.onclick=()=>{
    if(raf) return pause()
    const {doc,frame,sound}=session
    const advance=transport.play(sound?doc:{...doc,audio:undefined},frame,getLoop()??undefined)
    function tick(){
      const n=advance()
      if(session.frame!==n) draw(n)
      raf=requestAnimationFrame(tick)
    }
    player.replaceChildren(createElement(Pause))
    player.setAttribute('aria-label','Pause comparison')
    raf=requestAnimationFrame(tick)
  }

  function showItem(row,doc,scope){
    const {number,id,property,kind,edits,frames}=row
    const layer=doc.layers.find(l=>l.id===id)
    const name=property==='tracks'?'Replace all tracks':property?trackName(property):kind
    const card=node('div'),label=node('label'),box=node('input'),text=node('div')
    box.type='checkbox'
    box.value=number
    box.checked=true
    const title=(id?id+' · ':'')+name+(kind==='track'?' track':'')
    box.setAttribute('aria-label',title)
    const heading=node('b',title),info=node('small',summary(row,layer,scope?.palette))
    heading.title=title
    info.title=info.textContent
    text.append(heading,info)
    label.append(box,text)
    if(kind==='field' && color(edits[0].value)){
      const dot=node('i')
      dot.style.backgroundColor=edits[0].value
      label.append(dot)
    }
    const details=node('details'),link=node('summary','Edit '+number)
    details.append(link)
    details.ontoggle=()=>{
      if(!details.open || details.children.length>1) return
      details.append(node('pre',JSON.stringify(edits,null,2)))
    }
    card.append(label,details)
    if(frames.length){
      const jump=node('button','Frame '+frames[0])
      jump.title='Go to the next frame in this edit'
      jump.onclick=()=>{
        const n=Number(jump.dataset.frame??frames[0])
        seek(n)
        jump.dataset.frame=frames.find(f=>f>n)??frames[0]
        jump.textContent='Frame '+jump.dataset.frame
      }
      card.append(jump)
    }
    list.append(card)
  }

  function display(result,message='',error=false){
    session.result=result
    notes.select()
    $('apply').disabled=!!message
    $('save').disabled=!!message
    player.disabled=!result || session.doc.frames===1
    board.style.visibility=result?'visible':'hidden'
    note.classList.toggle('invalid',error)
    note.textContent=message || 'Applies in one undo step. Back keeps the full proposal.'
    draw(session.frame)
  }
  async function update(){
    pause()
    const live=session,request=++live.request
    const keep=Array.from(list.querySelectorAll('input:checked'),b=>Number(b.value))
    live.keep=keep
    const {items}=live.review
    const chosen=new Set(keep)
    live.checkedFrames=items.filter(r=>chosen.has(r.number)).flatMap(r=>r.frames)
    markFrames(live.checkedFrames)
    $('count').textContent=keep.length+' of '+items.length+' selected'
    $('all').disabled=keep.length===items.length
    $('none').disabled=!keep.length
    if(!keep.length) return display({doc:live.doc},'Choose at least one edit.')
    if(keep.length===items.length) return display({doc:live.review.full,patch:live.patch})
    display(null,'Checking selection…')
    try{
      const result=await live.review.select(keep)
      if(session===live && request===live.request) display(result)
    }catch(error){
      if(session===live && request===live.request)
        display(null,'These edits need a different selection. '+error.message,true)
    }
  }
  list.onchange=update
  for(const id of ['all','none']) $(id).onclick=()=>{
    for(const box of list.querySelectorAll('input')) box.checked=id==='all'
    update()
  }
  $('save').onclick=()=>{
    const data=new Blob([JSON.stringify((session.revised??session.result).patch)],{type:'application/json'})
    if(data.size>4194304){
      note.textContent='This proposal exceeds 4 MiB. Save fewer edits together.'
      return
    }
    download(data,session.revised?'-revision.proposal.json':'-selection.proposal.json')
  }
  $('apply').onclick=()=>{
    const {result,frame,revised}=session
    close()
    apply((revised??result).doc,frame)
  }
  return async(doc,patch,scope,frame)=>{
    const live=session={doc,patch,scope,frame,frames:[],request:0}
    live.sound=!!(doc.audio && !doc.audio.muted && doc.audio.gain)
    listen.hidden=!live.sound
    soundIcon()
    $('wave').hidden=!doc.audio
    if(doc.audio) waveform($('wave'),doc,sample)
    showLoop()
    $('name').textContent=doc.title
    at.max=time.max=doc.frames-1
    board.classList.toggle('transparent',!!doc.transparent)
    compare(null)
    $('all').disabled=$('none').disabled=true
    $('count').textContent='Edits'
    display(null,'Checking proposal…')
    board.style.setProperty('--ratio',doc.width/doc.height)
    dialog.showModal()
    try{
      const review=await reviewProposal(doc,patch,scope,sample)
      if(session!==live) return
      live.review=review
      for(const row of review.items) showItem(row,doc,scope)
      update()
    }catch(error){
      if(session===live) display(null,error.message,true)
    }
  }
}
