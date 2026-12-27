import {moviePlan} from '../src/movie.js'
import {movie} from './movie.js'
import {frameArchive} from '../src/frames.js'
import {animation} from '../src/apng.js'
import {overlayChoices,outputView} from '../src/output.js'
import {inlineSvg,svg} from '../src/render.js'
import {canvasFrame} from './canvas.js'

const $=id=>document.getElementById(id)
const drawing=(view,frame,sample)=>new Blob([svg(view,frame,sample)],{type:'image/svg+xml'})
const canvasFor=({width,height})=>{
  const canvas=document.createElement('canvas')
  canvas.width=width
  canvas.height=height
  return canvas
}

export function exportsPanel({state,sample,source,notify,download,getLoop}){
  const dialog=$('animation'),target=$('output-target'),mode=$('output-mode')
  const background=$('output-background'),matte=$('output-matte'),stage=$('output-stage')
  const first=$('first'),last=$('last'),scale=$('scale'),time=$('output-time'),at=$('output-at')
  const status=$('export-status'),render=$('render'),bar=$('progress')
  const sound=$('movie-audio')
  const controls=[$('output-loop'),$('output-all'),sound,first,last,scale,target,mode,time,at,matte,background,render]
  let session,job

  // Keep one-click exports tied to the project, independently of the
  // temporary display and isolation options used in the export dialog.
  $('vector').onclick=()=>{
    const {doc,frame}=state()
    download(drawing(doc,frame,sample),'-'+frame+'.svg',doc.title)
  }
  $('raster').onclick=async()=>{
    const {doc,frame}=state()
    try{
      const result=await canvasFrame(canvasFor(doc),drawing(doc,frame,sample))
      download(result,'-'+frame+'.png',doc.title)
    }catch(error){notify(error.message)}
  }

  function update(){
    const {view}=session
    const video=mode.value==='webm',zip=mode.value==='frames',loop=video || zip || mode.value==='apng',vector=mode.value==='svg'
    const start=loop?first.valueAsNumber:session.frame,end=loop?last.valueAsNumber:start
    const ratio=vector?1:Number(scale.value)
    const width=Math.max(1,Math.round(view.width*ratio)),height=Math.max(1,Math.round(view.height*ratio))
    const valid=Number.isInteger(start) && start>=0 && Number.isInteger(end) && end<view.frames && start<=end
    const count=end-start+1
    first.parentElement.hidden=last.parentElement.hidden=!loop
    scale.parentElement.hidden=vector
    $('output-range').hidden=vector
    $('output-bounds').hidden=!loop || !session.range
    if(session.range){
      $('output-loop').setAttribute('aria-pressed',start===session.range.first && end===session.range.last)
      $('output-all').setAttribute('aria-pressed',start===0 && end===view.frames-1)
    }
    $('output-action').textContent=video?'Save WebM':zip?'Save ZIP':loop?'Export loop':vector?'Save SVG':'Save PNG'
    $('export-info').textContent=valid?width+' × '+height+' px · '+(loop?
      count+' frames · '+(count/view.fps).toFixed(2)+' s · '+view.fps+' fps':'Frame '+start):
      'Choose a range between 0 and '+(view.frames-1)+', including both endpoints.'
    $('output-proof').hidden=!view.transparent
    $('output-note').textContent=view.transparent?'Preview background only. Files keep transparency.':
      'Uses the composition background color.'
    for(const input of controls) input.disabled=!!job
    render.disabled=!valid || !!job
    background.disabled=!!job || !!target.value || video
    $('output-sound').hidden=!video
    if(video){
      const options={first:start,last:end,scale:ratio,isolate:target.value||undefined}
      const available=valid && moviePlan(session.doc,sample,options).audio
      sound.disabled=!!job || !available
      sound.value=available?session.audio:'off'
      const note=target.value?'Isolated artwork is silent.':!session.doc.audio?'No recording attached.':
        session.doc.audio.muted || !session.doc.audio.gain?'Recording muted.':
        !available?'No recording in this range.':sound.value==='on'?'Includes the trimmed recording.':'Recording excluded.'
      $('output-note').textContent='Solid background. '+note
    }
    return {start,end,count,width,height}
  }
  function show(n){
    const {view}=session
    const frame=Math.max(0,Math.min(view.frames-1,Math.round(n)||0))
    session.frame=frame
    at.value=time.value=frame
    stage.innerHTML=inlineSvg(view,frame,sample,source)
    const picture=stage.firstChild
    picture.dataset.matte=view.transparent?matte.value:'solid'
    picture.style.aspectRatio=view.width+'/'+view.height
    update()
  }
  function choose(){
    const {doc}=session
    $('animation-title').textContent=mode.value==='webm'?'Export video':target.value?'Export overlay':'Export animation'
    const isolate=target.value||undefined
    const artwork=outputView(doc,{isolate,transparent:session.transparent})
    const view=mode.value==='webm'?{...artwork,transparent:false}:artwork
    session.view=view
    status.textContent=''
    background.value=view.transparent?'transparent':'solid'
    show(session.frame)
  }
  function open(overlay,format){
    const {doc,frame,selected}=state()
    const visible=overlayChoices(doc)
    target.replaceChildren(new Option('Whole composition',''))
    for(const layer of visible.toReversed()){
      const label=layer.name?.trim()?layer.name+' · '+layer.id:layer.id
      target.add(new Option((layer.type==='group'?'Group · ':'')+label,layer.id))
    }
    if(overlay && visible.some(l=>l.id===selected)) target.value=selected
    const range=getLoop()
    if(range) $('output-loop').textContent='Loop · '+range.first+'–'+range.last
    session={doc,range,frame,audio:'on',transparent:overlay || !!doc.transparent}
    mode.value=format
    background.value=session.transparent?'transparent':'solid'
    matte.value='checks'
    scale.value='1'
    at.max=time.max=first.max=last.max=doc.frames-1
    first.value=range?.first??0
    last.value=range?.last??doc.frames-1
    status.textContent=''
    choose()
    dialog.showModal()
  }
  function bounds({first:from,last:to}){
    first.value=from
    last.value=to
    show(from)
  }
  $('output-loop').onclick=()=>bounds(session.range)
  $('output-all').onclick=()=>bounds({first:0,last:session.doc.frames-1})
  $('movie-export').onclick=()=>open(false,'webm')
  $('frames-export').onclick=()=>open(false,'frames')
  $('motion-export').onclick=()=>open(false,'apng')
  $('overlay-export').onclick=()=>open(true,'png')
  target.onchange=mode.onchange=choose
  sound.onchange=()=>{session.audio=sound.value;update()}
  background.onchange=()=>{session.transparent=background.value==='transparent';choose()}
  matte.onchange=()=>{stage.firstChild.dataset.matte=matte.value}
  scale.onchange=update
  time.oninput=at.onchange=e=>show(e.target.valueAsNumber)
  at.onkeydown=e=>{if(e.key==='Enter') at.blur()}
  for(const input of [first,last]) input.oninput=()=>{
    const n=input.valueAsNumber
    if(Number.isInteger(n) && n>=0 && n<session.view.frames) show(n)
    else update()
  }
  function close(){
    job?.abort()
    job=session=null
    bar.hidden=true
    stage.replaceChildren()
    target.replaceChildren()
    dialog.close()
  }
  dialog.oncancel=e=>{e.preventDefault();close()}
  $('cancel-export').onclick=close

  render.onclick=async()=>{
    if(job) return
    const {start,end,count,width,height}=update()
    if(render.disabled) return
    const {view,doc}=session
    const type=mode.value
    const name=doc.title+(target.value?'-'+target.value:'')+
      (view.transparent && !doc.transparent?'-overlay':'')
    if(type==='svg'){
      download(drawing(view,start,sample),'-'+start+'.svg',name)
      close()
      return
    }
    job=new AbortController()
    const {signal}=job
    const canvas=canvasFor({width,height})
    update()
    bar.hidden=false;bar.max=count;bar.value=0
    const encode=async frame=>{
      signal.throwIfAborted()
      status.textContent='Rendering '+(frame-start+1)+' of '+count
      const blob=await canvasFrame(canvas,drawing(view,frame,sample))
      signal.throwIfAborted()
      bar.value=frame-start+1
      return blob
    }
    try{
      if(type==='webm'){
        const plan=moviePlan(doc,sample,{first:start,last:end,scale:Number(scale.value),
          isolate:target.value||undefined,silent:sound.value==='off'})
        status.textContent=plan.audio?'Encoding sound…':'Preparing video…'
        const blob=await movie(doc,sample,plan,canvas,signal,n=>{
          status.textContent=n===count?'Finishing video…':'Encoding '+n+' of '+count
          bar.value=n
        })
        signal.throwIfAborted()
        download(blob,'-'+start+'-'+end+'.webm',name)
      }else if(type==='png'){
        const blob=await encode(start)
        signal.throwIfAborted()
        download(blob,'-'+start+'.png',name)
      }else{
        const parts=[]
        let total=0
        const frameBytes=async frame=>new Uint8Array(await (await encode(frame)).arrayBuffer())
        const zip=type==='frames'
        const stream=zip?frameArchive:animation
        for await(const part of stream({...view,width,height},start,end,frameBytes)){
          signal.throwIfAborted()
          total+=part.length
          if(total>128*1024*1024) throw Error('Export exceeds 128 MiB. Choose a smaller size or range, or use the CLI.')
          parts.push(part)
        }
        signal.throwIfAborted()
        download(new Blob(parts,{type:zip?'application/zip':'image/apng'}),'-'+start+'-'+end+(zip?'.zip':'.apng'),name)
      }
      close()
    }catch(error){
      if(signal.aborted) return
      status.textContent=error.message
      bar.hidden=true
      job=null
      update()
    }
  }
}
