import {paints} from '../src/paint.js'
// Only proposed properties get controls. Keep both starting colors available
// while the application owns the draft and the final undo transaction.
export function colorReview(container,original,ops,update){
  for(const {id,values} of ops){
    const layer=original.layers.find(l=>l.id===id)
    for(const [property,suggested] of Object.entries(values)){
      const before=paints(layer)[property]
      const key=id+'.'+property
      const row=document.createElement('div')
      row.className='paint-edit'
      const label=document.createElement('b')
      label.textContent=label.title=key
      const picker=document.createElement('input')
      picker.type='color'
      picker.setAttribute('aria-label','Pick '+key)
      const hex=document.createElement('input')
      hex.type='text'
      hex.spellcheck=false
      hex.maxLength=7
      hex.setAttribute('aria-label',key)
      function show(color){
        hex.value=picker.value=color
        picker.title='Adjust '+key+' · '+color
      }
      function choose(color){
        update(id,property,color)
        show(color)
      }
      function swatch(name,color){
        const button=document.createElement('button')
        button.title=name+' '+key+' · '+color
        button.setAttribute('aria-label',button.title)
        button.style.backgroundColor=color
        button.onclick=()=>choose(color)
        return button
      }
      picker.oninput=()=>choose(picker.value)
      hex.onchange=()=>{
        if(/^#[0-9a-fA-F]{6}$/.test(hex.value)) choose(hex.value)
        else hex.value=picker.value
      }
      hex.onkeydown=e=>{
        if(e.key==='Escape') hex.value=picker.value
        if(e.key==='Enter' || e.key==='Escape') hex.blur()
      }
      show(suggested)
      row.append(label,swatch('Original',before),swatch('Proposed',suggested),picker,hex)
      container.append(row)
    }
  }
}
