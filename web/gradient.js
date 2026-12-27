import {edit,atFrame,easing} from '../src/document.js'
import {inlineSvg} from '../src/render.js'
import {maxStops,color,validLine} from '../src/paint.js'

const round=n=>Math.round(n*10000)/10000
const clamp=(n,min,max)=>Math.min(max,Math.max(min,n))
const hex=n=>Math.round(n).toString(16).padStart(2,'0')
export const ramp=stops=>'linear-gradient(90deg,'+stops.map(s=>
  s.color+hex(255*(s.opacity??1))+' '+s.at*100+'%').join(',')+')'

// A new stop samples the current ramp, so inserting a handle alone
// preserves the appearance to the nearest 8-bit color.
function interpolate(a,b,at){
  a??=b
  b??=a
  const t=a===b?0:(at-a.at)/(b.at-a.at)
  const mix=(x,y)=>x+(y-x)*t
  const channel=(s,i)=>parseInt(s.color.slice(i,i+2),16)
  const color='#'+[1,3,5].map(i=>hex(mix(channel(a,i),channel(b,i)))).join('')
  return {at,color,opacity:round(mix(a.opacity??1,b.opacity??1))}
}
function fit(node,radial=false){
  const box=node?.getBBox()
  if(!box || !box.width && !box.height) return radial?[0,0,100,0]:[-100,0,100,0]
  const {x,y,width:w,height:h}=box
  const line=radial?[x+w/2,y+h/2,x+w/2+Math.max(w,h)/2,y+h/2]:
    w>=h?[x,y+h/2,x+w,y+h/2]:[x+w/2,y,x+w/2,y+h]
  const result=line.map(n=>clamp(round(n),-16384,16384))
  return validLine(result)?result:[-100,0,100,0]
}

export function gradientEditor({sample,source,accept}){
  const $=name=>document.getElementById('grad-'+name)
  const dialog=document.getElementById('gradient-dialog')
  const stage=$('stage'),bar=$('ramp'),coords=['x','y','u','v'].map($)
  const status=$('status'),ease=$('ease'),key=$('key')
  for(const name of easing) ease.add(new Option(name,name))
  let state,drag
  const layer=()=>state.draft.layers[state.index]
  const paint=()=>layer()[state.field]
  const track=()=>layer().tracks?.[state.property]
  const currentKey=()=>track()?.find(k=>k.frame===state.frame)
  const node=()=>stage.querySelector('[data-layer="'+state.id+'"]')

  function close(){
    dialog.close()
    stage.replaceChildren()
    state=drag=null
  }
  $('cancel').onclick=$('close').onclick=close
  dialog.oncancel=e=>{e.preventDefault();close()}
  dialog.onkeydown=e=>{
    if(e.key==='Enter' && e.target.matches('input')) e.target.blur()
  }
  function apply(){
    const {draft,id,frame}=state
    close()
    accept(draft,id,frame)
  }
  $('apply').onclick=apply
  $('solid').onclick=()=>{
    const tracks={...layer().tracks}
    delete tracks[state.property]
    if(change({values:{[state.field]:paint().stops[state.selected].color,tracks}},false)) apply()
  }

  function overlay(root,target){
    const [x,y,u,v]=state.line
    const g=document.createElementNS(root.namespaceURI,'g')
    g.setAttribute('transform',target.getAttribute('transform'))
    root.append(g)
    const m=g.getScreenCTM(),unit=1/Math.hypot(m.a,m.b)
    const line='x1="'+x+'" y1="'+y+'" x2="'+u+'" y2="'+v+'"'
    const handle=(name,cx,cy,stop)=>'<circle data-handle="'+name+'" cx="'+cx+'" cy="'+cy+
      '" r="'+8*unit+'" fill="'+stop.color+'" stroke="white" stroke-width="'+2*unit+'"/>'
    const {type,stops}=paint()
    g.innerHTML=(type==='radial'?'<circle cx="'+x+'" cy="'+y+'" r="'+Math.hypot(u-x,v-y)+
      '" stroke="#ffffffb0" stroke-width="'+unit+'" stroke-dasharray="'+5*unit+'" fill="none"/>':'')+
      '<line '+line+' stroke="#161616bb" stroke-width="'+4*unit+'"/>'+
      '<line '+line+' stroke="white" stroke-width="'+1.5*unit+'"/>'+
      '<line '+line+' data-handle="both" stroke="transparent" stroke-width="'+14*unit+'"/>'+
      handle('start',x,y,stops[0])+handle('end',u,v,stops.at(-1))
    g.style.filter='drop-shadow(0px 1px 2px #0008)'
  }
  function draw(){
    const {doc,draft,frame,index,field,original,hide}=state
    state.line=atFrame(draft,frame,sample)[index][field].line
    // Clip the artwork to its frame, leaving the controls free to
    // extend a few pixels beyond the edge of the composition.
    stage.innerHTML='<svg viewBox="0 0 '+doc.width+' '+doc.height+'">'+
      inlineSvg(original?doc:draft,frame,sample,source)+'</svg>'
    const root=stage.firstChild
    if(!original && !hide && node()) overlay(root,node())
    const radial=paint().type==='radial'
    const names=radial?['Center X','Center Y','Rim X','Rim Y']:['Start X','Start Y','End X','End Y']
    coords.forEach((input,i)=>{
      input.value=round(state.line[i])
      input.previousElementSibling.textContent=names[i]
    })
    $('frame').value=$('time').value=frame
    $('compare').textContent=original?'Show changes':'Show original'
    $('fields').disabled=$('apply').disabled=$('hide').disabled=original
    $('hide').setAttribute('aria-pressed',String(hide))
    for(const type of ['linear','radial']) $(type).setAttribute('aria-pressed',String(paint().type===type))
    const k=currentKey()
    ease.disabled=!k
    ease.value=k?k.ease??'linear':'smooth'
    key.textContent=k?'◆  Remove key':'◇  Add key'
    $('note').textContent=track()?'Moving a handle sets a key here. Stop edits affect all frames.':
      'Drag the handles or the line between them. Add a key to animate the handles.'
    if(!node() && !original) $('note').textContent='This layer is outside the current view. Scrub to a visible frame.'
  }
  new ResizeObserver(()=>{if(state) draw()}).observe(stage)

  function stopsPanel(){
    const {stops}=paint()
    const i=state.selected,s=stops[i]
    bar.style.setProperty('--ramp',ramp(stops))
    while(bar.children.length>stops.length) bar.lastChild.remove()
    for(const [index,stop] of stops.entries()){
      let b=bar.children[index]
      if(!b){
        b=document.createElement('button')
        b.dataset.index=index
        b.onclick=()=>{state.selected=index;stopsPanel()}
        bar.append(b)
      }
      b.setAttribute('aria-pressed',String(i===index))
      b.title='Stop '+(index+1)+' · '+stop.color+' · '+round(stop.at*100)+'%'
      b.style.left=stop.at*100+'%'
      b.style.backgroundColor=stop.color
    }
    $('picker').value=$('hex').value=s.color
    $('position').value=round(s.at*100)
    $('alpha').value=round((s.opacity??1)*100)
    $('add').disabled=stops.length===maxStops
    $('remove').disabled=stops.length===2
  }
  function change(operation,refresh=true){
    status.textContent=''
    try{
      state.draft=edit(state.draft,[{op:'set',id:state.id,...operation}])
    }catch(error){
      status.textContent=error.message
      return false
    }
    if(refresh){stopsPanel();draw()}
    return true
  }
  const update=fields=>change({values:{[state.field]:{...paint(),...fields}}})
  function setStop(fields){
    const {selected:i}=state,{stops}=paint()
    if(!update({stops:stops.with(i,{...stops[i],...fields})})) stopsPanel()
  }
  function replace(stops,selected){
    const old=state.selected
    state.selected=selected
    if(!update({stops})) state.selected=old
  }
  function add(at){
    const {stops}=paint()
    if(stops.length>=maxStops) return
    at=round(at)
    const i=stops.filter(s=>s.at<at).length
    if(stops[i]?.at===at){state.selected=i;stopsPanel();return}
    replace(stops.toSpliced(i,0,interpolate(stops[i-1],stops[i],at)),i)
  }
  $('add').onclick=()=>{
    const {stops}=paint()
    const edges=[0,...stops.map(s=>s.at),1]
    let gap=0,at
    for(let i=1;i<edges.length;i++) if(edges[i]-edges[i-1]>gap){
      gap=edges[i]-edges[i-1]
      at=edges[i]-gap/2
    }
    add(at)
  }
  $('remove').onclick=()=>replace(paint().stops.toSpliced(state.selected,1),Math.max(0,state.selected-1))
  $('reverse').onclick=()=>{
    const {stops}=paint()
    replace(stops.toReversed().map(s=>({...s,at:Number((1-s.at).toPrecision(15))})),stops.length-1-state.selected)
  }
  $('picker').oninput=e=>setStop({color:e.target.value})
  $('hex').onchange=e=>{
    if(color(e.target.value)) setStop({color:e.target.value})
    else stopsPanel()
  }
  $('position').onchange=e=>setStop({at:e.target.valueAsNumber/100})
  $('alpha').onchange=e=>setStop({opacity:e.target.valueAsNumber/100})
  for(const type of ['linear','radial']) $(type).onclick=()=>{
    if(paint().type===type) return
    const fitted=fit(node(),paint().type==='radial')
    const automatic=!track() && state.line.every((n,i)=>n===fitted[i])
    update(automatic?{type,line:fit(node(),type==='radial')}:{type})
  }
  $('hide').onclick=()=>{state.hide=!state.hide;draw()}
  $('compare').onclick=()=>{state.original=!state.original;draw()}
  function seek(e){
    state.frame=clamp(Math.round(e.target.valueAsNumber)||0,0,state.doc.frames-1)
    draw()
  }
  $('frame').onchange=$('time').oninput=seek
  function move(line,animate=!!track(),curve=currentKey()?undefined:'smooth'){
    if(!validLine(line)){
      status.textContent='Choose distinct endpoints within ±16,384.'
      draw()
      return
    }
    if(!animate) return update({line})
    const {property,frame}=state
    change({op:'key',property,frame,value:line,...curve?{ease:curve}:{}})
  }
  key.onclick=()=>currentKey()?change({op:'unkey',property:state.property,frame:state.frame}):move(state.line,true)
  ease.onchange=()=>move(state.line,true,ease.value)
  coords.forEach((input,i)=>input.onchange=()=>move(state.line.with(i,input.valueAsNumber)))
  $('fit').onclick=()=>move(fit(node(),paint().type==='radial'))

  const fraction=e=>{
    const {left,width}=bar.getBoundingClientRect()
    return clamp((e.clientX-left)/width,0,1)
  }
  bar.onpointerdown=e=>{
    if(e.button || drag || state.original) return
    if(e.target===bar) return add(fraction(e))
    state.selected=Number(e.target.dataset.index)
    stopsPanel()
    drag={id:e.pointerId,at:paint().stops[state.selected].at,from:fraction(e)}
    bar.setPointerCapture(e.pointerId)
  }
  bar.onpointermove=e=>{
    if(drag?.id!==e.pointerId) return
    const {selected:i}=state,{stops}=paint()
    const min=i?stops[i-1].at+.0001:0,max=i===stops.length-1?1:stops[i+1].at-.0001
    if(min<=max) setStop({at:round(clamp(drag.at+fraction(e)-drag.from,min,max))})
  }
  const local=e=>new DOMPoint(e.clientX,e.clientY).matrixTransform(drag.inverse)
  stage.onpointerdown=e=>{
    const handle=e.target.dataset.handle
    if(e.button || drag || !handle) return
    drag={id:e.pointerId,handle,line:state.line,inverse:e.target.getScreenCTM().inverse()}
    drag.from=local(e)
    stage.setPointerCapture(e.pointerId)
  }
  stage.onpointermove=e=>{
    if(drag?.id!==e.pointerId) return
    const {line,from,handle}=drag,{x,y}=local(e)
    move(line.map((v,i)=>handle==='both' || handle===(i<2?'start':'end')?round(v+(i%2?y-from.y:x-from.x)):v))
  }
  stage.onlostpointercapture=bar.onlostpointercapture=e=>{if(drag?.id===e.pointerId) drag=null}

  return (doc,frame,id,field)=>{
    const index=doc.layers.findIndex(l=>l.id===id)
    const l=doc.layers[index],value=l[field]
    state={doc,draft:doc,frame,id,index,field,property:field+'Line',selected:0,original:false,hide:false}
    $('frame').max=$('time').max=doc.frames-1
    $('title').textContent='Gradient '+field
    $('layer').textContent=l.name||id
    status.textContent=''
    const values={}
    if(field==='stroke' && !l.strokeWidth) values.strokeWidth=4
    if(!value?.stops){
      const line=fit(document.querySelector('#paper [data-layer="'+id+'"]'))
      const first=color(value)?value:'#6954ef'
      values[field]={type:'linear',line,stops:[{at:0,color:first},{at:1,color:first.toLowerCase()==='#fff4ce'?'#ff541d':'#fff4ce'}]}
    }
    if(Object.keys(values).length) change({values},false)
    dialog.showModal()
    stopsPanel()
    draw()
  }
}
