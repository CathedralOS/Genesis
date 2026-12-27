import {maskPath,maskValues} from '../src/mask.js'
import {boundsForMask,maskPreset,changeContour,keyContour} from './mask.js'
import {svgPaint} from '../src/paint.js'
import {parents} from '../src/group.js'
import {edit,easing} from '../src/document.js'
import {pathData,splitAfter,maxPoints,maxCoordinate,pointTrack,pointTracks} from '../src/path.js'
import {pose,movePoint,keyPoint,removeKey,freezePoints,centered,selectedTrack,initialIndex} from './point-keys.js'
import {inlineSvg as svg} from '../src/render.js'

const coordinate=n=>Math.min(maxCoordinate,Math.max(-maxCoordinate,Math.round(n*100)/100))
function node(name,attrs){
  const tag=document.createElementNS('http://www.w3.org/2000/svg',name)
  for(const [key,value] of Object.entries(attrs)) tag.setAttribute(key,value)
  return tag
}

export function pathEditor({sample,source,accept}){
  const $=name=>document.getElementById('path-'+name)
  const dialog=$('dialog'),stage=$('stage'),help=$('help')
  const select=$('point'),x=$('x'),y=$('y')
  let target,bypass,guides
  let doc,parent,layer,root,group,existing,state,drag,backdropFrame,view,marks
  const at=$('at'),range=$('range'),ease=$('ease')
  for(const e of easing) ease.add(new Option(e,e))
  const past=[],future=[]
  function close(){
    dialog.close()
    stage.replaceChildren()
    past.length=future.length=0
    target=doc=parent=layer=root=group=state=drag=view=marks=backdropFrame=null
  }
  $('cancel').onclick=close
  dialog.oncancel=e=>{
    e.preventDefault()
    if(drag) cancelDrag()
    else close()
  }
  function fit(pointsOnly){
    let left=0,top=0,w=doc.width,h=doc.height
    if(pointsOnly && state.points.length){
      const matrix=group.transform.baseVal.consolidate().matrix
      const points=view.points.flatMap(p=>[0,2,4].map(k=>
        new DOMPoint(p[0]+(k?p[k]??0:0),p[1]+(k?p[k+1]??0:0)).matrixTransform(matrix)))
      const xs=points.map(p=>p.x),ys=points.map(p=>p.y)
      left=Math.min(...xs);top=Math.min(...ys)
      w=Math.max(...xs)-left;h=Math.max(...ys)-top
    }
    const pad=Math.max(1,Math.max(w,h)*(pointsOnly?0.12:0.035))
    root.setAttribute('viewBox',[left-pad,top-pad,w+2*pad,h+2*pad].join(' '))
    $('fit').textContent=pointsOnly?'Fit canvas':'Fit points'
  }
  $('fit').onclick=()=>{fit($('fit').textContent==='Fit points');render()}
  function seek(frame){
    if(!drag && Number.isInteger(frame) && frame>=0 && frame<doc.frames) state={...state,frame}
    render()
  }
  range.oninput=()=>seek(range.valueAsNumber)
  at.onchange=()=>seek(at.valueAsNumber)
  at.onkeydown=e=>{if(e.key==='Enter') at.blur()}
  $('ghosts').onchange=render
  $('key').onclick=()=>{
    const key=selectedTrack(state).find(k=>k.frame===state.frame)
    update(key?removeKey(state):keyPoint(state,view.points[state.index]))
  }
  ease.onchange=()=>update(keyPoint(state,view.points[state.index],ease.value))
  $('freeze').onclick=()=>update(freezePoints(state,view.points))
  function timeline(unit){
    const {frame,index}=state
    const track=selectedTrack(state)
    const key=track.find(k=>k.frame===frame)
    const prev=track.findLast(k=>k.frame<frame),next=track.find(k=>k.frame>frame)
    at.value=range.value=frame
    $('prev').disabled=!prev
    $('next').disabled=!next
    $('prev').onclick=()=>seek(prev.frame)
    $('next').onclick=()=>seek(next.frame)
    $('key').disabled=state.points.length<2 || !!drag
    $('key').querySelector('span').textContent=key?'Remove key':'Key point'
    $('key').classList.toggle('active',!!key)
    ease.disabled=!key
    ease.value=key?(key.ease??'linear'):'smooth'
    $('frame').textContent=track.length?track.length+' point key'+(track.length===1?'':'s'):'Frame '+frame
    if(marks!==track){
      marks=track
      $('marks').replaceChildren(...track.map(k=>{
        const mark=document.createElement('i')
        mark.style.left=k.frame*100/Math.max(1,doc.frames-1)+'%'
        return mark
      }))
    }
    if(!$('ghosts').checked) return
    for(const neighbor of [prev,next]){
      if(!neighbor) continue
      const other=pose(layer,state,doc.frames,neighbor.frame,sample)
      const color=neighbor===prev?'#ff815d':'#42cfff'
      group.append(node('path',{d:pathData(other.points,state.closed),fill:'none',stroke:color,
        'stroke-width':unit*2,'stroke-dasharray':unit*5+' '+unit*4,opacity:0.78,'data-ghost':neighbor.frame}))
      const [cx,cy]=other.points[index]
      group.append(node('circle',{cx,cy,r:unit*4,fill:color,opacity:0.8}))
    }
  }
  // Use the full composited draft under the pen, keeping controls in a
  // separate local coordinate system even when the target is a group.
  function draftArtwork(){
    if(!target) return {...doc,layers:doc.layers.filter(l=>l.id!==layer.id)}
    const active=!bypass && state.points.length>=3
    const draft={...target,...maskValues(target,active?state:null)}
    if(!active) delete draft.mask
    return {...doc,layers:doc.layers.map(l=>l===target?draft:l)}
  }
  function preset(oval){
    const visible=boundsForMask(root.firstElementChild,group,target,doc)
    const points=oval===null?[]:maskPreset(visible,oval)
    update({...freezePoints(state,points),closed:!!points.length,index:points.length?0:-1})
  }
  $('oval').onclick=()=>preset(true)
  $('box').onclick=()=>preset(false)
  $('custom').onclick=()=>preset(null)
  $('invert').onchange=()=>update({invert:$('invert').checked})
  $('bypass').onclick=()=>{bypass=!bypass;render()}
  $('guides').onclick=()=>{guides=!guides;render()}
  $('all').onclick=()=>update(keyContour(state,view.points))
  function resize(factor){
    const changed=changeContour(state,view.points,0,0,factor)
    if(!changed) return error('Mask would exceed the coordinate limits.')
    update(changed)
  }
  $('smaller').onclick=()=>resize(.9)
  $('larger').onclick=()=>resize(1.1)
  function render(){
    if(!group) return
    if(target || backdropFrame!==state.frame){
      const art=svg(draftArtwork(),state.frame,sample,source)
      root.firstElementChild.outerHTML=art
      root.firstElementChild.setAttribute('overflow','hidden')
      backdropFrame=state.frame
    }
    view=pose(layer,state,doc.frames,state.frame,sample,parent)
    const transform=view.world??view
    group.setAttribute('transform','translate('+transform.x+' '+transform.y+') rotate('+transform.rotation+') scale('+transform.scale+')')
    const {closed,index}=state
    const {points}=view
    const moving=!!pointTracks(state).length
    const selected=points[index],count=points.length
    const m=group.getScreenCTM()
    const unit=1/Math.hypot(m.a,m.b)
    const size=unit*5
    group.replaceChildren()
    group.style.visibility=target && !guides?'hidden':''
    if(target){
      $('invert').checked=state.invert
      $('guides').textContent=guides?'Hide guides':'Show guides'
      $('guides').setAttribute('aria-pressed',String(!guides))
      $('bypass').textContent=bypass?'Show masked':'Show unmasked'
      $('bypass').setAttribute('aria-pressed',String(bypass))
      for(const id of ['smaller','larger','all']) $(id).disabled=!!drag || count<3
      for(const id of ['oval','box','custom']) $(id).disabled=!!drag || moving
    }
    if(count>=2){
      const d=pathData(points,closed)
      if(target){
        group.append(node('path',{d,stroke:'#11131b',fill:'none','stroke-opacity':.75,'stroke-width':3*unit}))
        if(closed) group.append(node('path',{d,'data-contour':'',fill:'transparent',stroke:'transparent','stroke-width':12*unit}))
      }else{
        const {defs,attrs}=svgPaint(view,'pen-')
        if(defs) group.innerHTML='<defs>'+defs+'</defs>'
        group.append(node('path',{d,...attrs,'stroke-width':layer.strokeWidth??0,
          'stroke-linecap':'round','stroke-linejoin':'round'}))
      }
      group.append(node('path',{d,fill:'none','pointer-events':'none',stroke:target?'#dbfc79':'#4994ff','stroke-width':unit*1.25,'stroke-dasharray':unit*5+' '+unit*4}))
    }
    timeline(unit)
    if(selected?.length===6){
      for(const k of [2,4]){
        if(!selected[k] && !selected[k+1]) continue
        const cx=selected[0]+selected[k],cy=selected[1]+selected[k+1]
        group.append(node('line',{x1:selected[0],y1:selected[1],x2:cx,y2:cy,stroke:'#398cff','stroke-width':1.5*unit}),
          node('circle',{cx,cy,r:size,fill:'#fff','data-handle':k,'data-index':index,stroke:'#296cec','stroke-width':unit*2}))
      }
    }
    points.forEach(([cx,cy],i)=>{
      group.append(node('rect',{x:cx-size,y:cy-size,width:2*size,height:2*size,rx:unit,
        fill:i===index?'#365bff':state.tracks[pointTrack(i)]?'#dbfc79':'#fff',stroke:i===index?'#fff':'#296cec','stroke-width':2*unit,
        'data-handle':0,'data-index':i}))
    })
    if(select.options.length!==count){
      select.replaceChildren(...points.map((_,i)=>new Option('Point '+(i+1),i)))
    }
    for(const [i,option] of Array.from(select.options).entries()){
      const text='Point '+(i+1)+(state.tracks[pointTrack(i)]?' ◆':'')
      if(option.text!==text) option.text=text
    }
    select.value=index
    x.value=selected?Number(selected[0].toFixed(3)):''
    y.value=selected?Number(selected[1].toFixed(3)):''
    x.disabled=y.disabled=select.disabled=!selected
    $('delete').disabled=moving || !selected
    $('freeze').disabled=!moving || !!drag
    $('smooth').disabled=count<2
    $('corner').disabled=selected?.length!==6
    $('split').disabled=moving || count<2 || count===maxPoints || (!closed && index===count-1)
    $('closed').checked=closed
    $('closed').disabled=count<3
    $('fit').disabled=!count && $('fit').textContent==='Fit points'
    $('undo').disabled=!past.length
    $('redo').disabled=!future.length
    $('apply').disabled=!!drag || count<(target || closed?3:2)
    help.classList.remove('error')
    if(target){
      help.textContent=!guides?'Guides are hidden. Show guides to drag points again.':
        moving?'Move points or drag the outline to add keys. Freeze points before replacing the contour.':
        closed?'Drag inside to move the mask. Key outline before moving to another frame.':
        'Click or drag for at least three points. The mask closes when applied.'
      return
    }
    if(moving){
      help.textContent=selectedTrack(state).length?
        'Scrub and move this point to add keys. Freeze points keeps this pose and removes all point keys.':
        'This point is static. Key it to animate it. Freeze points before changing the point count.'
      return
    }
    help.textContent=(closed?'Open the path to append points. ':'Click to add a corner or drag to add a curve. ')+
      'Move a handle independently or hold Shift to mirror it. '+count+' / '+maxPoints
  }
  new ResizeObserver(()=>{if(dialog.open) render()}).observe(stage)
  function error(message){
    help.classList.add('error')
    help.textContent=message
  }
  function record(before){
    if(before.tracks!==state.tracks || before.closed!==state.closed || before.invert!==state.invert || JSON.stringify(before.points)!==JSON.stringify(state.points)){
      past.push(before)
      if(past.length>100) past.shift()
      future.length=0
    }
    render()
  }
  function update(next){
    if(drag) return
    const before=state
    state={...state,...next}
    record(before)
  }
  function replace(point){
    update(movePoint(state,point))
  }
  function revert(from,to){
    if(drag || !from.length) return
    to.push(state)
    state=from.pop()
    render()
  }
  $('undo').onclick=()=>revert(past,future)
  $('redo').onclick=()=>revert(future,past)
  $('closed').onchange=()=>update({closed:$('closed').checked})
  select.onchange=()=>update({index:Number(select.value)})
  for(const input of [x,y]){
    input.onchange=()=>{
      if(!Number.isFinite(input.valueAsNumber) || Math.abs(input.valueAsNumber)>maxCoordinate){
        render()
        return error('Use coordinates from −16384 to 16384.')
      }
      replace(view.points[state.index].with(input===x?0:1,input.valueAsNumber))
    }
    input.onkeydown=e=>{if(e.key==='Enter') input.blur()}
  }
  $('delete').onclick=()=>{
    const points=state.points.toSpliced(state.index,1)
    update({points,index:Math.min(state.index,points.length-1),closed:state.closed && points.length>=3})
  }
  $('split').onclick=()=>{
    const {points,index,closed}=state
    const next=splitAfter(points,index,closed)
    if(next.some(p=>p.some(n=>Math.abs(n)>maxCoordinate))) return error('Split would exceed coordinate limits.')
    update({points:next,index:index+1})
  }
  $('corner').onclick=()=>replace(view.points[state.index].slice(0,2))
  $('smooth').onclick=()=>{
    const {index,closed}=state
    const points=view.points
    const p=points[index]
    const a=points[index-1]??(closed?points.at(-1):p)
    const b=points[index+1]??(closed?points[0]:p)
    const step=(a===p || b===p)?3:6
    const dx=coordinate((b[0]-a[0])/step),dy=coordinate((b[1]-a[1])/step)
    replace([p[0],p[1],-dx,-dy,dx,dy])
  }
  dialog.onkeydown=e=>{
    if(e.target.matches('input,select') || drag) return
    if((e.ctrlKey||e.metaKey) && e.key.toLowerCase()==='z'){
      e.preventDefault()
      $(e.shiftKey?'redo':'undo').click()
    }else if(e.key==='Delete' || e.key==='Backspace'){
      e.preventDefault()
      $('delete').click()
    }
  }
  const local=e=>new DOMPoint(e.clientX,e.clientY).matrixTransform(group.getScreenCTM().inverse())
  stage.onpointerdown=e=>{
    if(drag || e.button!==0 || !e.isPrimary) return
    if(target && !guides) return
    const start=local(e)
    const before=state
    if(target && e.target.hasAttribute('data-contour')){
      drag={id:e.pointerId,before,start,base:state,contour:view.points}
      stage.setPointerCapture(e.pointerId)
      return
    }
    const adding=!e.target.hasAttribute('data-handle')
    if(adding){
      if(pointTracks(state).length) return error('Freeze points before adding another anchor.')
      if(state.closed) return error('Uncheck Close path to add another anchor.')
      if(state.points.length===maxPoints) return error('Path point limit reached.')
      const points=[...state.points,[coordinate(start.x),coordinate(start.y)]]
      state={...state,points,index:points.length-1}
    }else state={...state,index:Number(e.target.dataset.index)}
    drag={id:e.pointerId,before,start,base:state,initial:(adding?state:view).points[state.index],adding,k:adding?4:Number(e.target.dataset.handle),x:e.clientX,y:e.clientY}
    stage.setPointerCapture(e.pointerId)
    render()
  }
  stage.onpointermove=e=>{
    if(!drag || e.pointerId!==drag.id) return
    const {base,start,k,adding}=drag
    if(drag.contour){
      const pos=local(e)
      const changed=changeContour(base,drag.contour,pos.x-start.x,pos.y-start.y)
      if(!changed) return error('Mask would exceed the coordinate limits.')
      state=changed
      return render()
    }
    if(adding && Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<3){
      state=base
      return render()
    }
    const pos=local(e)
    const p=[...drag.initial]
    if(k && p.length===2) p.push(0,0,0,0)
    p[k]=coordinate(p[k]+pos.x-start.x)
    p[k+1]=coordinate(p[k+1]+pos.y-start.y)
    if(k && (adding || e.shiftKey)){
      p[6-k]=-p[k]
      p[7-k]=-p[k+1]
    }
    state=movePoint(base,p)
    render()
  }
  stage.onpointerup=e=>{
    if(drag?.id!==e.pointerId) return
    const {before}=drag
    drag=null
    record(before)
  }
  function cancelDrag(){
    if(!drag) return
    state=drag.before
    drag=null
    render()
  }
  stage.onpointercancel=stage.onlostpointercapture=e=>{if(drag?.id===e.pointerId) cancelDrag()}
  $('apply').onclick=()=>{
    const {points,closed,tracks,frame}=state
    const values={points}
    if(closed || 'closed' in layer) values.closed=closed
    if(layer.tracks || Object.keys(tracks).length) values.tracks=tracks
    const op=existing?{op:'set',id:layer.id,values:target?maskValues(target,state):values}:
      {op:'add',layer:{...centered(layer,points,tracks),closed}}
    let result
    try{result=edit(doc,[op])}catch(reason){return error(reason.message)}
    const id=layer.id
    close()
    accept(result,id,frame)
  }
  return (snapshot,frame,id,review=false,mask=false)=>{
    doc=snapshot
    parent=parents(doc.layers).get(id)
    const index=doc.layers.findIndex(l=>l.id===id)
    existing=index!==-1
    layer=existing?doc.layers[index]:{type:'path',id,x:0,y:0,fill:'none',stroke:'#6954ef',
      strokeWidth:Math.max(1,Math.round(Math.min(doc.width,doc.height)/100)),points:[]}
    target=mask?layer:null
    guides=true
    bypass=false
    if(layer.locked || !mask && layer.type!=='path') return
    if(mask) layer=maskPath(target)
    $('mask-tools').hidden=!mask
    state={points:layer.points,closed:layer.closed??false,index:initialIndex(layer),tracks:layer.tracks??{},frame}
    if(mask) state.invert=target.mask?.invert??false
    at.max=range.max=doc.frames-1
    backdropFrame=frame
    $('title').textContent=mask?(review?'Adjust proposed mask':target.mask?'Edit mask':'Add mask'):review?'Adjust proposed path':existing?'Edit path':'Draw path'
    $('frame').textContent='Frame '+frame
    $('apply').textContent=review?'Apply edits':mask?'Apply mask':'Apply path'
    stage.innerHTML=svg(draftArtwork(),frame,sample,source)
    // Clip the reference artwork at the canvas edges, but leave handles
    // accessible outside them, including during Fit points.
    const backdrop=stage.firstElementChild
    backdrop.setAttribute('overflow','hidden')
    root=node('svg',{preserveAspectRatio:'xMidYMid meet'})
    stage.replaceChildren(root)
    root.append(backdrop)
    group=node('g',{})
    root.append(group)
    dialog.showModal()
    fit(false)
    render()
    if(mask && !target.mask){
      state.points=maskPreset(boundsForMask(root.firstElementChild,group,target,doc),true)
      state.index=0
      render()
    }
  }
}
