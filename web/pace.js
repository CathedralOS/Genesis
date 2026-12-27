import {matchGuides} from '../src/guides.js'
import {waveform} from './sound.js'
import {brief,pace,scopedLayers} from '../src/document.js'
import {maxMarkers,timings} from '../src/pace.js'
import {inlineSvg as svg} from '../src/render.js'
import {createElement,Play,Pause} from 'lucide'

const element=(name,cls)=>{
  const el=document.createElement(name)
  if(cls) el.className=cls
  return el
}
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n))

export function paceEditor({sample,source,transport,accept,download}){
  const $=name=>document.getElementById('pace-'+name)
  const dialog=$('dialog'),strip=$('strip'),rows=$('rows'),count=$('frames')
  const at=$('at'),time=$('time'),picture=$('picture'),player=$('play'),status=$('status')
  const apply=$('apply'),save=$('download'),compare=$('compare')
  const wave=$('wave'),pins=wave.children[1]
  let state,drag,raf
  function pause(){
    if(!raf) return
    transport.stop()
    cancelAnimationFrame(raf)
    raf=null
    player.replaceChildren(createElement(Play))
  }
  function close(){
    pause()
    dialog.close()
    state=drag=null
    wave.firstElementChild.width=1
    for(const el of [picture,rows,strip,pins]) el.replaceChildren()
  }
  dialog.oncancel=e=>{e.preventDefault();close()}
  $('close').onclick=$('cancel').onclick=close

  function draw(n){
    if(!state.next) return
    const {doc,next,original}=state
    const view=original?doc:next
    const frame=clamp(Math.round(n)||0,0,view.frames-1)
    state.frame=frame
    at.max=time.max=view.frames-1
    time.value=at.value=frame
    picture.innerHTML=svg(view,frame,sample,source)
    picture.firstChild.style.aspectRatio=view.width+'/'+view.height
    picture.firstChild.style.width='min(100cqw,calc(100cqh * '+view.width/view.height+'))'
    wave.lastElementChild.style.left=frame/view.frames*100+'%'
    $('needle').style.left=(frame+.5)/view.frames*100+'%'
  }
  player.onclick=()=>{
    if(raf) return pause()
    const {doc,next,original,frame}=state
    const view=original?doc:next
    const advance=transport.play(view,frame)
    function tick(){
      const n=advance()
      if(state.frame!==n) draw(n)
      raf=requestAnimationFrame(tick)
    }
    player.replaceChildren(createElement(Pause))
    raf=requestAnimationFrame(tick)
  }
  at.onchange=()=>{pause();draw(at.valueAsNumber)}
  time.oninput=()=>{pause();draw(time.valueAsNumber)}
  compare.onclick=()=>{
    pause()
    state.original=!state.original
    compare.textContent=state.original?'Show changes':'Show original'
    paintStrip()
    draw(state.frame)
  }
  dialog.onkeydown=e=>{
    if(e.code==='Space' && !e.target.matches('button,input')){
      e.preventDefault()
      if(!e.repeat && !player.disabled) player.click()
    }
  }

  // The thumbnails refer to source intervals. Dragging a divider changes
  // their widths without rerendering every illustration at each pointer event.
  function paintStrip(){
    const {doc,next,markers,original,thumbs}=state
    const pairs=[[0,0],...markers,[doc.frames,next.frames]]
    const track=original?0:1
    const total=pairs.at(-1)[track]
    wave.hidden=!doc.audio && !doc.guides?.length
    if(!wave.hidden && state.waveFrames!==total){
      state.waveFrames=total
      wave.firstElementChild.hidden=!doc.audio
      if(doc.audio) waveform(wave.firstElementChild,original?doc:next,sample)
      pins.replaceChildren()
      for(const g of doc.guides??[]){
        const pin=element('button')
        pin.title=g.label+' · '+g.frame
        pin.textContent=g.frame
        pin.style.left=g.frame/total*100+'%'
        pin.classList.toggle('near-end',g.frame>total*.85)
        pin.onclick=()=>{pause();draw(g.frame)}
        pins.append(pin)
      }
    }
    const shots=[],handles=[]
    for(let i=0;i<pairs.length-1;i++){
      const start=pairs[i][track],len=pairs[i+1][track]-start
      const shot=element('div','shot')
      shot.style.width=(len/total*100)+'%'
      shot.title='Frames '+start+'–'+(start+len-1)
      if(pairs.length<=13){
        const mid=Math.floor((pairs[i][0]+pairs[i+1][0]-1)/2)
        if(!thumbs.has(mid)){
          if(thumbs.size>=16) thumbs.delete(thumbs.keys().next().value)
          const thumb=element('div')
          thumb.innerHTML=svg(doc,mid,sample,source)
          const art=thumb.firstChild
          art.style.aspectRatio=doc.width+'/'+doc.height
          thumbs.set(mid,art)
        }
        shot.append(thumbs.get(mid))
      }
      const label=element('small')
      label.textContent=len+' f'
      shot.append(label)
      shots.push(shot)
      if(i && !original){
        const handle=element('div','divider-handle')
        handle.dataset.index=i-1
        handle.style.left=(start/total*100)+'%'
        handle.title='Move marker at frame '+start
        handles.push(handle)
      }
    }
    const needle=element('div')
    needle.id='pace-needle'
    strip.replaceChildren(...shots,...handles,needle)
  }
  function update(jump){
    pause()
    const {doc,only,markers,frame}=state
    state.next=null
    state.original=false
    compare.textContent='Show original'
    const total=count.valueAsNumber
    $('duration').textContent=Number.isInteger(total)?(total/doc.fps).toFixed(2)+' s':'—'
    status.classList.remove('warning')
    try{
      const next=pace(doc,total,markers,sample,only)
      const changed=next.layers.filter((l,i)=>l!==doc.layers[i]).length
      const active=total!==doc.frames || !!changed
      state.next=next
      apply.disabled=save.disabled=!active
      $('add').disabled=markers.length>=maxMarkers || markers.length>=Math.min(doc.frames,total)-1
      status.textContent=active?changed+' layers changed · '+doc.frames+' → '+total+' frames':
        only?'Move a marker to change the timing.':'No timing changes. Move a marker or change the duration.'
      paintStrip()
      draw(jump??frame)
    }catch(error){
      state.next=null
      apply.disabled=save.disabled=$('add').disabled=true
      status.classList.add('warning')
      status.textContent=error.message
      // During a drag keep the dividers visible for correction.
      if(!drag){strip.replaceChildren();wave.hidden=true}
      picture.replaceChildren()
    }
    for(const control of [player,at,time,compare]) control.disabled=!state.next
  }
  function showRows(){
    rows.replaceChildren()
    for(const [index,pair] of state.markers.entries()){
      const row=element('div')
      for(const axis of [0,1]){
        const field=element('input')
        field.type='number'
        field.min=1
        field.value=pair[axis]
        field.setAttribute('aria-label',(axis?'New':'Original')+' marker '+(index+1))
        field.oninput=()=>{
          pair[axis]=field.valueAsNumber
          update(pair[1])
        }
        row.append(field)
      }
      const remove=element('button')
      remove.title='Remove marker '+(index+1)
      remove.textContent='×'
      remove.onclick=()=>{state.markers.splice(index,1);showRows();update()}
      row.append(remove)
      rows.append(row)
    }
    $('labels').hidden=!state.markers.length
  }
  function setCount(n){
    // Always resize from the most recent marker edit. Intermediate values
    // while typing a new length must not accumulate rounding error.
    const {scaleFrom}=state
    count.value=Number.isFinite(n)?n:''
    if(scaleFrom && Number.isInteger(n) && n>0){
      state.markers=scaleFrom.pairs.map(([a,b])=>[a,Math.round(b*n/scaleFrom.frames)])
      showRows()
    }
    update()
  }
  function anchorScale(){
    if(state.next) state.scaleFrom={pairs:structuredClone(state.markers),frames:state.next.frames}
  }
  count.onfocus=anchorScale
  count.oninput=()=>setCount(count.valueAsNumber)
  for(const [name,multiplier] of [['slow',2],['normal',1],['fast',.5]]){
    $(name).onclick=()=>{
      anchorScale()
      setCount(clamp(Math.round(state.doc.frames*multiplier),1,65536))
    }
  }
  $('add').onclick=()=>{
    const {markers,doc,next,frame}=state
    const pairs=[[0,0],...markers,[doc.frames,next.frames]]
    const gaps=Array.from({length:pairs.length-1},(_,i)=>i).filter(i=>
      pairs[i+1].every((n,k)=>n-pairs[i][k]>1))
    const i=gaps.find(i=>frame>pairs[i][1] && frame<pairs[i+1][1])??
      gaps.sort((i,j)=>(pairs[j+1][1]-pairs[j][1])-(pairs[i+1][1]-pairs[i][1]))[0]
    if(i===undefined){status.textContent='No interval has room for another marker.';return}
    const [a,b]=pairs[i],[c,d]=pairs[i+1]
    const y=frame>b && frame<d?frame:Math.floor((b+d)/2)
    const x=clamp(Math.round(a+(y-b)*(c-a)/(d-b)),a+1,c-1)
    markers.splice(i,0,[x,y])
    showRows()
    update(y)
    rows.children[i].children[1].focus()
  }
  wave.onclick=e=>{
    if(!state.next || e.target.closest('button')) return
    pause()
    const box=wave.getBoundingClientRect()
    draw(Math.floor((e.clientX-box.left)*state.waveFrames/box.width))
  }
  $('match').onclick=()=>{
    try{
      state.markers=matchGuides(state.doc,state.markers.map(pair=>pair[0]))
      showRows()
      update(state.markers[0][1])
    }catch(error){
      status.classList.add('warning')
      status.textContent=error.message
    }
  }
  $('detect').onclick=()=>{
    const {doc,cuts}=state
    state.markers=cuts.map(t=>[t,Math.round(t*count.valueAsNumber/doc.frames)])
    showRows()
    update()
  }
  function reset(){
    const {doc,initial}=state
    state.markers=structuredClone(initial)
    count.value=doc.frames
    showRows()
    update()
    anchorScale()
  }
  $('reset').onclick=reset
  strip.onpointerdown=e=>{
    if(e.button!==0 || drag || !state.next) return
    pause()
    const index=e.target.dataset.index
    const bounds=strip.getBoundingClientRect()
    drag={pointer:e.pointerId,index:index===undefined?null:Number(index),left:bounds.left,width:bounds.width,
      total:state.original?state.doc.frames:state.next.frames,pairs:structuredClone(state.markers)}
    strip.setPointerCapture(e.pointerId)
    if(index===undefined) strip.onpointermove(e)
  }
  strip.onpointermove=e=>{
    if(e.pointerId!==drag?.pointer) return
    const {index:i,total,width,left}=drag
    const t=(e.clientX-left)/width*total
    if(i===null) return draw(Math.floor(t))
    const pairs=state.markers
    const snap=e.altKey?undefined:state.doc.guides?.reduce((best,g)=>
      Math.abs(g.frame-t)<Math.abs(best-t)?g.frame:best,Infinity)
    const target=Math.abs(snap-t)*width/total<=8?snap:Math.round(t)
    const value=clamp(target,(pairs[i-1]?.[1]??0)+1,(pairs[i+1]?.[1]??total)-1)
    if(value===pairs[i][1]) return
    rows.children[i].children[1].value=pairs[i][1]=value
    update(value)
  }
  strip.onpointerup=e=>{
    if(e.pointerId!==drag?.pointer) return
    drag=null
    if(!state.next) update()
  }
  strip.onpointercancel=strip.onlostpointercapture=e=>{
    if(drag?.pointer!==e.pointerId) return
    state.markers=drag.pairs
    drag=null
    showRows()
    update()
  }
  save.onclick=async()=>{
    const session=state,next=state.next
    const {base}=await brief(state.doc,state.only)
    if(state!==session || state.next!==next) return
    const patch={base,ops:[{op:'pace',markers:state.markers}]}
    download(new Blob([JSON.stringify(patch,null,2)],{type:'application/json'}),'.proposal.json','Genesis-timing')
  }
  apply.onclick=()=>{
    const {next,frame}=state
    close()
    accept(next,Math.min(next.frames-1,frame))
  }
  return (doc,frame,only,proposal)=>{
    const roots=only?scopedLayers(doc,only):undefined
    const {cuts,keys,layers}=timings(doc,roots)
    let defaults=cuts.length<=maxMarkers?cuts:[]
    if(!defaults.length && keys.length>2) defaults=[keys[Math.floor(keys.length/2)]]
    const initial=proposal?.markers??defaults.map(t=>[t,t])
    state={doc,only,frame,cuts,initial,thumbs:new Map()}
    $('title').textContent=proposal?'Adjust proposed timing':'Retime animation'
    $('scope').textContent=only?only.timing.join(', '):'Composition'
    $('rate').textContent=doc.fps+' fps'
    $('presets').hidden=!!only
    $('note').hidden=!only
    $('note').textContent=layers+' layers · Project length stays fixed.'
    $('reset').textContent=proposal?'Reset reply':'Reset'
    count.disabled=!!only
    save.hidden=!only
    $('match').hidden=!doc.guides?.length
    $('detect').disabled=!cuts.length || cuts.length>maxMarkers
    reset()
    dialog.showModal()
  }
}
