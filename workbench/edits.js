// Plain text handoff to any local worker. Input revisions follow the project's
// immutable media names and pixel-affecting decisions, never the UI layout.
export function brief(n,count,cents,note){
  if(n?.type!=='image'||n.stale) throw Error('Choose a current image as the edit source')
  if(!/^[1-9]\d{0,3}$/.test(count)||!/^(0|[1-9]\d{0,7})$/.test(cents)) throw Error('Invalid quantity or price')
  if(!note||note.trim()!==note||note.length>2000||/[\x00-\x1f\x7f]/.test(note)) throw Error('Use one line of instructions, up to 2,000 characters')
  return ['genesis-edit 1','source '+n.id,'revision '+n.revision,'size '+n.w+' '+n.h,
    'count '+count,'unit-cents '+cents,'estimate-cents '+count*cents,
    'input source.png','mask mask.png white-edits-black-preserves','return full-frame-png',
    'instruction '+note,''].join('\n')
}
export function checkBrief(p,text,quantity){
  const raw=text.replaceAll('\r\n','\n'),rows=raw.split('\n')
  if(rows.length!==12) throw Error('Invalid edit request')
  const ref=rows[1]?.slice(7),n=p.nodes.get(ref)
  if(!n||n.stale||n.revision!==rows[2]?.slice(9)) throw Error('Edit source changed. Request a fresh edit.')
  const count=rows[4].slice(6),cents=rows[5].slice(11),note=rows[10]?.slice(12)
  if(brief(n,count,cents,note)!==raw) throw Error('Invalid edit request')
  if(quantity<1||quantity>Number(count)) throw Error('Choose 1–'+count+' finished PNG files')
  return {ref,receipt:n.revision,cents:Number(cents),note}
}
export function attach(p,n,origin){
  const src=p.nodes.get(origin.ref)
  if(n.op!=='image'||!n.file.endsWith('.png')||n.w!==src.w||n.h!==src.h)
    throw Error('Return a full-size '+src.w+' × '+src.h+' PNG')
  n.origin=origin
}
// Never replace provenance, only editable uses. A replacement is forbidden
// if reaching that use again could form a cycle.
export function consumers(p,source){
  return [...p.used.get(source)].map(id=>p.nodes.get(id)).filter(n=>!n.origin)
}
export function substitute(p,result,target){
  const n=p.nodes.get(result)
  if(!n?.origin||n.stale) throw Error('Choose a current result')
  const source=n.origin.ref
  let changed=0
  for(const use of consumers(p,source)){
    if(target!=='*'&&target!==use.id) continue
    if(use.clips){
      for(const clip of use.clips) if(clip.ref===source){clip.ref=result;changed++}
    }else{
      use.refs=use.refs.map(ref=>{
        if(ref!==source) return ref
        changed++;return result
      })
    }
  }
  if(!changed) throw Error('No matching uses')
  return changed
}
