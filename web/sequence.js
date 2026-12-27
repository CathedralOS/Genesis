import {createElement,Play,Pause} from 'lucide'
import {cleanPng} from '../src/apng.js'
import {readSequence,placeSequence} from '../src/sequence.js'
import {inlineSvg} from '../src/render.js'

// A pending import owns its read job and object URLs participate in the
// editor's normal canvas cache. Redrawing after cancel releases the draft.
export function sequenceDialog({sample,source,apply,cancel}){
  const $=name=>document.getElementById('sequence-'+name)
  const dialog=$('dialog'),picture=$('picture'),strip=$('strip'),status=$('status')
  const at=$('at'),time=$('time'),play=$('play'),ok=$('apply')
  const start=$('start'),fps=$('fps'),mode=$('mode'),reverse=$('reverse'),offset=$('offset'),extend=$('extend')
  let live,raf
  function pause(){
    if(!raf) return
    cancelAnimationFrame(raf)
    raf=null
    play.replaceChildren(createElement(Play))
  }
  function close(){
    pause()
    live.job.abort()
    live=null
    dialog.close()
    strip.replaceChildren()
    picture.replaceChildren()
  }
  $('close').onclick=$('cancel').onclick=()=>{close();cancel()}
  dialog.oncancel=e=>{e.preventDefault();$('cancel').click()}
  ok.onclick=()=>{
    const {result,frame}=live
    close()
    apply(result,frame)
  }
  function message(text,error=false){
    status.textContent=text
    status.classList.toggle('invalid',error)
  }
  function draw(value){
    const {result}=live
    if(!result) return
    const doc=result.doc
    const frame=live.frame=Math.min(doc.frames-1,Math.max(0,Math.round(value)||0))
    time.value=at.value=frame
    picture.innerHTML=inlineSvg(doc,frame,sample,source)
  }
  function update(){
    pause()
    const {doc,clip,replace}=live
    live.result=null
    try{
      const result=placeSequence(doc,clip,{replace,start:replace?0:start.valueAsNumber,fps:fps.valueAsNumber,
        mode:mode.value,reverse:reverse.checked,offset:offset.valueAsNumber,extend:extend.checked})
      live.result=result
      const frames=result.doc.frames
      time.max=at.max=frames-1
      const original=doc.layers.find(l=>l.id===replace)
      const first=original?.span?.first??start.valueAsNumber
      const visible=(original?.span?.last??frames-1)-first+1
      const duration=result.duration
      message('One pass · '+duration+' project frames · '+doc.fps+' fps'+
        (frames>doc.frames?' · Extends to '+frames+' frames':duration>visible?' · '+visible+' frames available':''))
      draw(first)
    }catch(error){
      picture.replaceChildren()
      message(error.message,true)
    }
    for(const control of [time,at,ok,play]) control.disabled=!live.result
    for(const el of strip.children){
      const n=Number(el.dataset.index)
      el.setAttribute('aria-pressed',Number(offset.value)===(reverse.checked?clip.frames.length-1-n:n))
    }
  }
  for(const control of [start,fps,mode,reverse,offset,extend]) control.oninput=update
  time.oninput=at.onchange=e=>{pause();draw(e.target.valueAsNumber)}
  at.onkeydown=e=>{if(e.key==='Enter') at.blur()}
  play.onclick=()=>{
    if(raf) return pause()
    const {frame,result}=live
    const {fps,frames}=result.doc
    const then=performance.now()
    function tick(now){
      const f=(frame+Math.floor(Math.max(0,now-then)*fps/1000))%frames
      if(f!==live.frame) draw(f)
      raf=requestAnimationFrame(tick)
    }
    play.replaceChildren(createElement(Pause))
    raf=requestAnimationFrame(tick)
  }

  async function clean(bytes,width,height){
    return new Uint8Array(await cleanPng(bytes,width,height).arrayBuffer())
  }
  return async(doc,files,replace,frame)=>{
    const job=new AbortController()
    const state=live={doc,replace,job,frame}
    $('body').hidden=true
    $('info').textContent=''
    ok.disabled=true
    ok.textContent=replace?'Replace media':'Import sequence'
    $('new').hidden=$('extend-label').hidden=!!replace
    message('Checking numbered images…')
    dialog.showModal()
    try{
      const input=files.map(file=>({name:file.name,size:file.size,read:async()=>new Uint8Array(await file.arrayBuffer())}))
      const clip=await readSequence(input,clean,{signal:job.signal,progress:(i,n)=>message('Checking image '+(i+1)+' of '+n)})
      if(state!==live) return
      live.clip=clip
      const count=clip.frames.length
      $('info').textContent=count+' PNGs · '+clip.width+' × '+clip.height+' · '+(clip.total/1048576).toFixed(2)+' MiB'
      $('note').textContent=(replace?'Keeps the existing transform, layer span and keys. ':'')+
        'Click a thumbnail to start from that image. Offset counts from the playback direction. Source filenames stay out of the project.'
      start.value=replace?0:frame
      fps.value=clip.fps??doc.fps
      offset.value=0
      offset.max=count-1
      extend.checked=reverse.checked=false
      mode.value='loop'
      picture.classList.toggle('transparent',!!doc.transparent)
      picture.style.setProperty('--ratio',doc.width/doc.height)
      const cells=Math.min(count,7)
      for(let i=0;i<cells;i++){
        const index=Math.round(i*(count-1)/(cells-1))
        const button=document.createElement('button')
        button.dataset.index=index
        button.title='Start from source frame '+(index+1)
        const image=new Image()
        image.alt=''
        image.src=source(clip.frames[index])
        const caption=document.createElement('span')
        caption.textContent=index+1
        button.append(image,caption)
        button.onclick=()=>{
          offset.value=reverse.checked?count-1-index:index
          update()
        }
        strip.append(button)
      }
      $('body').hidden=false
      update()
    }catch(error){
      if(live===state) message(error.message,true)
    }
  }
}
