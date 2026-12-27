import {rollBrief,rollReply,edit} from '../src/document.js'
import {rollCuts,rollLimits} from '../src/roll.js'
import {inlineSvg} from '../src/render.js'
import {waveform} from './sound.js'
import {createElement,Play,Pause} from 'lucide'

export function rollEditor({sample,source,transport,notify,download,accept}){
  const $=id=>document.getElementById('roll-'+id)
  const dialog=$('dialog'),cut=$('cut'),at=$('to'),slider=$('slider'),play=$('play')
  const status=$('status'),save=$('save'),apply=$('apply'),original=$('original')
  let state,raf

  function paint(root,doc,frame){
    root.innerHTML=inlineSvg(doc,frame,sample,source)
    root.firstChild.style.width='min(100cqw,calc(100cqh * '+doc.width/doc.height+'))'
    root.firstChild.style.aspectRatio=doc.width+'/'+doc.height
  }
  function stop(){
    if(raf!==undefined){
      cancelAnimationFrame(raf)
      transport.stop()
      raf=undefined
    }
    play.replaceChildren(createElement(Play),'Play cut')
    $('pair').hidden=false
    $('loop').hidden=true
    $('loop-picture').replaceChildren()
  }
  function close(){
    stop()
    dialog.close()
    state=null
    for(const id of ['outgoing','incoming','left','right','pins']) $(id).replaceChildren()
    $('wave').width=1
  }
  dialog.oncancel=e=>{e.preventDefault();close()}
  $('cancel').onclick=$('close').onclick=close

  function view(){
    const {doc,next,op}=state
    return original.getAttribute('aria-pressed')==='true'?[doc,op.from]:[next,op.to]
  }
  function showPair(){
    stop()
    const [doc,frame]=view()
    $('end').textContent=frame-1
    $('start').textContent=frame
    paint($('left'),doc,frame-1)
    paint($('right'),doc,frame)
  }
  original.onclick=()=>{
    const compare=original.getAttribute('aria-pressed')!=='true'
    original.setAttribute('aria-pressed',compare)
    original.textContent=compare?'Show edit':'Show original'
    showPair()
  }
  play.onclick=()=>{
    if(raf!==undefined) return stop()
    const [doc,frame]=view()
    const first=Math.max(0,frame-doc.fps),last=Math.min(doc.frames-1,frame+doc.fps-1)
    const advance=transport.play(doc,first,{first,last})
    $('pair').hidden=true
    $('loop').hidden=false
    play.replaceChildren(createElement(Pause),'Pause')
    let previous
    function tick(){
      const f=advance()
      if(f!==previous){
        paint($('loop-picture'),doc,f)
        $('loop-label').textContent='Frame '+f+' · '+(f<frame?'Outgoing':'Incoming')
        previous=f
      }
      raf=requestAnimationFrame(tick)
    }
    tick()
  }
  function update(n){
    stop()
    original.setAttribute('aria-pressed','false')
    original.textContent='Show original'
    const {doc,op,min,max}=state
    const to=Math.max(min,Math.min(max,n))
    state.version++
    op.to=to
    slider.value=at.value=to
    const changed=to!==op.from
    state.next=changed?edit(doc,[op]):doc
    $('delta').textContent=changed?(to>op.from?'+':'')+(to-op.from)+' f':'0 f'
    $('needle').style.left=to/doc.frames*100+'%'
    $('strip').style.setProperty('--at',to/doc.frames*100+'%')
    $('prev').disabled=to===min
    $('next').disabled=to===max
    apply.disabled=save.disabled=original.disabled=$('reset').disabled=!changed
    play.disabled=false
    status.textContent=min===max?'No room to roll. Keep a frame on each side and check source fades or entrances.':
      'Available frames '+min+'–'+max+' · Keys, audio and guides stay in place.'
    showPair()
  }
  function selection(n){
    state.version++
    const {op,doc}=state
    for(const side of ['outgoing','incoming'])
      op[side]=[...$(side).querySelectorAll('input:checked')].map(el=>el.value)
    const valid=!!(op.outgoing.length && op.incoming.length)
    for(const el of [at,slider,$('brief'),$('load')]) el.disabled=!valid
    if(!valid){
      stop()
      state.next=null
      for(const el of [play,apply,save,original,$('prev'),$('next'),$('reset')]) el.disabled=true
      status.textContent='Choose at least one layer on each side.'
      $('left').replaceChildren()
      $('right').replaceChildren()
      $('pins').replaceChildren()
      return
    }
    const {min,max}=rollLimits(doc,op)
    Object.assign(state,{min,max})
    at.disabled=slider.disabled=$('brief').disabled=$('load').disabled=min===max
    at.min=slider.min=min
    at.max=slider.max=max
    $('strip').style.setProperty('--min',min/doc.frames*100+'%')
    $('strip').style.setProperty('--max',max/doc.frames*100+'%')
    $('pins').replaceChildren()
    for(const {frame,label} of doc.guides??[]){
      if(frame<min || frame>max) continue
      const pin=document.createElement('button')
      pin.type='button'
      pin.textContent=frame
      pin.title=label+' · '+frame
      pin.style.left=frame/doc.frames*100+'%'
      pin.onclick=()=>update(frame)
      $('pins').append(pin)
    }
    update(n)
  }
  function choose(){
    const {doc,cuts,proposal}=state
    const choice=cuts.find(c=>c.from===Number(cut.value))
    const from=choice.from
    state.op={op:'roll',from,to:from}
    $('origin').style.left=from/doc.frames*100+'%'
    for(const side of ['outgoing','incoming']){
      const list=$(side)
      list.replaceChildren()
      for(const id of choice[side]){
        const layer=doc.layers.find(l=>l.id===id)
        const row=document.createElement('label'),box=document.createElement('input')
        box.type='checkbox'
        box.checked=true
        box.disabled=!!proposal
        box.value=id
        box.onchange=()=>selection(state.op.to)
        row.title=id
        row.append(box,layer.name?layer.name+' · '+id:id)
        list.append(row)
      }
    }
    selection(proposal?.to??from)
  }
  const track=$('track')
  function move(e){
    if(!state || !track.hasPointerCapture(e.pointerId) || slider.disabled) return
    const {left,width}=track.getBoundingClientRect()
    const at=Math.round((e.clientX-left)/width*state.doc.frames)
    const to=Math.max(state.min,Math.min(state.max,at))
    if(to!==state.op.to) update(to)
  }
  track.onpointerdown=e=>{
    if(!e.isPrimary || e.button!==0 || e.target.closest('button') || slider.disabled) return
    track.setPointerCapture(e.pointerId)
    move(e)
  }
  track.onpointermove=track.onpointerup=move
  cut.onchange=choose
  slider.oninput=()=>update(slider.valueAsNumber)
  at.onchange=()=>{
    if(!at.value || !at.validity.valid){
      at.value=state.op.to
      status.textContent='Enter a whole frame between '+state.min+' and '+state.max+'.'
    }else update(at.valueAsNumber)
  }
  at.onkeydown=e=>{if(e.key==='Enter') at.blur()}
  $('prev').onclick=()=>update(state.op.to-1)
  $('next').onclick=()=>update(state.op.to+1)
  $('reset').onclick=()=>update(state.op.from)
  dialog.onkeydown=e=>{
    if(e.code==='Space' && !e.target.matches('button,select,input')){
      e.preventDefault()
      if(!e.repeat) play.click()
    }
  }
  apply.onclick=()=>{
    const {next,op}=state
    close()
    accept(next,op.to,op.incoming)
  }
  async function write(isBrief){
    const session=state,{doc,op,version}=state
    try{
      const info=await rollBrief(doc,op)
      if(state!==session || state.version!==version) return
      const value=isBrief?info:{base:info.reply.base,ops:[op]}
      download(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}),isBrief?'.brief.json':'.proposal.json','Genesis-roll')
    }catch(error){if(state===session) status.textContent=error.message}
  }
  $('load').onclick=()=>$('file').click()
  $('file').onchange=async e=>{
    const file=e.target.files[0]
    e.target.value=''
    if(!file) return
    stop()
    const session=state,version=++state.version
    const selection=structuredClone(state.op)
    try{
      if(file.size>65536) throw Error('Use a roll proposal up to 64 KiB')
      const reply=JSON.parse(await file.text())
      const n=await rollReply(session.doc,selection,reply)
      if(state===session && state.version===version) update(n)
    }catch(error){
      if(state===session && state.version===version){
        status.textContent=error.message
        apply.disabled=save.disabled=true
      }
    }
  }
  save.onclick=()=>write(false)
  $('brief').onclick=()=>write(true)

  return (doc,frame,proposal)=>{
    const cuts=proposal?[proposal]:rollCuts(doc)
    if(!cuts.length) return notify('Split a layer or place an ending and a start on adjacent frames first.')
    state={doc,cuts,proposal,version:0}
    cut.replaceChildren(...cuts.map(c=>new Option('Cut at frame '+c.from,c.from)))
    cut.disabled=!!proposal
    cut.value=cuts.reduce((a,b)=>Math.abs(b.from-frame)<Math.abs(a.from-frame)?b:a).from
    $('title').textContent=proposal?'Adjust proposed cut':'Roll cut'
    $('wave').hidden=!doc.audio
    if(doc.audio) waveform($('wave'),doc,sample)
    choose()
    dialog.showModal()
  }
}
