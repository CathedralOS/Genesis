import {createElement,Play,Pause} from 'lucide'
import {inlineSvg} from '../src/render.js'
import {phrases,setGuides,addGuides,maxGuides} from '../src/guides.js'
import {waveform} from './sound.js'

function element(tag,text){
  const node=document.createElement(tag)
  if(text!==undefined) node.textContent=text
  return node
}
const clamp=(n,min,max)=>Math.min(max,Math.max(min,n))

export function guideEditor({sample,source,transport,apply}){
  const $=key=>document.getElementById('guide-'+key)
  const dialog=$('dialog'),art=$('art'),strip=$('strip'),list=$('list'),marks=$('marks')
  const time=$('time'),at=$('at'),player=$('play'),status=$('status')
  let live,raf,drag
  function pause(){
    if(raf) cancelAnimationFrame(raf)
    raf=null
    transport.stop()
    player.replaceChildren(createElement(Play))
  }
  function close(){
    pause()
    live=drag=null
    dialog.close()
    for(const node of [art,marks,list]) node.replaceChildren()
    strip.firstElementChild.width=1
  }
  $('close').onclick=$('cancel').onclick=close
  function message(text,bad=false){
    status.textContent=text
    status.classList.toggle('invalid',bad)
  }
  function draw(n){
    const {doc}=live
    const frame=live.frame=clamp(Math.round(n)||0,0,doc.frames-1)
    time.value=at.value=frame
    art.innerHTML=inlineSvg(doc,frame,sample,source)
    $('head').style.left=frame/doc.frames*100+'%'
    highlight()
  }
  function highlight(){
    const index=live.guides.findLastIndex(g=>g.frame<=live.frame)
    for(const group of [list,marks]){
      group.querySelector('.active')?.classList.remove('active')
      if(index>=0) group.children[index]?.classList.add('active')
    }
  }
  function seek(n){pause();draw(n)}
  at.onchange=time.oninput=e=>seek(e.target.valueAsNumber)
  at.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();player.focus()}}
  player.onclick=()=>{
    if(raf) return pause()
    const tick=transport.play(live.doc,live.frame)
    function advance(){
      const n=tick()
      if(n!==live.frame) draw(n)
      raf=requestAnimationFrame(advance)
    }
    player.replaceChildren(createElement(Pause))
    raf=requestAnimationFrame(advance)
  }
  function update(note){
    const {doc,guides}=live
    const shared=guides.filter(g=>g.share).length
    $('count').textContent=guides.length+' / '+maxGuides
    $('sharing').textContent=shared?shared+' shared with timing briefs':'All guides private'
    $('clear').disabled=!guides.length
    $('labels').hidden=!guides.length
    live.next=null
    $('apply').disabled=$('add').disabled=$('detect').disabled=true
    try{
      live.next=setGuides(doc,guides)
      $('add').disabled=guides.length>=maxGuides
      $('detect').disabled=false
      $('apply').disabled=JSON.stringify(doc.guides??[])===JSON.stringify(guides)
      message(note??'Use Retime → Match guides to place cuts or keys on these frames.')
    }catch(error){message(error.message,true)}
    marks.replaceChildren()
    for(const [i,g] of guides.entries()){
      const pin=element('button',i+1)
      pin.dataset.index=i
      pin.title=g.label+' · '+g.frame
      pin.style.left=g.frame/doc.frames*100+'%'
      pin.hidden=!Number.isInteger(g.frame) || g.frame<0 || g.frame>=doc.frames
      pin.tabIndex=-1
      marks.append(pin)
    }
    highlight()
  }
  function render(note){
    const {doc,guides}=live
    list.replaceChildren()
    if(!guides.length) list.append(element('p','Mark a frame to remember a moment. You can label it here.'))
    for(const [i,g] of guides.entries()){
      const row=element('div')
      const jump=element('button',i+1)
      jump.title='Go to guide '+(i+1)
      jump.onclick=()=>seek(g.frame)
      function field(type,name){
        const input=element('input')
        input.type=type
        input.setAttribute('aria-label',name+' '+(i+1))
        input.onfocus=pause
        return input
      }
      const frame=field('number','Guide frame')
      frame.min=0
      frame.max=doc.frames-1
      frame.value=g.frame
      frame.oninput=()=>{g.frame=frame.valueAsNumber;update();draw(g.frame)}
      const label=field('text','Guide label')
      label.maxLength=64
      label.value=g.label
      label.oninput=()=>{g.label=label.value;update()}
      const share=field('checkbox','Share guide')
      share.checked=!!g.share
      share.onchange=()=>{if(share.checked) g.share=true;else delete g.share;update()}
      const del=element('button','×')
      del.title='Remove guide '+(i+1)
      del.onclick=()=>{guides.splice(i,1);render()}
      row.append(jump,frame,label,share,del)
      list.append(row)
    }
    update(note)
  }
  function show(index){
    const row=list.children[index]
    if(row) list.scrollTop=row.offsetTop-(list.clientHeight-row.offsetHeight)/2
  }
  $('add').onclick=()=>{
    const {frame,guides}=live
    live.guides=addGuides(guides,[frame])
    render(live.guides.length===guides.length?'There is already a guide here.':'Marked frame '+frame)
    show(live.guides.findIndex(g=>g.frame===frame))
  }
  $('clear').onclick=()=>{pause();live.guides=[];render('Apply to remove all guides.')}
  $('detect').onclick=()=>{
    pause()
    try{
      const {guides}=live
      const frames=phrases(live.doc,sample,{threshold:$('level').valueAsNumber,gap:$('gap').valueAsNumber})
      if(!frames.length) return message('No sustained sound found. Try a lower threshold.',true)
      live.guides=addGuides(guides,frames)
      render('Added '+(live.guides.length-guides.length)+' guides. Existing guides kept.')
      draw(frames[0])
      show(live.guides.findIndex(g=>g.frame===frames[0]))
    }catch(error){message(error.message,true)}
  }
  $('apply').onclick=()=>{
    const {next,frame}=live
    close()
    apply(next,frame)
  }
  dialog.onkeydown=e=>{
    if(e.target.matches('input:not([type=range])') || e.ctrlKey || e.metaKey || e.altKey) return
    const mark=e.code==='KeyM'
    if(!mark && e.code!=='Space') return
    e.preventDefault()
    if(!e.repeat && !drag) (mark?$('add'):player).click()
  }
  strip.onpointerdown=e=>{
    if(drag || e.button!==0 || !e.isPrimary) return
    const i=e.target.dataset.index
    if(i!==undefined && !live.next) return
    pause()
    strip.setPointerCapture(e.pointerId)
    drag={id:e.pointerId,box:strip.getBoundingClientRect(),frame:live.frame,x:e.clientX}
    if(i===undefined) return strip.onpointermove(e)
    drag.index=Number(i)
    drag.original=live.guides[i].frame
    show(i)
    draw(drag.original)
  }
  strip.onpointermove=e=>{
    if(drag?.id!==e.pointerId) return
    const {index:i,box,original,x}=drag
    const {guides,doc}=live
    if(i===undefined) return draw(Math.floor((e.clientX-box.left)/box.width*doc.frames))
    const n=original+Math.round((e.clientX-x)*doc.frames/box.width)
    const value=clamp(n,(guides[i-1]?.frame??-1)+1,(guides[i+1]?.frame??doc.frames)-1)
    if(value===guides[i].frame) return
    guides[i].frame=value
    list.children[i].children[1].value=value
    update()
    draw(value)
  }
  strip.onpointerup=e=>{if(drag?.id===e.pointerId) drag=null}
  function reset(){
    const {index,frame,original}=drag
    drag=null
    if(index!==undefined){live.guides[index].frame=original;render()}
    draw(frame)
  }
  strip.onlostpointercapture=strip.onpointercancel=e=>{if(drag?.id===e.pointerId) reset()}
  dialog.oncancel=e=>{e.preventDefault();if(drag) reset();else close()}
  return (doc,frame)=>{
    live={doc,frame,guides:structuredClone(doc.guides??[])}
    time.max=at.max=doc.frames-1
    $('level').value=-32
    $('gap').value=350
    $('tip').hidden=!!doc.audio
    $('detection').hidden=strip.firstElementChild.hidden=!doc.audio
    if(doc.audio) waveform(strip.firstElementChild,doc,sample)
    art.style.setProperty('--ratio',doc.width/doc.height)
    dialog.showModal()
    render()
    draw(frame)
    list.scrollTop=0
    show(live.guides.findLastIndex(g=>g.frame<=frame))
  }
}
