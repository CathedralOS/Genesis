import {url} from './storage.js'
import {clamp,error} from './ui.js'
let context
const cache=new Map()
export const engine=()=>context??=new AudioContext()
export const clearSound=()=>cache.clear()
export function buffer(file){
  if(cache.has(file)) return cache.get(file)
  if(cache.size>=12) cache.delete(cache.keys().next().value)
  const result=fetch(url(file)).then(r=>r.arrayBuffer()).then(data=>engine().decodeAudioData(data))
  cache.set(file,result)
  return result
}
export function waveform(canvas,file){
  return buffer(file).then(sound=>{
    if(!canvas.isConnected) return
    const ctx=canvas.getContext('2d'),samples=sound.getChannelData(0)
    const w=canvas.width,h=canvas.height,bars=Math.ceil(w/6)
    ctx.fillStyle=canvas.dataset.color||'#b7a4ff'
    for(let i=0;i<bars;i++){
      const start=Math.floor(i*samples.length/bars),end=Math.floor((i+1)*samples.length/bars)
      let max=0
      for(let j=start;j<end;j++) max=Math.max(max,Math.abs(samples[j]))
      const v=clamp(Math.sqrt(max)*h,2,h)
      ctx.fillRect(6*i,(h-v)/2,3.6,v)
    }
  }).catch(error)
}
export async function schedule(ctx,b,p,at=0,offset=0,end=Infinity){
  const layers=b.layers.filter(c=>c.track[0]==='A'&&c.level>0&&c.at<end&&c.at+c.length>at)
  const sounds=await Promise.all(layers.map(c=>buffer(p.media.get(c.id).file)))
  const nodes=[],base=ctx.currentTime+offset
  layers.forEach((c,i)=>{
    const start=Math.max(at,c.at)
    const from=(c.first+start-c.at)/p.fps
    const duration=Math.min(sounds[i].duration-from,(Math.min(end,c.at+c.length)-start)/p.fps)
    if(duration<=0) return
    const node=ctx.createBufferSource(),gain=ctx.createGain()
    node.buffer=sounds[i]
    gain.gain.value=c.level/100
    node.connect(gain).connect(ctx.destination)
    node.start(base+(start-at)/p.fps,from,duration)
    nodes.push(node)
  })
  return ()=>nodes.forEach(n=>n.stop())
}
export async function mixWindow(start,count,prepare){
  const ctx=new OfflineAudioContext(2,count,48000)
  await prepare(ctx,start/48000,count/48000)
  return ctx.startRendering()
}

// Keep a single Opus encoder alive across all windows so the codec delay
// and final discard padding occur exactly once, even on fractional cuts.
export function opus(total,prepare,signal){
  if(!globalThis.AudioEncoder) throw Error('This browser needs Opus encoding support.')
  const packets=[]
  let header,skip,failure,sent=0,received=0,consumed=0,wake
  const encoder=new AudioEncoder({
    error:e=>{failure=e;wake?.()},
    output(chunk,meta){
      if(!header&&meta.decoderConfig?.description){
        header=new Uint8Array(meta.decoderConfig.description)
        skip=header[10]+256*header[11]
      }
      const data=new Uint8Array(chunk.byteLength)
      chunk.copyTo(data)
      packets.push({time:received++*20,data,sound:true,key:true})
      wake?.()
    }
  })
  encoder.configure({codec:'opus',sampleRate:48000,numberOfChannels:2,bitrate:128000,opus:{frameDuration:20000}})
  async function feed(count){
    signal.throwIfAborted()
    const sound=await mixWindow(sent,count,prepare)
    signal.throwIfAborted()
    const data=new Float32Array(count*2)
    for(let ch=0;ch<2;ch++) sound.copyFromChannel(data.subarray(ch*count,(ch+1)*count),ch)
    const block=new AudioData({format:'f32-planar',sampleRate:48000,numberOfChannels:2,numberOfFrames:count,timestamp:Math.round(sent/48000*1e6),data})
    try{encoder.encode(block)}finally{block.close()}
    sent+=count
  }
  return {
    async through(end,last){
      // Normal video clusters end on an integral second. Supply one extra
      // Opus frame ahead of the boundary for codec lookahead.
      const required=Math.floor(end/960),target=last?total+960:Math.min(total+960,end+960)
      if(sent<target) await feed(target-sent)
      if(last) await encoder.flush()
      else while(received<required&&!failure){
        signal.throwIfAborted()
        await new Promise(resolve=>{
          const done=()=>{signal.removeEventListener('abort',done);wake=null;resolve()}
          wake=done;signal.addEventListener('abort',done,{once:true})
        })
      }
      if(failure) throw failure
      if(!header||!Number.isFinite(skip)) throw Error('Missing Opus header')
      const count=last?Math.ceil((total+skip)/960):required
      if(received<count) throw Error('Incomplete audio mix')
      const batch=packets.splice(0,count-consumed)
      consumed=count
      if(last) batch.at(-1).discard=count*960-total-skip
      return {packets:batch,channels:2,header,skip}
    },
    close(){if(encoder.state!=='closed') encoder.close()}
  }
}
