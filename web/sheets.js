import {svg} from '../src/render.js'
import {paint,encode} from './canvas.js'
import {cutFrames,previewView,evenlySpaced,frameList,layout,sheetMarkup,maxTiles} from '../src/sheet.js'

function sheetScope(only){
  if(only===undefined) return {title:'Whole composition'}
  if(only.mask) return {title:'Mask only · '+only.mask+' silhouette',filename:'Genesis-mask'}
  if(only.timing) return {title:'Timing · '+only.timing.join(', ')+' on gray',filename:'Genesis-timing'}
  if(only.group) return {title:'Group motion · '+only.group+' on gray',filename:'Genesis-group'}
  if(only.palette) return {title:'Palette only · Swatches',filename:'Genesis-palette'}
  if(only.layout) return {title:'Layout · '+only.layout.join(', ')+' on gray',filename:'Genesis-layout'}
  if(Array.isArray(only)) return {title:'Text only · '+only.join(', ')+' on gray',filename:'Genesis-text'}
  if(only.layers) return {title:'Only '+only.layers.join(', ')+' on gray',filename:'Genesis-layers'}
  return {title:'Only '+only+' on gray',filename:'Genesis-layer'}
}

// Each open captures its own project and scope. Changes to the frame list
// cancel the previous job and revoke its download before rendering again.
export function contactSheets(sample,download) {
  const $=id=>document.getElementById(id)
  const dialog=$('sheet-dialog'),fields=$('sheet-frames'),preview=$('sheet-preview')
  const save=$('sheet-save'),status=$('sheet-status'),compare=$('sheet-compare')
  let session,job,url,timer
  function reset(){
    clearTimeout(timer)
    job?.abort()
    if(url) URL.revokeObjectURL(url)
    url=null
    save.disabled=true
    save.onclick=null
    preview.hidden=true
    preview.removeAttribute('src')
  }
  function close(){
    reset()
    session=null
    dialog.close()
  }
  $('sheet-close').onclick=close
  dialog.oncancel=e=>{e.preventDefault();close()}

  function update(delay=0){
    reset()
    const {original,proposal,showOriginal,only}=session
    const view=proposal && !showOriginal?proposal:original
    const part=proposal?(showOriginal?'Original':'Proposal'):''
    compare.textContent=showOriginal?'Show proposal':'Show original'
    const {title,filename}=sheetScope(only)
    $('sheet-scope').textContent=[part,title].filter(Boolean).join(' · ')
    const keys=[...new Set(view.layers.filter(l=>!l.hidden).flatMap(l=>
      Object.values(l.tracks||{}).flat().map(k=>k.frame)))].sort((a,b)=>a-b)
    for(const [id,name,times] of [['sheet-keys','Keyframes',keys],['sheet-cuts','Cuts',cutFrames(view)]]){
      const preset=$(id)
      preset.disabled=!times.length || times.length>maxTiles
      preset.textContent=name+' ('+times.length+')'
      preset.onclick=()=>{fields.value=times.join(', ');update()}
    }
    let grid
    try{
      grid=layout(view,frameList(fields.value))
    }catch(error){status.textContent=error.message;return}
    status.textContent='Rendering '+grid.tiles.length+' frames…'
    job=new AbortController()
    const {signal}=job
    timer=setTimeout(async()=>{
      const canvas=document.createElement('canvas')
      canvas.width=grid.width
      canvas.height=grid.height
      const drawing=markup=>new Blob([markup],{type:'image/svg+xml'})
      try{
        await paint(canvas,drawing(sheetMarkup(view,grid)))
        for(const tile of grid.tiles){
          signal.throwIfAborted()
          const picture=drawing(svg(view,tile.frame,sample,undefined,tile))
          await paint(canvas,picture,tile.x,tile.y,tile.width,tile.height)
        }
        signal.throwIfAborted()
        const result=await encode(canvas)
        signal.throwIfAborted()
        url=URL.createObjectURL(result)
        preview.src=url
        preview.hidden=false
        status.textContent=grid.width+' × '+grid.height+' px · '+view.fps+' fps'
        const suffix=(part?'-'+part.toLowerCase():'')+'-sheet.png'
        save.onclick=()=>download(result,suffix,filename)
        save.disabled=false
      }catch(error){
        if(!signal.aborted) status.textContent=error.message
      }
    },delay)
  }
  fields.oninput=()=>update(220)
  $('sheet-even').onclick=()=>{fields.value=evenlySpaced(session.original).join(', ');update()}
  compare.onclick=()=>{session.showOriginal=!session.showOriginal;update()}
  return (doc,only,proposal,showOriginal=false)=>{
    const original=previewView(doc,only)
    session={original,only,proposal:proposal && previewView(proposal,only,doc),showOriginal}
    fields.value=evenlySpaced(original).join(', ')
    compare.hidden=!proposal
    dialog.showModal()
    update()
  }
}
