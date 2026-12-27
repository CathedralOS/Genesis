import {svg,inlineSvg} from '../src/render.js'
import {includeContext} from '../src/output.js'
import {proofGrid,sheetMarkup} from '../src/sheet.js'
import {paint,encode} from './canvas.js'

// Measure the browser's own glyph layout. Check visible template text in
// composition coordinates before clipping. A mask or an intentional entrance
// can make this advisory, so never reject a batch on these measurements.
function checkText(node,doc,frame,sample,keys){
  if(!keys.size) return []
  const {width,height,frames,fps}=doc
  const layers=doc.layers.filter(l=>keys.has(l.id))
  const view=includeContext(doc,{width,height,frames,fps,layers,transparent:true})
  node.innerHTML=inlineSvg(view,frame,sample)
  const edges=new Map()
  for(const text of node.querySelectorAll('text')){
    const group=text.closest('[data-layer]')
    const stroked=group.getAttribute('stroke')!=='none' && Number(group.getAttribute('stroke-width'))>0
    if(group.closest('[opacity="0"]') || !stroked && group.getAttribute('fill')==='none') continue
    const key=keys.get(group.dataset.layer)
    const {x,y,width:w,height:h}=text.getBBox()
    if(!w || !h) continue
    const matrix=text.getCTM()
    const add=edge=>{
      if(!edges.has(key)) edges.set(key,new Set())
      edges.get(key).add(edge)
    }
    for(const a of [x,x+w]) for(const b of [y,y+h]){
      const p=new DOMPoint(a,b).matrixTransform(matrix)
      if(p.x<-.5) add('left')
      if(p.y<-.5) add('top')
      if(p.x>width+.5) add('right')
      if(p.y>height+.5) add('bottom')
    }
  }
  node.replaceChildren()
  return [...edges].map(([key,sides])=>({key,edges:[...sides]}))
}

const drawing=markup=>new Blob([markup],{type:'image/svg+xml'})
const json=value=>new Blob([JSON.stringify(value)],{type:'application/json'})
const el=(tag,label)=>{
  const node=document.createElement(tag)
  if(label!==undefined) node.textContent=label
  return node
}

export function proofEditor({sample,download,choose}){
  const $=id=>document.getElementById('proof-'+id)
  const dialog=$('dialog'),time=$('time'),status=$('status'),art=$('art'),list=$('list')
  let live,job,timer
  function reset(){
    clearTimeout(timer)
    job?.abort()
    $('save').disabled=$('notes').disabled=true
    $('save').onclick=$('notes').onclick=null
    $('measure').replaceChildren()
    art.replaceChildren()
    list.replaceChildren()
  }
  function close(){
    reset()
    live=null
    dialog.close()
  }
  $('close').onclick=close
  dialog.oncancel=e=>{e.preventDefault();close()}

  function selected(){
    const count=live.included.size
    $('keep').disabled=!count
    $('keep').textContent='Save selection ('+count+')'
  }
  $('keep').onclick=()=>{
    const {batch,included}=live
    download(json({base:batch.base,variants:batch.variants.filter((_,i)=>included.has(i))}),'-selected.variants.json')
  }

  function show(grid,canvas,issues){
    art.style.setProperty('--ratio',grid.width/grid.height)
    art.append(canvas)
    const {batch,included}=live
    grid.tiles.forEach(({label,left,y,cell,height},i)=>{
      const edit=()=>{
        const frame=grid.proof,field=issues[i][0]?.key
        close()
        choose(i,frame,field)
      }
      const name=(i+1)+' · '+label
      const target=el('button')
      target.setAttribute('aria-label','Edit '+name)
      target.title=name
      target.onclick=edit
      Object.assign(target.style,{left:left/grid.width*100+'%',top:y/grid.height*100+'%',
        width:cell/grid.width*100+'%',height:(height+34)/grid.height*100+'%'})
      art.append(target)
      const item=el('div'),check=el('input'),button=el('button')
      check.type='checkbox'
      check.checked=included.has(i)
      check.setAttribute('aria-label','Include '+name)
      check.onchange=()=>{
        if(check.checked) included.add(i)
        else included.delete(i)
        selected()
      }
      button.onclick=edit
      button.title='Edit '+name
      button.append(el('b',name))
      for(const {key,edges} of issues[i]) button.append(el('small',key+' · '+edges.join(', ')+' edge'))
      item.append(check,button)
      list.append(item)
    })
    const warnings=issues.flatMap((fields,i)=>fields.length?[{variant:i+1,fields}]:[])
    status.textContent=warnings.length?'Check text in '+warnings.length+' of '+issues.length+' versions':
      live.keys.size?'No text edge warnings at this frame':'No text fields to check'
    status.classList.toggle('warning',!!warnings.length)
    $('notes').disabled=!warnings.length
    $('notes').onclick=()=>download(json({base:batch.base,frame:grid.proof,warnings,
      instruction:'Review these possible text overflows in the numbered variants. Shorten the listed wording to fit. Keep the same order, other values and base. Return the complete variants JSON.'}),'-proof.notes.json','Genesis')
    $('save').disabled=false
    $('save').onclick=async()=>{
      try{
        const result=await encode(canvas)
        if(art.contains(canvas)) download(result,'-proof-'+grid.proof+'.png')
      }catch(error){if(art.contains(canvas)) status.textContent=error.message}
    }
  }
  function render(delay=0){
    reset()
    const {doc,rows,batch,keys}=live
    const frame=Number(time.value)
    const grid=proofGrid(doc,batch.variants.map(r=>r.name),frame)
    $('at').textContent=frame+' / '+time.max
    status.classList.remove('warning')
    status.textContent='Preparing proof…'
    job=new AbortController()
    const {signal}=job
    timer=setTimeout(async()=>{
      try{
        const canvas=el('canvas')
        canvas.width=grid.width
        canvas.height=grid.height
        await paint(canvas,drawing(sheetMarkup(doc,grid)))
        const issues=[]
        for(const [i,tile] of grid.tiles.entries()){
          signal.throwIfAborted()
          const next=rows[i].doc
          status.textContent='Checking '+(i+1)+' / '+rows.length
          issues.push(checkText($('measure'),next,frame,sample,keys))
          const picture=drawing(svg(next,frame,sample,undefined,tile))
          await paint(canvas,picture,tile.x,tile.y,tile.width,tile.height)
        }
        signal.throwIfAborted()
        show(grid,canvas,issues)
      }catch(error){
        if(!signal.aborted) status.textContent=error.message
      }
    },delay)
  }
  time.oninput=()=>render(130)
  return (prepared,batch,rows,frame)=>{
    const keys=new Map()
    for(const {key,targets} of prepared.template.fields)
      for(const [id,prop] of targets) if(prop==='text') keys.set(id,key)
    live={doc:prepared.doc,keys,batch,rows,included:new Set(rows.keys())}
    time.max=live.doc.frames-1
    time.value=frame
    selected()
    dialog.showModal()
    render()
  }
}
