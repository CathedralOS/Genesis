import {propose} from './document.js'

// A review is a projection of a valid reply. Keep original indices so
// interleaved key edits replay in order, even if selected in reverse.
export async function reviewProposal(doc,reply,scope,sample){
  const patch=structuredClone(reply)
  const full=await propose(doc,patch,scope,sample)
  const rows=[],tracks=new Map()
  const links=patch.ops.map((op,index)=>{
    function add(kind,property){
      const row={number:rows.length+1,kind,id:op.id??op.layer?.id,property,frames:[],edits:[]}
      rows.push(row)
      return row
    }
    if(op.op==='set'){
      return Object.entries(op.values).map(([name,value])=>{
        const row=add('field',name)
        row.edits.push({index,value})
        if(name==='span') row.frames.push(value.first,value.last)
        if(name==='tracks') for(const keys of Object.values(value)) for(const k of keys) row.frames.push(k.frame)
        return row.number
      })
    }
    let row
    if(['key','retime','unkey'].includes(op.op) && op.property!==undefined){
      const key=JSON.stringify([op.id,op.property])
      row=tracks.get(key)
      if(!row){
        row=add('track',op.property)
        tracks.set(key,row)
      }
    }else row=add(op.op)
    row.edits.push({index,operation:op})
    if(op.op==='roll') row.frames.push(op.from-1,op.from,op.to-1,op.to)
    if(op.op==='split') row.frames.push(op.frame-1,op.frame)
    if(op.op==='retime') row.frames.push(op.from,op.to)
    if(op.op==='key' || op.op==='unkey') row.frames.push(op.frame)
    if(op.op==='pace') row.frames.push(...op.markers.flat())
    return row.number
  })
  for(const row of rows) row.frames=[...new Set(row.frames.filter(Number.isInteger))].sort((a,b)=>a-b)
  async function select(numbers){
    if(!Array.isArray(numbers) || !numbers.length) throw Error('Choose at least one edit')
    const keep=new Set(numbers)
    if(keep.size!==numbers.length || numbers.some(n=>!Number.isInteger(n) || n<1 || n>rows.length))
      throw Error('Choose distinct edit numbers from 1 to '+rows.length)
    const ops=[]
    for(const [i,op] of patch.ops.entries()){
      if(op.op!=='set'){
        if(keep.has(links[i])) ops.push(op)
        continue
      }
      const fields=Object.entries(op.values).filter((_,j)=>keep.has(links[i][j]))
      if(fields.length) ops.push({...op,values:Object.fromEntries(fields)})
    }
    const selected=structuredClone({base:patch.base,ops})
    // Never merge a result into a preview. Dependencies, scope, constraints
    // and the revision must all still hold against the original project.
    return {patch:selected,doc:await propose(doc,selected,scope,sample)}
  }
  return {items:structuredClone(rows),full,select}
}
