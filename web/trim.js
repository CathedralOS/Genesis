import {createElement,Play,Square} from 'lucide'
import {passages} from '../src/guides.js'
import {sourceRange,selectedWave,waveInfo} from '../src/audio.js'
import {sourceWaveform} from './sound.js'

export function sourceTrimmer({sample,transport,download,accept}){
  const $=key=>document.getElementById('trim-'+key)
  const dialog=$('dialog'),plot=$('plot'),play=$('play'),units=$('units')
  const a=$('start'),b=$('end'),needle=$('needle')
  let session,drag,raf
  const percent=n=>100*n/session.length+'%'
  const time=n=>(n/session.rate).toFixed(3)+' s'
  const samples=()=>units.value==='sample'
  const value=n=>samples()?n:Number((n/session.rate).toFixed(6))
  const raw=()=>({wav:session.wav,trim:{start:session.start,end:session.end}})
  function stop(){
    transport.stop()
    cancelAnimationFrame(raf)
    raf=undefined
    needle.hidden=true
    play.replaceChildren(createElement(Play),'Play selection')
    $('clock').value=time(session.start)
  }
  function close(){
    stop()
    dialog.close()
    session=drag=null
    plot.firstElementChild.width=1
    $('passages').replaceChildren()
  }
  $('cancel').onclick=$('close').onclick=close
  function valid(ok){
    $('apply').disabled=$('save').disabled=play.disabled=!ok
    $('status').classList.toggle('invalid',!ok)
    $('status').textContent=ok?'Preview and save the original sound before volume, fades and mute. The project keeps the full recording.':
      'Choose an In point before Out within the original recording.'
  }
  function separateHandles(){
    if(session) plot.classList.toggle('narrow',(session.end-session.start)/session.length*plot.clientWidth<36)
  }
  new ResizeObserver(separateHandles).observe(plot)
  function select(start,end,typing=false){
    stop()
    Object.assign(session,{start,end})
    valid(true)
    if(!typing){
      a.value=value(start)
      b.value=value(end)
    }
    $('clock').value=time(start)
    $('duration').textContent=time(end-start)
    $('duration').title=(end-start)+' samples per channel'
    plot.style.setProperty('--in',percent(start))
    plot.style.setProperty('--out',percent(end))
    separateHandles()
    const choice=session.options.findIndex(p=>p.start===start && p.end===end)
    const list=$('passages')
    if(list.firstChild?.tagName==='SELECT') list.firstChild.value=String(choice)
    else for(const [i,button] of [...list.children].entries()) button.setAttribute('aria-pressed',String(i===choice))
  }
  function write(){
    for(const field of [a,b]){
      field.max=value(session.length)
      field.step=samples()?1:0.000001
    }
    select(session.start,session.end)
  }
  units.onchange=write
  a.oninput=b.oninput=()=>{
    stop()
    const read=field=>samples()?field.valueAsNumber:Math.round(field.valueAsNumber*session.rate)
    const start=read(a),end=read(b)
    if(!a.validity.valid || !b.validity.valid || !(start>=0 && start<end && end<=session.length)) return valid(false)
    select(start,end,true)
  }
  $('all').onclick=()=>select(0,session.length)
  function failed(){
    stop()
    $('status').textContent='Audio preview unavailable. Save a selection WAV to listen.'
  }
  $('loop').onchange=stop
  play.onclick=()=>{
    if(raf!==undefined) return stop()
    const tick=transport.audition(raw(),$('loop').checked,failed)
    if(!tick) return
    needle.hidden=false
    play.replaceChildren(createElement(Square),'Stop')
    function frame(){
      const index=tick()
      if(index>=session.end) return stop()
      needle.style.left=percent(index)
      $('clock').value=time(index)
      raf=requestAnimationFrame(frame)
    }
    frame()
  }
  dialog.onkeydown=e=>{
    if(e.code==='Space' && !e.target.matches('input,select,button')){
      e.preventDefault()
      if(!e.repeat) play.click()
    }
  }
  function restore(){
    if(!drag) return
    select(drag.start,drag.end)
    drag=null
  }
  dialog.oncancel=e=>{
    e.preventDefault()
    if(drag) restore()
    else close()
  }
  plot.onpointerdown=e=>{
    if(!e.isPrimary || e.button!==0) return
    stop()
    const {start,end,length}=session
    const {left,width}=plot.getBoundingClientRect()
    const pos=(e.clientX-left)/width*length
    const action=e.target===$('left')?'start':e.target===$('right')?'end':
      pos<start?'extendLeft':pos>=end?'extendRight':'move'
    drag={action,start,end,length,width,x:e.clientX,left,id:e.pointerId}
    plot.setPointerCapture(e.pointerId)
    move(e)
  }
  function move(e){
    if(!drag || drag.id!==e.pointerId) return
    const {action,start,end,length,width,x,left}=drag
    const delta=Math.round((e.clientX-x)*length/width)
    const position=Math.round((e.clientX-left)*length/width)
    const clamp=(n,min,max)=>Math.max(min,Math.min(max,n))
    if(action==='move'){
      const shift=clamp(delta,-start,length-end)
      select(start+shift,end+shift)
    }else if(action==='start' || action==='extendLeft'){
      select(clamp(action==='start'?start+delta:position,0,end-1),end)
    }else select(start,clamp(action==='end'?end+delta:position,start+1,length))
  }
  plot.onpointermove=move
  plot.onpointerup=e=>{
    if(drag?.id!==e.pointerId) return
    move(e)
    drag=null
  }
  plot.onlostpointercapture=restore
  $('save').onclick=()=>{
    stop()
    download(new Blob([selectedWave(raw())],{type:'audio/wav'}),'-selection.wav')
  }
  $('apply').onclick=()=>{
    const {start,end,length}=session
    close()
    accept(start===0 && end===length?null:{start,end})
  }
  function showPassages(options){
    const list=$('passages')
    list.replaceChildren()
    $('count').textContent=options.length?'Choose a passage to adjust its edges.':'No sustained sound found after silence. Set In and Out manually.'
    const choose=({start,end})=>select(start,end)
    if(options.length>8){
      const menu=document.createElement('select')
      menu.setAttribute('aria-label','Detected passages')
      menu.add(new Option('Custom selection','-1'))
      menu.firstChild.disabled=true
      options.forEach(({start,end},i)=>menu.add(new Option('Passage '+(i+1)+' · '+time(start)+' – '+time(end),String(i))))
      menu.onchange=()=>choose(options[Number(menu.value)])
      list.append(menu)
    }else options.forEach((option,i)=>{
      const button=document.createElement('button')
      const duration=document.createElement('small')
      duration.textContent=time(option.end-option.start)
      button.append('Passage '+(i+1),duration)
      button.title=time(option.start)+' – '+time(option.end)
      button.onclick=()=>choose(option)
      list.append(button)
    })
  }
  return audio=>{
    const info=waveInfo(audio.wav)
    const {rate,length,channels}=info
    const options=passages(audio.wav,sample)
    session={wav:audio.wav,rate,length,options,...sourceRange(audio,info)}
    units.value='time'
    $('loop').checked=false
    $('info').textContent=time(length)+' · '+rate+' Hz · '+(channels===2?'Stereo':'Mono')
    const ticks=$('ticks')
    ticks.replaceChildren()
    for(let i=0;i<=8;i++){
      const tick=document.createElement('span')
      tick.textContent=(i*length/(8*rate)).toFixed(2)+'s'
      ticks.append(tick)
    }
    sourceWaveform(plot.firstElementChild,audio.wav)
    showPassages(options)
    dialog.showModal()
    write()
  }
}
