import {audioSpan,processedPcm,maxWaveOutput} from '../src/audio.js'
import {convertTimes} from '../src/motion.js'
import {svg} from '../src/render.js'
import {paint} from './canvas.js'
import {webm} from './webm.js'

const limit=128*1024*1024
const unavailable='WebM needs WebCodecs with VP8 and, for sound, Opus. Try a recent Chrome on localhost or export MP4 from the CLI.'

async function encode(Encoder,config,signal,output,produce){
  if(!Encoder || !(await Encoder.isConfigSupported(config)).supported) throw Error(unavailable)
  signal.throwIfAborted()
  let failure
  const encoder=new Encoder({
    output(chunk,meta){
      if(!failure) try{output(chunk,meta)}catch(error){failure=error}
    },
    error(error){failure=error}
  })
  const close=()=>{if(encoder.state!=='closed') encoder.close()}
  const check=()=>{
    signal.throwIfAborted()
    if(failure) throw failure
  }
  signal.addEventListener('abort',close)
  try{
    encoder.configure(config)
    await produce(encoder,check)
    check()
    await encoder.flush()
    check()
  }catch(error){throw failure??error}
  finally{
    signal.removeEventListener('abort',close)
    close()
  }
}

async function sound(doc,sample,plan,signal,copy){
  const span=audioSpan(doc,sample,plan.first,plan.last)
  const {source,target,count}=span
  const {channels,rate}=source
  const pcm=processedPcm(doc,sample,span)
  const input=new DataView(pcm.buffer,pcm.byteOffset,pcm.length)
  const total=convertTimes([plan.count],doc.fps,48000,sample)[0]
  if(total*channels*2>maxWaveOutput)
    throw Error('Video sound exceeds 64 MiB at 48 kHz. Choose a shorter range or Silent.')
  const config={codec:'opus',sampleRate:48000,numberOfChannels:channels,bitrate:channels*64000,
    opus:{frameDuration:20000}}
  const packets=[]
  let header
  const output=(chunk,metadata)=>{
    if(metadata.decoderConfig?.description) header=new Uint8Array(metadata.decoderConfig.description)
    packets.push({time:packets.length*20,data:copy(chunk),sound:true,key:true})
  }
  // Resample only the selected PCM span. Clamp the last interpolation pair
  // to the cut so samples from the next shot never enter this recording.
  const value=(i,c)=>input.getInt16(2*(i*channels+c),true)/32768
  await encode(globalThis.AudioEncoder,config,signal,output,async(encoder,check)=>{
    for(let offset=0;offset<total+960;offset+=48000){
      check()
      const length=Math.min(48000,total+960-offset)
      const data=new Float32Array(channels*length)
      for(let i=0;i<length && offset+i<total;i++){
        const position=(offset+i)*rate/48000-target
        if(position<0 || position>=count) continue
        const index=Math.floor(position),fraction=position-index
        for(let c=0;c<channels;c++){
          const a=value(index,c),b=value(Math.min(index+1,count-1),c)
          data[i*channels+c]=a+(b-a)*fraction
        }
      }
      const frame=new AudioData({format:'f32',sampleRate:48000,numberOfFrames:length,numberOfChannels:channels,
        timestamp:offset/48000*1e6,data})
      try{encoder.encode(frame)}finally{frame.close()}
      while(encoder.encodeQueueSize>3){
        await new Promise(resolve=>setTimeout(resolve,5))
        check()
      }
    }
  })
  if(!header || header.length!==19 || new TextDecoder().decode(header.subarray(0,8))!=='OpusHead')
    throw Error('Missing Opus timing header')
  const skip=header[10]+256*header[11],needed=Math.ceil((total+skip)/960)
  if(packets.length<needed) throw Error('Incomplete Opus stream')
  packets.length=needed
  packets.at(-1).discard=needed*960-total-skip
  return {header,skip,channels,packets}
}

export async function movie(doc,sample,plan,canvas,signal,progress){
  const {view,first,count,width,height}=plan
  const {fps}=view
  let remaining=limit
  const copy=chunk=>{
    remaining-=chunk.byteLength
    if(remaining<0) throw Error('WebM exceeds 128 MiB. Choose a smaller size or range.')
    const bytes=new Uint8Array(chunk.byteLength)
    chunk.copyTo(bytes)
    return bytes
  }
  const audio=plan.audio?await sound(doc,sample,plan,signal,copy):null
  const config={codec:'vp8',width,height,framerate:fps,latencyMode:'quality',
    bitrate:Math.max(300000,Math.min(30000000,Math.round(width*height*fps*.28)))}
  const times=convertTimes(Array.from({length:count},(_,i)=>i),fps,1000,sample)
  const video=[]
  const stamp=i=>Math.round(i*1e6/fps)
  function output(chunk){
    const i=video.length,key=chunk.type==='key'
    if(chunk.timestamp!==stamp(i) || (i%(2*fps)===0 && !key)) throw Error('Unexpected VP8 frame order or keyframe')
    video.push({time:times[i],key,data:copy(chunk)})
  }
  await encode(globalThis.VideoEncoder,config,signal,output,async(encoder,check)=>{
    for(let i=0;i<count;i++){
      check()
      const drawing=svg(view,first+i,sample,undefined,plan)
      await paint(canvas,new Blob([drawing],{type:'image/svg+xml'}))
      check()
      const frame=new VideoFrame(canvas,{timestamp:stamp(i),duration:stamp(i+1)-stamp(i)})
      try{encoder.encode(frame,{keyFrame:i%(2*fps)===0})}finally{frame.close()}
      if(encoder.encodeQueueSize>=12) await encoder.flush()
      check()
      progress(i+1)
    }
  })
  if(video.length!==count) throw Error('Video encoder dropped frames. Choose a smaller size.')
  const blob=webm(plan,video,audio)
  if(blob.size>limit) throw Error('WebM exceeds 128 MiB. Choose a smaller size or range.')
  return blob
}
