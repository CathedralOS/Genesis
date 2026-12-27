// A title is a transparent image source. Tracks supply timing, so one title
// can be reused by several timelines without duplicating its wording.
export const fonts=['sans-serif','serif','monospace']
export const alignments=['left','center','right']
export function titleNode(id,label,w=1280,h=720){
  return {id,op:'title',label,w,h,lines:[label],family:'sans-serif',weight:700,
    size:Math.max(1,Math.round(h*.10)),color:'#ffffff',align:'center',x:50,y:50}
}
export function drawTitle(ctx,n){
  ctx.save()
  ctx.scale(ctx.canvas.width/n.w,ctx.canvas.height/n.h)
  ctx.textAlign=n.align
  ctx.textBaseline='middle'
  ctx.font=n.weight+' '+n.size+'px '+n.family
  ctx.fillStyle=n.color
  const mid=(n.lines.length-1)/2
  for(const [i,line] of n.lines.entries()) ctx.fillText(line,n.x*n.w/100,n.y*n.h/100+(i-mid)*n.size*1.2)
  ctx.restore()
}
export function insertTitle(p,cut,n,at){
  const end=Math.max(at+1,Math.min(at+3*p.fps,cut.clips.length?cut.frames:at+3*p.fps))
  const occupied=cut.clips.filter(c=>c.lane[0]==='V'&&c.at<end&&c.at+c.length>at)
  const track=Math.max(1,...occupied.map(c=>Number(c.lane.slice(1))))+1
  if(track>9) throw Error('The top picture track is occupied at the playhead')
  p.nodes.set(n.id,n)
  cut.clips.push({ref:n.id,lane:'V'+track,at,level:100,x:50,y:50,scale:100,rule:'hold trim 0..'+(end-at)})
}
