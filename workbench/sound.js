import {audible} from './model.js'

// Intersect every placement with the requested parent interval. 'at' is in
// destination seconds, 'from' is local to this node, never a global playhead.
export function sounds(p,node,from=0,duration=node.frames/p.fps){
  const out=[]
  let budget=100000
  function walk(n,at,from,length,gain){
    if(--budget<0) throw Error('Too many simultaneous inputs')
    if(!audible(n)||!gain) return
    length=Math.min(length,n.frames/p.fps-from)
    if(length<=0) return
    if(n.clips){
      for(const c of n.clips){
        const start=c.at/p.fps,stop=start+c.length/p.fps
        const begin=Math.max(start,from),end=Math.min(stop,from+length)
        if(end>begin) walk(p.nodes.get(c.ref),at+begin-from,c.first/p.fps+begin-start,end-begin,gain*c.level/100)
      }
    }else if(n.refs){
      walk(p.nodes.get(n.refs[0]),at,from,length,gain*(n.gain??100)/100)
      if(n.op==='mix') walk(p.nodes.get(n.refs[1]),at,from,length,gain*n.level/100)
    }else{
      const total=n.op==='audio'?(n.end-n.start)/1000:n.frames/p.fps
      length=Math.min(length,total-from)
      if(length>0) out.push({file:n.file,at,from,length,total,offset:from+(n.start??0)/1000,
        gain:gain*(n.gain??100)/100,fadeIn:Math.min(total/2,(n.fadeIn||0)/1000),fadeOut:Math.min(total/2,(n.fadeOut||0)/1000)})
    }
  }
  walk(node,0,from,duration,1)
  return out
}
export const level=(s,t)=>s.gain*Math.max(0,Math.min(1,s.fadeIn?t/s.fadeIn:1,s.fadeOut?(s.total-t)/s.fadeOut:1))
