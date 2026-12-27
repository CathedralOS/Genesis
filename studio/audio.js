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
export async function schedule(ctx,b,p,at=0,offset=0){
  const layers=b.layers.filter(c=>c.track[0]==='A'&&c.level>0&&c.at+c.length>at)
  const sounds=await Promise.all(layers.map(c=>buffer(p.media.get(c.id).file)))
  const nodes=[],base=ctx.currentTime+offset
  layers.forEach((c,i)=>{
    const start=Math.max(at,c.at)
    const from=(c.first+start-c.at)/p.fps
    const duration=Math.min(sounds[i].duration-from,(c.at+c.length-start)/p.fps)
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
export async function mix(b,p,signal,prepare=schedule){
  if(!b.layers.some(c=>c.track[0]==='A'&&c.level)) return
  if(!globalThis.AudioEncoder) throw Error('This browser needs Opus encoding support.')
  const total=Math.ceil(b.length*48000/p.fps)
  if(total>32*1024*1024) throw Error('Mix exceeds the in-memory export limit')
  const offline=new OfflineAudioContext(2,total+960,48000)
  await prepare(offline,b,p)
  const sound=await offline.startRendering()
  const packets=[]
  let header,failure
  const encoder=new AudioEncoder({
    error:e=>failure=e,
    output(chunk,meta){
      if(meta.decoderConfig?.description) header=new Uint8Array(meta.decoderConfig.description)
      const data=new Uint8Array(chunk.byteLength)
      chunk.copyTo(data)
      packets.push({time:packets.length*20,data,sound:true,key:true})
    }
  })
  try{
    encoder.configure({codec:'opus',sampleRate:48000,numberOfChannels:2,bitrate:128000,opus:{frameDuration:20000}})
    for(let start=0;start<sound.length;start+=48000){
      signal.throwIfAborted()
      const n=Math.min(48000,sound.length-start),data=new Float32Array(n*2)
      for(let channel=0;channel<2;channel++) sound.copyFromChannel(data.subarray(channel*n,(channel+1)*n),channel,start)
      const block=new AudioData({format:'f32-planar',sampleRate:48000,numberOfChannels:2,numberOfFrames:n,timestamp:start/48000*1e6,data})
      encoder.encode(block)
      block.close()
      while(encoder.encodeQueueSize>4&&!failure) await new Promise(ok=>setTimeout(ok,10))
      if(failure) throw failure
    }
    await encoder.flush()
  }finally{if(encoder.state!=='closed') encoder.close()}
  if(!header||header.length<12) throw Error('Missing Opus header')
  const skip=header[10]+256*header[11],count=Math.ceil((total+skip)/960)
  if(packets.length<count) throw Error('Incomplete audio mix')
  packets.length=count
  packets.at(-1).discard=count*960-total-skip
  return {packets,channels:2,header,skip}
}
