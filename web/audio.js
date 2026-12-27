import {createElement,Play,Pause} from 'lucide'
import {inlineSvg} from '../src/render.js'
import {validate} from '../src/document.js'
import {maxFile,base64} from '../src/assets.js'
import {placeAudio,withoutAudio,cleanWave,waveInfo,renderWave,audioSpan} from '../src/audio.js'
import {mixBrief,applyMix,maxMix} from '../src/mix.js'
import {sourceTrimmer} from './trim.js'
import {waveform} from './sound.js'

export const wavBlob=bytes=>new Blob([bytes],{type:'audio/wav'})

export function audioEditor({sample,source,transport,download,apply,cancel}){
  const $=key=>document.getElementById('sound-'+key)
  const dialog=$('dialog'),time=$('time'),paper=$('paper'),wave=$('wave')
  const offset=$('offset'),gain=$('gain'),slider=$('slider')
  const fadeIn=$('in'),fadeOut=$('out')
  const needle=wave.querySelector('i')
  let live,drag,raf
  function restore(){
    drag.input.value=drag.value
    drag=null
    update()
  }
  function pause(){
    transport.stop()
    if(raf) cancelAnimationFrame(raf)
    raf=null
    $('play').replaceChildren(createElement(Play))
  }
  function close(){
    pause()
    live=drag=null
    dialog.close()
    paper.replaceChildren()
    cancel()
  }
  $('cancel').onclick=$('close').onclick=close
  dialog.oncancel=e=>{
    e.preventDefault()
    if(drag) restore()
    else close()
  }
  function draw(frame){
    const doc=live.next??live.doc
    time.max=doc.frames-1
    time.value=frame
    const at=Number(time.value)
    $('at').textContent=at+' / '+time.max
    paper.innerHTML=inlineSvg(doc,at,sample,source)
    needle.style.left=100*at/doc.frames+'%'
  }
  function status(message,bad=false){
    $('status').textContent=message
    $('status').classList.toggle('invalid',bad)
  }
  function update(){
    pause()
    const {doc,wav}=live
    const has=!!wav
    const canvas=wave.firstElementChild
    canvas.hidden=!has
    $('rise').hidden=$('fall').hidden=true
    for(const input of $('settings').querySelectorAll('input,button')) input.disabled=!has
    $('brief').disabled=$('mix').disabled=true
    $('revert').hidden=!live.prior
    $('remove').disabled=!has
    $('trim').disabled=!has
    $('open').textContent=has?'Replace WAV':'Import WAV'
    $('info').textContent=''
    $('note').textContent=has?'Drag the waveform to move it. Drag the gold handles to fade the audible edges.':
      'Choose a mono or stereo 16-bit PCM WAV at 8–48 kHz. Images and audio share 8 MiB.'
    live.next=null
    try{
      if(has){
        const {rate,channels,length}=waveInfo(wav)
        $('info').textContent=(length/rate).toFixed(2)+' s · '+rate+' Hz · '+(channels===1?'Mono':'Stereo')
        if(live.trim){
          const sec=n=>(n/rate).toFixed(3)
          $('note').textContent='Source '+sec(live.trim.start)+'–'+sec(live.trim.end)+' s · '+sec(live.trim.end-live.trim.start)+' s selected'
        }
        const settings={trim:live.trim,offset:offset.valueAsNumber,gain:gain.valueAsNumber,muted:$('muted').checked,
          fadeInMs:fadeIn.valueAsNumber,fadeOutMs:fadeOut.valueAsNumber}
        live.next=validate(placeAudio(doc,wav,settings,$('extend').checked))
        const {count,target,total}=audioSpan(live.next,sample)
        if(count){
          const left=(target+Math.min(count,settings.fadeInMs*rate/1000))/total
          const right=(target+Math.max(0,count-settings.fadeOutMs*rate/1000))/total
          $('rise').hidden=$('fall').hidden=false
          $('rise').style.setProperty('--edge',100*left+'%')
          $('fall').style.setProperty('--edge',100*right+'%')
          $('fall').classList.toggle('close',Math.abs(right-left)*wave.clientWidth<32)
        }
        $('brief').disabled=$('mix').disabled=!count
        const clipping=waveform(canvas,live.next,sample)
        const quiet=settings.muted || settings.gain===0
        if(!count) status('Recording is outside the composition.',true)
        else if(quiet) status('Silent playback and export. The project keeps the full recording.')
        else if(clipping) status('Peaks may clip. Lower the volume.',true)
        else if((settings.fadeInMs+settings.fadeOutMs)*rate/1000>count)
          status('Fades overlap. The quieter level applies throughout the overlap.')
        else if(live.next.frames!==doc.frames) status('Extends the composition to '+live.next.frames+' frames.')
        else status('The saved project includes the full recording.')
      }else{
        live.next=withoutAudio(doc)
        status(doc.audio?'Apply to remove the recording.':'Import a recording to get started.')
      }
    }catch(error){canvas.hidden=true;status(error.message,true)}
    $('apply').disabled=!live.next || !has && !doc.audio
    $('save').disabled=$('play').disabled=!live.next?.audio
    draw(Number(time.value))
  }
  const trim=sourceTrimmer({sample,transport,download,accept:selection=>{
    live.trim=selection
    update()
  }})
  $('trim').onclick=()=>{
    pause()
    live.request++
    try{trim(live.trim?{wav:live.wav,trim:live.trim}:{wav:live.wav})}
    catch(error){status(error.message,true)}
  }
  $('open').onclick=()=>{pause();$('file').click()}
  async function load(file){
    if(!file) return
    const snapshot=live,request=++live.request
    pause()
    try{
      if(file.size>maxFile) throw Error('Choose a WAV up to 8 MiB')
      const bytes=new Uint8Array(await file.arrayBuffer())
      if(live!==snapshot || request!==live.request) return
      const wav=base64(cleanWave(bytes))
      placeAudio(live.doc,wav)
      live.prior=null
      live.trim=null
      live.wav=wav
      update()
    }catch(error){if(live===snapshot && request===live.request) status(error.message,true)}
  }
  $('file').onchange=()=>{
    const file=$('file').files[0]
    $('file').value=''
    load(file)
  }
  $('remove').onclick=()=>{live.request++;live.prior=null;live.wav=null;update()}
  $('align').onclick=()=>{offset.value=time.value;update()}
  for(const input of [offset,fadeIn,fadeOut,$('muted'),$('extend')]) input.oninput=update
  gain.oninput=()=>{slider.value=gain.value;update()}
  slider.oninput=()=>{gain.value=slider.value;update()}
  time.oninput=()=>{pause();draw(Number(time.value))}
  $('play').onclick=()=>{
    if(raf) return pause()
    const tick=transport.play(live.next,Number(time.value))
    $('play').replaceChildren(createElement(Pause))
    function advance(){
      const n=tick()
      if(Number(time.value)!==n) draw(n)
      raf=requestAnimationFrame(advance)
    }
    advance()
  }

  wave.onpointerdown=e=>{
    if(!live.next?.audio || e.button!==0 || !e.isPrimary) return
    pause()
    wave.setPointerCapture(e.pointerId)
    const input=e.target===$('rise')?fadeIn:e.target===$('fall')?fadeOut:offset
    const {total,source,count}=audioSpan(live.next,sample)
    drag={id:e.pointerId,x:e.clientX,input,value:input.valueAsNumber,box:wave.getBoundingClientRect(),
      frames:live.next.frames,ms:total*1000/source.rate,audible:count*1000/source.rate}
  }
  wave.onpointermove=e=>{
    if(!drag || drag.id!==e.pointerId) return
    const dx=e.clientX-drag.x
    if(!drag.moved && Math.abs(dx)<3) return
    drag.moved=true
    const {input,value,frames,box,ms,audible}=drag
    if(input===offset) offset.value=Math.max(-65535,Math.min(65535,value+Math.round(dx*frames/box.width)))
    else{
      const delta=(input===fadeIn?1:-1)*dx*ms/box.width
      input.value=Math.max(0,Math.min(60000,Math.round(audible),Math.round(Math.min(value,audible)+delta)))
    }
    update()
  }
  wave.onpointerup=e=>{
    if(drag?.id!==e.pointerId) return
    if(!drag.moved && drag.input===offset) draw(Math.floor((e.clientX-drag.box.left)/drag.box.width*drag.frames))
    drag=null
  }
  wave.onlostpointercapture=()=>{if(drag) restore()}
  function showMix(audio){
    slider.value=gain.value=audio.gain
    fadeIn.value=audio.fadeInMs??0
    fadeOut.value=audio.fadeOutMs??0
    update()
  }
  $('revert').onclick=()=>{
    const prior=live.prior
    live.prior=null
    showMix(prior)
  }
  $('brief').onclick=async()=>{
    pause()
    const doc=live.next
    try{
      const info=await mixBrief(doc,sample)
      if(doc!==live?.next) return
      download(new Blob([JSON.stringify(info,null,2)],{type:'application/json'}),'.brief.json','Genesis-mix')
      status('Brief includes duration, safe volume, settings and a revision ID.')
    }catch(error){if(doc===live?.next) status(error.message,true)}
  }
  $('mix').onclick=()=>{pause();$('reply').click()}
  $('reply').onchange=async e=>{
    const file=e.target.files[0],doc=live?.next
    e.target.value=''
    if(!file || !doc) return
    try{
      if(file.size>maxMix) throw Error('Use a mix reply up to 16 KiB')
      const next=await applyMix(doc,JSON.parse(await file.text()))
      if(doc!==live?.next) return
      live.prior=doc.audio
      showMix(next.audio)
    }catch(error){if(doc===live?.next) status(error.message,true)}
  }
  $('save').onclick=()=>{
    pause()
    try{download(wavBlob(renderWave(live.next,sample)),'.wav')}
    catch(error){status(error.message,true)}
  }
  $('apply').onclick=()=>{
    const next=live.next,at=Number(time.value)
    close()
    apply(next,at)
  }
  return (doc,at,file)=>{
    live={doc,wav:doc.audio?.wav,request:0,trim:doc.audio?.trim??null}
    offset.value=doc.audio?.offset??0
    gain.value=slider.value=doc.audio?.gain??100
    fadeIn.value=doc.audio?.fadeInMs??0
    fadeOut.value=doc.audio?.fadeOutMs??0
    $('muted').checked=doc.audio?.muted??false
    $('extend').checked=false
    time.max=doc.frames-1
    time.value=at
    paper.style.setProperty('--ratio',doc.width/doc.height)
    dialog.showModal()
    update()
    if(file) load(file)
  }
}
