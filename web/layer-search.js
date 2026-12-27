import {shareable,paintable,paints} from '../src/document.js'

const kinds={group:'Group',text:'Text',path:'Path',rect:'Rectangle',ellipse:'Ellipse',image:'Image'}
const filters={...kinds,animated:'Animated',still:'Static',hidden:'Hidden',locked:'Locked',editable:'Editable'}
export function matchesLayer(layer,query='',kind=''){
  if(kind==='animated' || kind==='still'){
    const moving=!!(layer.draw || layer.entrance || layer.span || Object.keys(layer.tracks??{}).length)
    if(moving!==(kind==='animated')) return false
  }else if(kind==='locked' || kind==='hidden'){
    if(!layer[kind]) return false
  }else if(kind==='editable'){
    if(!shareable(layer)) return false
  }else if(kind && layer.type!==kind) return false
  const terms=query.trim().toLowerCase().split(/\s+/)
  const fields=[layer.id,layer.mask && (layer.mask.invert?'mask inverted':'mask'),layer.name,layer.text,layer.type,kinds[layer.type],layer.fill?.type,layer.stroke?.type,
    (layer.fill?.stops || layer.stroke?.stops) && 'gradient',...Object.values(paints(layer))]
    .filter(Boolean).join(' ').toLowerCase()
  return terms.every(term=>fields.includes(term))
}

export function layerSearch(prefix,onFilter){
  const $=suffix=>document.getElementById(prefix+'-'+suffix)
  const query=$('search'),kind=$('kind'),chip=$('chip')
  const share=prefix!=='layer'
  for(const [value,label] of Object.entries(filters)){
    if(share && ['group','hidden','locked','editable'].includes(value)) continue
    kind.add(new Option(label,value))
  }
  function read(){
    return {query:query.value,kind:kind.value}
  }
  function write(value={}){
    query.value=value.query??''
    kind.value=value.kind??''
    update()
  }
  function update(){
    chip.hidden=!kind.value
    chip.querySelector('span').textContent=filters[kind.value]??''
    kind.title=kind.value?'Filter · '+filters[kind.value]:'Filter layers'
  }
  function clear(){write();onFilter()}
  chip.onclick=()=>{kind.value='';update();onFilter()}
  query.oninput=onFilter
  kind.onchange=()=>{update();onFilter()}
  query.onkeydown=e=>{
    if(e.key==='Escape' && (query.value || kind.value)){
      e.preventDefault()
      clear()
    }
  }
  return {read,write,clear,active:()=>!!(query.value.trim() || kind.value),
    match:layer=>matchesLayer(layer,query.value,kind.value)}
}

// Filtering never changes the checked set. Take a fresh list every time the
// sharing mode changes. Checked rows outside the query still count.
export function layerPicker(changed,prefix='share'){
  const $=id=>document.getElementById(prefix+'-'+id)
  if(prefix!=='share'){
    const copy=document.getElementById('share-options').cloneNode(true)
    for(const tag of [copy,...copy.querySelectorAll('[id]')]) tag.id=tag.id.replace(/^share-/,prefix+'-')
    copy.hidden=false
    for(const tag of copy.querySelectorAll('[aria-label]')) tag.setAttribute('aria-label',tag.getAttribute('aria-label').replace('to share','to arrange'))
    $('options').replaceWith(copy)
  }
  const list=$('layers'),review=$('review'),all=$('all'),none=$('none')
  const search=layerSearch(prefix,filter)
  let rows=[],checking=false
  const picked=()=>rows.filter(row=>row.box.checked)
  function filter(){
    const total=picked().length
    if(!total) checking=false
    let shown=0,unchecked=0,excluded=0
    for(const {layer,label,box} of rows){
      label.hidden=checking?!box.checked:!search.match(layer)
      if(!label.hidden){
        shown++
        if(!box.checked) unchecked++
      }else if(box.checked) excluded++
    }
    review.textContent=checking?'Back to list':'Review '+total
    review.disabled=none.disabled=!total
    review.setAttribute('aria-pressed',checking)
    $('filters').hidden=all.hidden=checking
    all.disabled=!unchecked
    all.textContent='Select shown ('+shown+')'
    $('count').textContent=total+' selected'+(excluded?' · '+excluded+' outside filter':'')
    $('empty').hidden=!!shown
  }
  function change(){filter();changed()}
  list.onchange=change
  all.onclick=()=>{
    for(const {box,label} of rows) if(!label.hidden) box.checked=true
    change()
  }
  none.onclick=()=>{
    for(const {box} of rows) box.checked=false
    change()
  }
  review.onclick=()=>{checking=!checking;filter();list.scrollTop=0}
  function reset(layers=[],value={},palette=false,selected=[],timing=false){
    checking=false
    const kind=$('kind')
    if(timing && !kind.querySelector('option[value=group]')) kind.add(new Option('Group','group'))
    if(!timing) kind.querySelector('option[value=group]')?.remove()
    search.write(value)
    rows=(timing?layers:layers.filter(palette?paintable:shareable)).toReversed().map(layer=>{
      const label=document.createElement('label'),box=document.createElement('input')
      const id=document.createElement('b'),name=document.createElement('span')
      box.type='checkbox'
      box.value=layer.id
      box.checked=selected.includes(layer.id)
      box.setAttribute('aria-label',layer.id)
      id.textContent=layer.id
      name.textContent=[kinds[layer.type],layer.members?layer.members.length+' members':'',layer.name,layer.text].filter(Boolean).join(' · ')
      label.title=layer.id+' · '+name.textContent
      if(palette){
        for(const hex of Object.values(paints(layer)).reverse()){
          const chip=document.createElement('i')
          chip.style.backgroundColor=hex
          chip.title=hex
          name.prepend(chip)
        }
      }
      label.append(box,id,name)
      return {layer,label,box}
    })
    list.replaceChildren(...rows.map(row=>row.label))
    list.scrollTop=0
    filter()
  }
  function toggle(id){
    const row=rows.find(row=>row.layer.id===id)
    if(!row) return false
    row.box.checked=!row.box.checked
    change()
    return true
  }
  return {reset,toggle,ids:()=>picked().map(row=>row.layer.id)}
}
