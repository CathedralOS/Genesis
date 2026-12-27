import {movie} from './project.js'
import {opus,schedule} from './audio.js'
import {sink} from './output.js'
import {webmMux} from '../web/webm.js'

export function surface(files){
  const cache=new Map()
  function load(file){
    if(cache.has(file)) return cache.get(file)
    // Avoid retaining a decoder for every previewed movie in a large batch.
    if(cache.size>=6) cache.delete(cache.keys().next().value)
    const el=movie(file)?document.createElement('video'):new Image()
    el.muted=true
    el.playsInline=true
    const promise=new Promise((ok,fail)=>{
      el[movie(file)?'onloadeddata':'onload']=()=>ok(el)
      el.onerror=()=>fail(Error('Cannot load '+file))
      el.src=files.get(file)||'/media/'+file
    })
    cache.set(file,promise)
    return promise
  }
  async function source(m,frame,fps){
    const el=await load(m.file)
    if(movie(m.file)){
      const time=Math.max(0,Math.min(frame/fps,el.duration-1/fps))
      if(Math.abs(el.currentTime-time)>.0001||el.seeking) await new Promise((ok,fail)=>{
        el.onseeked=()=>{el.onseeked=null;el.onerror=null;ok()}
        el.onerror=()=>{el.onseeked=null;el.onerror=null;fail(Error('Cannot seek '+m.file))}
        el.currentTime=time
      })
    }
    return el
  }
  return {source,clear:()=>cache.clear()}
}
export async function composite(ctx,view,branch,p,at){
  const {width:w,height:h}=ctx.canvas
  const visible=c=>c.at<=at&&at<c.at+c.length
  const layers=branch.layers.filter(c=>c.track[0]==='V'&&visible(c)&&c.level)
    .sort((a,b)=>a.track.localeCompare(b.track))
  const base=branch.cuts.find(visible)
  if(base) layers.unshift(base)
  ctx.fillStyle='#09090a'
  ctx.fillRect(0,0,w,h)
  for(const layer of layers){
    const m=p.media.get(layer.id),frame=Math.min(m.frames-1,at-layer.at+layer.first)
    const el=await view.source(m,frame,p.fps)
    const width=el.videoWidth||el.naturalWidth,height=el.videoHeight||el.naturalHeight
    const factor=layer===base?Math.max(w/width,h/height):Math.min(w/width,h/height)*layer.scale/100
    const x=(layer.x??50)*w/100,y=(layer.y??50)*h/100
    ctx.globalAlpha=(layer.level??100)/100
    ctx.drawImage(el,x-width*factor/2,y-height*factor/2,width*factor,height*factor)
    ctx.globalAlpha=1
  }
}

export async function render(branch,p,files,progress,signal,custom){
  if(!globalThis.VideoEncoder) throw Error('Video export needs WebCodecs in a recent Chrome.')
  const canvas=document.createElement('canvas')
  canvas.width=custom?.width??1280
  canvas.height=custom?.height??720
  const ctx=canvas.getContext('2d'),packets=[],view=surface(files)
  const out=custom?.out??sink('video/webm')
  const total=Math.ceil(branch.length*48000/p.fps)
  const prepare=custom?.schedule??((ctx,from,length)=>schedule(ctx,branch,p,from*p.fps,0,(from+length)*p.fps))
  let failure,mux,audio
  const encoder=new VideoEncoder({output(chunk){
    const data=new Uint8Array(chunk.byteLength)
    chunk.copyTo(data)
    packets.push({time:Math.round(chunk.timestamp/1000),key:chunk.type==='key',data})
  },error:e=>failure=e})
  try{
    encoder.configure({codec:'vp8',width:canvas.width,height:canvas.height,framerate:p.fps,bitrate:5_000_000})
    if(branch.layers.some(c=>c.track[0]==='A'&&c.level)) audio=opus(total,prepare,signal)
    for(let t=0;t<branch.length;t++){
      signal.throwIfAborted()
      if(failure) throw failure
      if(custom) await custom.draw(ctx,t)
      else await composite(ctx,view,branch,p,t)
      const vf=new VideoFrame(canvas,{timestamp:Math.round(t*1e6/p.fps)})
      encoder.encode(vf,{keyFrame:t%(2*p.fps)===0})
      vf.close()
      while(encoder.encodeQueueSize>6&&!failure) await new Promise(ok=>setTimeout(ok,5))
      const last=t+1===branch.length
      if(last||(t+1)%(2*p.fps)===0){
        await encoder.flush()
        if(failure) throw failure
        const sound=await audio?.through(last?total:(t+1)*48000/p.fps,last)
        if(!mux){
          mux=webmMux({width:canvas.width,height:canvas.height,count:branch.length,view:p},sound)
          await out.begin(mux.header())
        }
        signal.throwIfAborted()
        const cluster=mux.cluster(packets.splice(0),sound?.packets)
        await out.write(cluster)
      }
      progress(t+1)
    }
    const index=mux.index()
    await out.write(index)
    signal.throwIfAborted()
    return await out.finish(mux.header(index.size))
  }finally{
    audio?.close()
    if(encoder.state!=='closed') encoder.close()
  }
}
