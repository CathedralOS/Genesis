import {surface,render} from '../studio/view.js'
import {files} from '../studio/storage.js'
import {drawTitle} from './titles.js'
import {writeWave} from './wave.js'
import {buffer,mixWindow} from '../studio/audio.js'
import {picturePlan,pixels} from './core.js'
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
// Canvas supplies the decoder, font and path rasterizers and a display
// surface. Omega chooses the active inputs, blend order and source frames.
function layer(canvas,source,placement){
  const {width:w,height:h}=canvas
  if(!placement)return source
  const f=Math.min(w/source.width,h/source.height)*placement.scale/100
  if(f===1&&placement.x===50&&placement.y===50&&source.width===w&&source.height===h)return source
  const resized=document.createElement('canvas')
  resized.width=w;resized.height=h
  resized.getContext('2d').drawImage(source,w*placement.x/100-source.width*f/2,h*placement.y/100-source.height*f/2,source.width*f,source.height*f)
  return resized
}

export function renderer(p){
  const view=surface(files),cache=new Map(),identities=new WeakMap()
  let pending=Promise.resolve(),serial=0,area=0
  async function frame(id,t=0,limit=8192){
    const jobs=picturePlan(p,id,t)
    jobs[0].limit=limit
    for(const job of jobs){
      const n=job.node
      job.factor=Math.min(1,job.limit/Math.max(n.w,n.h))
      job.w=Math.max(1,Math.round(n.w*job.factor))
      job.h=Math.max(1,Math.round(n.h*job.factor))
      for(let i=job.first;i<job.end;i++){
        const child=jobs[i],slot=child.slot
        child.place=n.clips?n.clips[slot]:slot===1?n:null
        child.limit=n.clips?Math.ceil(Math.max(job.w,job.h)*child.place.scale/100):job.limit
      }
    }
    for(let pos=jobs.length-1;pos>=0;pos--){
      const job=jobs[pos],{node:n,w,h,time}=job
      const children=jobs.slice(job.first,job.end)
      const key=[n.id,w,h,n.op==='video'?time:0,...children.map(j=>j.edge+':'+identities.get(j.image))].join('/')
      if(cache.has(key)){
        job.image=cache.get(key)
        continue
      }
      const out=canvas(w,h),ctx=out.getContext('2d',{willReadFrequently:true})
      if(n.op==='title') drawTitle(ctx,n)
      else if(n.clips||n.refs){
        if(n.clips){ctx.fillStyle='#000';ctx.fillRect(0,0,w,h)}
        let rgba
        for(const child of children){
          const img=layer(out,child.image,child.place)
          if(!child.place) ctx.drawImage(img,0,0,w,h)
          else{
            rgba??=ctx.getImageData(0,0,w,h)
            const top=img.getContext('2d').getImageData(0,0,w,h)
            pixels(4,[child.place.opacity??child.place.level],rgba.data,top.data)
          }
        }
        if(n.op==='grade'||n.op==='blur'){
          rgba??=ctx.getImageData(0,0,w,h)
          if(n.op==='grade') pixels(3,[n.brightness,n.contrast,n.saturation],rgba.data)
          else pixels(5,[w,h,Math.round(n.radius*job.factor)],rgba.data)
        }
        if(rgba) ctx.putImageData(rgba,0,0)
      }else{
        const img=n.file?await view.source(n,time,p.fps):null
        if(img)ctx.drawImage(img,0,0,w,h)
        if(n.strokes?.length){
          ctx.save();ctx.scale(w/n.w,h/n.h)
          for(const s of n.strokes) stroke(ctx,s,img)
          ctx.restore()
        }
      }
      job.image=out
      identities.set(out,++serial)
      cache.set(key,out);area+=w*h
      while(cache.size>12||cache.size>1&&area>16000000){
        const first=cache.keys().next().value,old=cache.get(first)
        area-=old.width*old.height;cache.delete(first)
      }
    }
    return jobs[0].image
  }
  // Never issue overlapping seeks to a shared video decoder.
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
export function wave(p,n,count,out,progress,signal){
  const prepare=(ctx,from,length)=>schedule(ctx,p,n,from,length)
  return writeWave(count,(start,size)=>mixWindow(start,size,prepare),out,progress,signal)
}
export function movie(p,n,draw,out,progress,signal){
  const branch={length:n.frames,layers:audible(n)?[{track:'A',level:1}]:[]}
  return render(branch,p,files,progress,signal,{
    width:n.w,height:n.h,out,schedule:(ctx,from,length)=>schedule(ctx,p,n,from,length),
    async draw(ctx,t){ctx.drawImage(await draw(n.id,t),0,0)}
  })
}
