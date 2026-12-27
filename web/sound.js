import {audioSpan,processedPcm,waveInfo,sourceRange} from '../src/audio.js'

// Schedule only the audible part of each pass. Long stretches of silence
// need no allocation. Read the same clock for the visual playhead.
export function soundtrack(sample,notify,create=()=>new AudioContext()){
  let context,active
  function stop(){
    const session=active
    active=null
    if(session) for(const node of session.nodes){
      node.stop()
      node.disconnect()
    }
  }
  function decode(pcm,channels,count,rate){
    const data=new DataView(pcm.buffer,pcm.byteOffset,pcm.length)
    const buffer=context.createBuffer(channels,count,rate)
    for(let ch=0;ch<channels;ch++){
      const output=buffer.getChannelData(ch)
      for(let i=0;i<count;i++) output[i]=data.getInt16(2*(i*channels+ch),true)/32768
    }
    return buffer
  }
  // Audition raw samples, independent of the frame grid and project mix.
  // A short buffer prevents either loop interpolation or a late stop from
  // playing adjacent material outside the requested range.
  function audition(audio,loop,onError){
    stop()
    const info=waveInfo(audio.wav)
    const {rate,channels,pcm}=info
    const {start,end}=sourceRange(audio,info)
    const duration=end-start
    try{
      context??=create()
      const node=context.createBufferSource()
      const session=active={nodes:new Set([node])}
      context.resume().catch(()=>{
        if(session===active){stop();onError()}
      })
      node.buffer=decode(pcm.subarray(2*channels*start,2*channels*end),channels,duration,rate)
      node.loop=loop
      node.connect(context.destination)
      const origin=context.currentTime
      node.start(origin)
      return ()=>{
        const elapsed=Math.max(0,Math.floor((context.currentTime-origin)*rate))
        return start+(loop?elapsed%duration:Math.min(duration,elapsed))
      }
    }catch{
      stop()
      onError()
    }
  }
  function play(doc,frame,{first=0,last=doc.frames-1}={}){
    stop()
    const frames=last-first+1
    const base=frame<first || frame>last?0:frame-first
    const silent=()=>{
      const start=performance.now()
      return ()=>first+Math.floor(base+Math.max(0,performance.now()-start)*doc.fps/1000)%frames
    }
    if(!doc.audio || doc.audio.muted || !doc.audio.gain) return silent()
    const range=audioSpan(doc,sample,first,last)
    const {source,target,count}=range
    if(!count) return silent()
    const {channels,rate}=source
    const pcm=processedPcm(doc,sample,range)
    try{
      context??=create()
      const session=active={nodes:new Set()}
      const resumed=context.resume()
      const buffer=decode(pcm,channels,count,rate)
      const duration=frames/doc.fps
      const origin=context.currentTime-base/doc.fps
      const begin=target/rate,span=Math.min(count/rate,duration-begin)
      let next=0,fallback
      resumed.catch(()=>{
        if(session===active){
          stop()
          notify('Audio unavailable. Playing silently.')
          fallback=silent()
        }
      })
      function tick(){
        if(fallback) return fallback()
        const now=context.currentTime
        const elapsed=Math.max(0,now-origin)
        next=Math.max(next,Math.floor(elapsed/duration))
        while(origin+next*duration+begin<now+0.35){
          const at=origin+next++*duration+begin
          const skip=Math.max(0,now-at)
          if(skip>=span) continue
          const node=context.createBufferSource()
          node.buffer=buffer
          node.connect(context.destination)
          node.onended=()=>{node.disconnect();session.nodes.delete(node)}
          session.nodes.add(node)
          node.start(Math.max(now,at),skip,span-skip)
        }
        return first+Math.floor(elapsed*doc.fps+1e-7)%frames
      }
      tick()
      return tick
    }catch{
      stop()
      notify('Audio unavailable. Playing silently.')
      return silent()
    }
  }
  return {play,audition,stop}
}

// Cache the recording's peak envelope so moving a long track doesn't
// require rescanning millions of samples on every pointer event.
let envelope
function peaks(wav){
  if(envelope?.wav===wav) return envelope
  const {pcm,channels,length}=waveInfo(wav)
  const data=new DataView(pcm.buffer,pcm.byteOffset,pcm.length)
  const step=Math.ceil(length/32768)
  const values=new Uint16Array(Math.ceil(length/step))
  for(let i=0;i<length;i++){
    const bucket=Math.floor(i/step)
    for(let c=0;c<channels;c++) values[bucket]=Math.max(values[bucket],Math.abs(data.getInt16(2*(i*channels+c),true)))
  }
  return envelope={wav,values,step,data,channels}
}
// A bucket may straddle a trim edge. Recheck only the samples on the
// selected side so a loud discarded peak cannot flag clipping.
function peakBetween(cache,a,b,start,end){
  const {values,step,data,channels}=cache
  let peak=0
  const lo=Math.max(start,Math.floor(a)),hi=Math.min(end,Math.ceil(b))
  if(hi<=lo) return 0
  for(let i=Math.floor(lo/step);i*step<hi;i++){
    const left=i*step,right=left+step
    if(left>=start && right<=end) peak=Math.max(peak,values[i])
    else for(let j=Math.max(start,left)*channels;j<Math.min(end,right)*channels;j++)
      peak=Math.max(peak,Math.abs(data.getInt16(2*j,true)))
  }
  return peak
}

export function sourceWaveform(canvas,wav){
  const width=canvas.width=2000,height=canvas.height=300
  const g=canvas.getContext('2d'),{length}=waveInfo(wav),cache=peaks(wav)
  g.fillStyle='#88e7dd'
  for(let x=0;x<width;x++){
    const peak=peakBetween(cache,x*length/width,(x+1)*length/width,0,length)
    const size=Math.max(1,Math.sqrt(peak/32768)*(height/2-8))
    g.fillRect(x,height/2-size,1,size*2)
  }
}

export function waveform(canvas,doc,sample){
  const width=canvas.width=1600,height=canvas.height=144
  const g=canvas.getContext('2d'),{wav,muted,gain}=doc.audio
  const {origin,total,count,target,source,start}=audioSpan(doc,sample)
  const rise=Math.round((doc.audio.fadeInMs??0)*source.rate/1000)
  const fall=Math.round((doc.audio.fadeOutMs??0)*source.rate/1000)
  const level=i=>Math.max(0,Math.min(1,rise?i/rise:1,fall?(count-1-i)/fall:1))
  const cache=peaks(wav)
  g.fillStyle=muted?'#3b3b42':'#233b40'
  g.fillRect(width*target/total,0,width*count/total,height)
  g.fillStyle='#ffffff38'
  g.fillRect(0,height/2,width,1)
  let overload=false
  for(let x=0;x<width;x++){
    const peak=peakBetween(cache,total*x/width-origin,total*(x+1)/width-origin,start,start+count)
    if(!peak) continue
    const i=Math.min(count-1,Math.max(0,(x+0.5)*total/width-target))
    const strength=peak*gain*level(i)/3276800
    const size=Math.max(1,Math.sqrt(Math.min(1,strength))*(height/2-4))
    if(strength>1) overload=true
    g.fillStyle=muted?'#93939f':strength>1?'#ffa191':'#88e7dd'
    g.fillRect(x,height/2-size,1,size*2)
  }
  if(count && (rise || fall)){
    g.beginPath()
    for(let i=0;i<=width;i++){
      const pos=i/width*(count-1)
      const x=(target+pos)*width/total,y=height-4-(height-8)*level(pos)
      if(i===0) g.moveTo(x,y)
      else g.lineTo(x,y)
    }
    g.strokeStyle=muted?'#c6c6cc':'#ffe6aa'
    g.lineWidth=3
    g.stroke()
  }
  return !muted && overload
}
