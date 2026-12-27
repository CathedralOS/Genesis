import {compiled,execute} from './core.js'

// Web Audio schedules the source ranges returned by the Omega mixer plan.
// A row stores a node offset, gain in millionths, then three 64-bit tick counts.
export function sounds(p,node,from=0,duration=node.frames/p.fps){
  const {table,nodes,index,offsets}=compiled(p)
  const ticks=p.fps*48000
  for(let capacity=32;capacity<=131072;capacity*=2){
    const work=new Uint32Array(table.length+8*capacity)
    const view=new DataView(work.buffer)
    const seconds=pos=>Number(view.getBigUint64(pos*4,true))/ticks
    const time=(pos,value)=>view.setBigUint64(pos*4,BigInt(Math.round(value*ticks)),true)
    const begin=table.length
    work.set(table)
    work[0]=6;work[5]=table.byteLength
    work.set([offsets.get(node.id),1000000],begin)
    time(begin+4,from);time(begin+6,duration)
    execute(work)
    if(work[0]===10) continue
    if(work[0]) throw Error('Invalid audio range')
    const out=[]
    for(let i=begin;i<work[5]/4;i+=8){
      const source=nodes[index(work[i])]
      if(!source.file||(source.op!=='audio'&&!source.sound)||!seconds(i+6)) continue
      const total=source.op==='audio'?(source.end-source.start)/1000:source.frames/p.fps
      out.push({file:source.file,at:seconds(i+2),from:seconds(i+4),length:seconds(i+6),total,
        offset:seconds(i+4)+(source.start??0)/1000,gain:work[i+1]*(source.gain??100)/100000000,
        fadeIn:Math.min(total/2,(source.fadeIn||0)/1000),fadeOut:Math.min(total/2,(source.fadeOut||0)/1000)})
    }
    return out
  }
  throw Error('Too many simultaneous audio inputs')
}
export const level=(s,t)=>s.gain*Math.max(0,Math.min(1,s.fadeIn?t/s.fadeIn:1,s.fadeOut?(s.total-t)/s.fadeOut:1))
