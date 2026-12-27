import {surface,render} from '../studio/view.js'
import {files} from '../studio/storage.js'
import {buffer} from '../studio/audio.js'
import {clamp} from '../studio/ui.js'
import {sounds,level} from './sound.js'
import {audible} from './model.js'

export function canvas(w,h){
  const c=document.createElement('canvas')
  c.width=w;c.height=h
  return c
}
export function stroke(ctx,s,base){
  ctx.save()
  ctx.lineCap=ctx.lineJoin='round'
  ctx.lineWidth=s.width
  ctx.strokeStyle=s.color
  if(s.mode!=='brush') ctx.globalCompositeOperation='destination-out'
  ctx.beginPath()
  const [x,y]=s.points
  ctx.moveTo(x,y);ctx.lineTo(x+.001,y)
  for(let i=2;i<s.points.length;i+=2) ctx.lineTo(s.points[i],s.points[i+1])
  ctx.stroke()
  if(s.mode==='restore'&&base){
    ctx.globalCompositeOperation='destination-over'
    // Only restore the brushed area, preserving previously erased regions.
    const mask=canvas(ctx.canvas.width,ctx.canvas.height),m=mask.getContext('2d')
    m.setTransform(ctx.getTransform());stroke(m,{...s,mode:'brush'},null)
    m.resetTransform();m.globalCompositeOperation='source-in'
    m.drawImage(base,0,0,mask.width,mask.height)
    ctx.save();ctx.resetTransform();ctx.drawImage(mask,0,0);ctx.restore()
  }
  ctx.restore()
}
function place(ctx,img,c){
  const {width:w,height:h}=ctx.canvas
  const f=Math.min(w/img.width,h/img.height)*c.scale/100
  ctx.save()
  ctx.globalAlpha=(c.opacity??c.level)/100
  ctx.drawImage(img,w*c.x/100-img.width*f/2,h*c.y/100-img.height*f/2,img.width*f,img.height*f)
  ctx.restore()
}
export function renderer(p){
  const view=surface(files),cache=new Map()
  let pending=Promise.resolve()
  // Movie elements seek asynchronously. Never start a second seek on the
  // same decoder while the previous frame is still being sampled.
  async function frame(id,t=0,limit=8192){
    const n=p.nodes.get(id)
    const f=Math.min(1,limit/Math.max(n.w,n.h))
    const w=Math.max(1,Math.round(n.w*f)),h=Math.max(1,Math.round(n.h*f))
    t=n.type==='image'?0:clamp(Math.floor(t),0,n.frames-1)
    const key=[id,t,w,h].join('/')
    if(cache.has(key)) return cache.get(key)
    const out=canvas(w,h),ctx=out.getContext('2d')
    if(n.clips){
      ctx.fillStyle='#000';ctx.fillRect(0,0,w,h)
      for(const c of n.clips.filter(c=>c.lane[0]==='V'&&c.at<=t&&c.at+c.length>t&&c.level)
        .sort((a,b)=>a.lane.localeCompare(b.lane))){
        place(ctx,await frame(c.ref,c.first+t-c.at,Math.ceil(Math.max(w,h)*c.scale/100)),c)
      }
    }else if(n.refs){
      const base=p.nodes.get(n.refs[0])
      if(n.op==='grade') ctx.filter='brightness('+n.brightness+'%) contrast('+n.contrast+'%) saturate('+n.saturation+'%)'
      if(n.op==='blur') ctx.filter='blur('+n.radius*f+'px)'
      if(t<base.frames||base.type==='image') ctx.drawImage(await frame(base.id,t,limit),0,0,w,h)
      ctx.filter='none'
      if(n.op==='overlay'){
        const top=p.nodes.get(n.refs[1])
        if(top.type==='image'||t<top.frames) place(ctx,await frame(top.id,t,limit),n)
      }
    }else{
      const img=n.file?await view.source(n,t,p.fps):null
      if(img) ctx.drawImage(img,0,0,w,h)
      if(n.strokes?.length){
        ctx.save();ctx.scale(w/n.w,h/n.h)
        for(const s of n.strokes) stroke(ctx,s,img)
        ctx.restore()
      }
    }
    cache.set(key,out)
    while(cache.size>12||cache.size>1&&[...cache.values()].reduce((sum,c)=>sum+c.width*c.height,0)>16000000) cache.delete(cache.keys().next().value)
    return out
  }
  return (id,t,limit)=>{
    const next=pending.then(()=>frame(id,t,limit))
    pending=next.catch(()=>{})
    return next
  }
}
export async function schedule(ctx,p,n,from=0,length=n.frames/p.fps){
  const plan=sounds(p,n,from,length)
  const clips=await Promise.all(plan.map(s=>buffer(s.file)))
  const nodes=[],start=ctx.currentTime
  for(const [i,s] of plan.entries()){
    const node=ctx.createBufferSource(),amp=ctx.createGain()
    node.buffer=clips[i]
    node.connect(amp).connect(ctx.destination)
    const at=start+s.at,end=s.from+s.length
    amp.gain.setValueAtTime(level(s,s.from),at)
    for(const t of [s.fadeIn,s.total-s.fadeOut,end]){
      if(t>s.from&&t<=end) amp.gain.linearRampToValueAtTime(level(s,t),at+t-s.from)
    }
    node.start(at,Math.max(0,s.offset),s.length)
    nodes.push(node)
  }
  return {start,stop:()=>nodes.forEach(n=>n.stop())}
}
export async function audioMix(p,n){
  const length=n.op==='audio'?(n.end-n.start)/1000:n.frames/p.fps
  if(length>690) throw Error('WAV export is limited to 690 seconds')
  const ctx=new OfflineAudioContext(2,Math.max(1,Math.round(48000*length)),48000)
  await schedule(ctx,p,n)
  return ctx.startRendering()
}
export function wav(sound){
  const bytes=new Uint8Array(44+4*sound.length),v=new DataView(bytes.buffer)
  const put=(i,text)=>bytes.set(new TextEncoder().encode(text),i)
  put(0,'RIFF');put(8,'WAVEfmt ');put(36,'data')
  for(const [i,x] of [[4,bytes.length-8],[16,16],[24,48000],[28,192000],[40,bytes.length-44]]) v.setUint32(i,x,true)
  for(const [i,x] of [[20,1],[22,2],[32,4],[34,16]]) v.setUint16(i,x,true)
  for(let ch=0;ch<2;ch++){
    const a=sound.getChannelData(ch)
    for(let i=0;i<a.length;i++) v.setInt16(44+i*4+ch*2,clamp(a[i],-1,1)*32767,true)
  }
  return new Blob([bytes],{type:'audio/wav'})
}
export function movie(p,n,draw,progress,signal){
  const branch={length:n.frames,layers:audible(n)?[{track:'A',level:1}]:[]}
  return render(branch,p,files,progress,signal,{
    width:n.w,height:n.h,schedule:ctx=>schedule(ctx,p,n),
    async draw(ctx,t){ctx.drawImage(await draw(n.id,t),0,0)}
  })
}
