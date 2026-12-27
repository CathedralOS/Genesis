import {waveform} from './sound.js'
import {createElement,Play,Pause,X} from 'lucide'
import {captionSize,captions,trackCues,trackOptions,parseCaptions,subtitle,timestamp,maxSubtitle} from '../src/captions.js'
import {inlineSvg} from '../src/render.js'

function make(tag,text){
  const node=document.createElement(tag)
  if(text!==undefined) node.textContent=text
  return node
}

export function captionEditor({sample,source,transport,download,apply}){
  const $=id=>document.getElementById('cue-'+id)
  const dialog=$('dialog'),track=$('track'),list=$('list'),strip=$('strip'),picture=$('picture')
  const at=$('at'),time=$('time'),play=$('play'),extend=$('extend'),status=$('status')
  const size=$('size'),fill=$('fill'),position=$('position')
  let live,raf
  function pause(){
    if(!raf) return
    transport.stop()
    cancelAnimationFrame(raf)
    raf=null
    play.replaceChildren(createElement(Play))
  }
  function close(){
    pause()
    live=null
    for(const node of [list,strip,track,picture]) node.replaceChildren()
    dialog.close()
  }
  $('close').onclick=$('cancel').onclick=close
  dialog.oncancel=e=>{e.preventDefault();close()}

  function message(text,error=false){
    status.textContent=text
    status.classList.toggle('invalid',error)
  }
  function display(ms){return timestamp(ms,true).replace(/^00:/,'')}
  function draw(value){
    const doc=live.result?.doc??live.doc
    const f=live.frame=Math.min(doc.frames-1,Math.max(0,Math.round(value)||0))
    at.value=time.value=f
    $('clock').textContent=display(Math.round(f*1000/doc.fps))
    picture.innerHTML=inlineSvg(doc,f,sample,source)
    const index=live.cues.findIndex(c=>c.start<=f && f<c.end)
    // Inspect only the current cue in this local preview. Fonts vary by machine.
    const key=live.result?.members[index]
    const bounds=picture.getBoundingClientRect()
    const text=key?picture.querySelector('[data-layer="'+key+'"]'):null
    $('overflow').hidden=!text || !Array.from(text.querySelectorAll('text')).some(line=>{
      const box=line.getBoundingClientRect()
      return box.left<bounds.left-0.5 || box.right>bounds.right+0.5 ||
        box.top<bounds.top-0.5 || box.bottom>bounds.bottom+0.5
    })
    if(live.active!==index){
      if(live.active>=0) list.children[live.active]?.classList.remove('active')
      live.active=index
      if(index>=0){
        const row=list.children[index]
        row.classList.add('active')
        if(raf && !list.contains(document.activeElement)){
          list.scrollTop=row.offsetTop-(list.clientHeight-row.offsetHeight)/2
        }
      }
    }
    strip.style.setProperty('--head',100*f/doc.frames+'%')
  }
  function seek(frame){pause();draw(frame)}
  time.oninput=at.onchange=e=>seek(e.target.valueAsNumber)
  at.onkeydown=e=>{if(e.key==='Enter') at.blur()}
  play.onclick=()=>{
    if(raf) return pause()
    const {frame,result}=live
    const advance=transport.play(result?.doc??live.doc,frame)
    function tick(){
      const f=advance()
      if(f!==live.frame) draw(f)
      raf=requestAnimationFrame(tick)
    }
    play.replaceChildren(createElement(Pause))
    raf=requestAnimationFrame(tick)
  }
  function stripView(){
    strip.replaceChildren()
    const doc=live.result?.doc??live.doc
    const {frames}=doc
    if(doc.audio){
      const canvas=make('canvas')
      canvas.title='Drag to find a frame in the recording'
      waveform(canvas,doc,sample)
      function scrub(e){
        const rect=canvas.getBoundingClientRect()
        seek(Math.floor(frames*(e.clientX-rect.left)/rect.width))
      }
      canvas.onpointerdown=e=>{
        if(e.button!==0 || !e.isPrimary) return
        canvas.setPointerCapture(e.pointerId)
        scrub(e)
      }
      canvas.onpointermove=e=>{if(canvas.hasPointerCapture(e.pointerId)) scrub(e)}
      strip.append(canvas)
    }
    if(!live.result) return
    for(const [i,c] of live.cues.entries()){
      const marker=make('button',String(i+1))
      marker.title=c.text
      marker.style.left=c.start*100/frames+'%'
      marker.style.width=(c.end-c.start)*100/frames+'%'
      marker.onclick=()=>{
        seek(c.start)
        list.children[i].scrollIntoView({block:'nearest'})
      }
      strip.append(marker)
    }
  }
  function update(frame=live.frame){
    pause()
    const {doc,cues,group}=live
    const count=cues.length
    let fast=0
    $('count').textContent=count+' cue'+(count===1?'':'s')
    for(const [i,c] of cues.entries()){
      const row=list.children[i]
      const seconds=(c.end-c.start)/doc.fps
      const speed=Math.ceil(Array.from(c.text.replaceAll('\n',' ')).length/seconds)
      const speedNode=row.querySelector('small')
      const valid=seconds>0 && Number.isFinite(seconds)
      speedNode.textContent=valid?seconds.toFixed(2)+' s · '+speed+' char/s':'Check range'
      speedNode.classList.toggle('fast',valid && speed>20)
      if(valid && speed>20) fast++
    }
    live.result=null
    try{
      if(!count) message('Import a plain SRT or WebVTT file, or add a cue in an empty part of the timeline.')
      else {
        const result=captions(doc,cues,{group,extend:extend.checked,size:size.valueAsNumber,fill:fill.value,position:position.value})
        const {frames,fps}=result.doc
        live.result=result
        message(result.id+' · '+fps+' fps · '+(frames>doc.frames?'Extends '+doc.frames+' → ':'')+frames+' frames'+
          (fast?' · '+fast+' above 20 char/s':''))
      }
    }catch(error){message(error.message,true)}
    const view=live.result?.doc??doc
    for(const id of ['model','apply','srt','vtt']) $(id).disabled=!live.result
    $('add').disabled=count>=255
    $('style').hidden=!!group && !cues.some(c=>!c.id)
    time.max=at.max=view.frames-1
    play.disabled=view.frames===1
    stripView()
    draw(frame)
  }
  function change(frame){
    live.dirty=true
    live.loading=null
    update(frame)
  }
  function rows(){
    live.active=-1
    list.replaceChildren()
    for(const [i,c] of live.cues.entries()){
      const row=make('div'),bar=make('div'),start=make('button',String(i+1).padStart(2,'0'))
      bar.className='line'
      start.title='Jump to caption '+(i+1)
      start.onclick=()=>seek(c.start)
      bar.append(start)
      for(const key of ['start','end']){
        const field=make('input')
        field.type='number'
        field.min=key==='start'?0:1
        field.max=key==='start'?65535:65536
        field.value=c[key]
        field.setAttribute('aria-label','Caption '+(i+1)+' '+key+' frame')
        field.oninput=()=>{
          c[key]=field.valueAsNumber
          change(key==='start'?c.start:c.end-1)
        }
        field.onkeydown=e=>{if(e.key==='Enter') field.blur()}
        if(key==='end') bar.append('→')
        bar.append(field)
      }
      const remove=make('button')
      remove.title='Delete caption '+(i+1)
      remove.setAttribute('aria-label',remove.title)
      remove.append(createElement(X))
      remove.onclick=()=>{
        live.cues.splice(i,1)
        rows()
        change()
      }
      bar.append(make('small'),remove)
      const text=make('textarea')
      text.value=c.text
      text.rows=Math.max(2,c.text.split('\n').length)
      text.setAttribute('aria-label','Caption '+(i+1)+' wording')
      text.onfocus=()=>{if(!(c.start<=live.frame && live.frame<c.end)) seek(c.start);else pause()}
      text.oninput=()=>{c.text=text.value;change()}
      row.append(bar,text)
      list.append(row)
    }
    if(!live.cues.length){
      const prompt=make('p',live.group?'Add a replacement cue here or cancel to keep the current track.':'Import SRT or WebVTT, or add your first cue at the playhead.')
      list.append(prompt)
    }
  }
  function install(group,cues,frame,dirty=false){
    live={doc:live.doc,group,cues,frame,dirty}
    track.value=group??''
    extend.checked=false
    size.value=captionSize(live.doc)
    fill.value='#ffffff'
    position.value='bottom'
    rows()
    list.scrollTop=0
    update()
    if(live.active>=0) list.scrollTop=list.children[live.active].offsetTop
  }
  for(const ctrl of [fill,position,size,extend]) ctrl.oninput=()=>live.cues.length?change():update()
  $('add').onclick=()=>{
    pause()
    const {frame,doc,cues}=live
    if(cues.some(c=>c.start<=frame && frame<c.end)){
      message('Move the playhead into a gap or shorten the current caption.',true)
      return
    }
    const after=cues.findIndex(c=>c.start>frame)
    const i=after<0?cues.length:after
    const limit=extend.checked?65536:(live.result?.doc??doc).frames
    const end=Math.min(frame+2*doc.fps,limit,cues[i]?.start??Infinity)
    cues.splice(i,0,{start:frame,end,text:'New caption'})
    rows()
    change()
    const input=list.children[i].querySelector('textarea')
    input.focus()
    input.select()
  }
  function discard(){return !live.dirty || confirm('Replace the unsaved caption draft?')}
  track.onchange=()=>{
    pause()
    if(!discard()){track.value=live.group??'';return}
    const group=track.value||undefined
    install(group,group?trackCues(live.doc,group):[],live.frame)
  }
  $('import').onclick=()=>{pause();$('file').click()}
  $('file').onchange=async()=>{
    const file=$('file').files[0]
    $('file').value=''
    if(!live || !file) return
    const token=live.loading={}
    try{
      if(file.size>maxSubtitle) throw Error('Use a file up to 512 KiB')
      const bytes=await file.arrayBuffer()
      if(live?.loading!==token) return
      const cues=parseCaptions(new TextDecoder('utf8',{fatal:true}).decode(bytes),live.doc.fps,sample)
      if(discard()) install(undefined,cues,cues[0].start,true)
    }catch(error){
      if(live?.loading===token) message('Draft unchanged. '+error.message,true)
    }
  }
  for(const format of ['srt','vtt']) $(format).onclick=()=>{
    pause()
    try{
      const {doc,id}=live.result
      const data=subtitle(doc,id,format,sample)
      download(new Blob([data],{type:format==='vtt'?'text/vtt':'text/plain'}),'-'+id+'.'+format)
    }catch(error){message(error.message,true)}
  }
  for(const action of ['apply','model']) $(action).onclick=()=>{
    const {result,frame}=live
    close()
    apply(result,frame,action==='model')
  }
  return (doc,selected,frame)=>{
    live={doc}
    const groups=trackOptions(doc)
    track.add(new Option('New track',''))
    for(const g of groups) track.add(new Option(g.id,g.id))
    const id=groups.find(g=>g.id===selected || g.members.includes(selected))?.id
    picture.style.setProperty('--ratio',doc.width/doc.height)
    picture.classList.toggle('transparent',!!doc.transparent)
    dialog.showModal()
    install(id,id?trackCues(doc,id):[],frame)
  }
}
