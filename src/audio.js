import {base64,maxFile} from './assets.js'
import {convertTimes} from './motion.js'

const check=(ok,message)=>{if(!ok) throw Error(message)}
const view=bytes=>new DataView(bytes.buffer,bytes.byteOffset,bytes.length)
const tag=(bytes,i)=>String.fromCharCode(...bytes.subarray(i,i+4))
export const maxWaveOutput=64*1024*1024

// Read interleaved signed PCM16. Ancillary RIFF chunks may occur on input,
// but never survive as project bytes. No host codec or sample rate conversion.
export function readWave(bytes,canonical=false){
  check(bytes.length>=46 && bytes.length<=maxFile,'Use a WAV file up to 8 MiB')
  const data=view(bytes),u16=i=>data.getUint16(i,true),u32=i=>data.getUint32(i,true)
  check(tag(bytes,0)==='RIFF' && tag(bytes,8)==='WAVE' && u32(4)===bytes.length-8,'Expected an intact RIFF WAVE file')
  let channels,rate,pcm,count=0
  for(let i=12;i<bytes.length;){
    check(i+8<=bytes.length && ++count<=1024,'Invalid WAV chunk table')
    const type=tag(bytes,i),size=u32(i+4),start=i+8,end=start+size
    i=end+size%2
    check(i<=bytes.length,'Truncated WAV chunk')
    if(type==='fmt '){
      check(!channels && (size===16 || size===18 && !canonical && u16(start+16)===0),'Invalid WAV format chunk')
      channels=u16(start+2)
      rate=u32(start+4)
      check(u16(start)===1 && u16(start+14)===16 && [1,2].includes(channels) &&
        rate>=8000 && rate<=48000,'Choose mono or stereo 16-bit PCM WAV at 8–48 kHz')
      check(u16(start+12)===2*channels && u32(start+8)===rate*2*channels,'Inconsistent WAV sample format')
    }else if(type==='data'){
      check(channels && !pcm && size>0 && size%(2*channels)===0,'Expected one complete PCM block after fmt')
      pcm=bytes.subarray(start,end)
    }else check(!canonical,'Embedded WAV must contain only fmt and data')
  }
  check(pcm,'Missing WAV data')
  return {rate,channels,pcm,length:pcm.length/(2*channels)}
}

function allocate(rate,channels,size){
  check(size+44<=maxWaveOutput,'Audio exceeds 64 MiB. Choose a shorter frame range.')
  const bytes=new Uint8Array(44+size),data=view(bytes)
  const put=(i,key)=>bytes.set(new TextEncoder().encode(key),i)
  put(0,'RIFF');data.setUint32(4,size+36,true);put(8,'WAVE');put(12,'fmt ')
  data.setUint32(16,16,true);data.setUint16(20,1,true);data.setUint16(22,channels,true)
  data.setUint32(24,rate,true);data.setUint32(28,rate*2*channels,true)
  data.setUint16(32,2*channels,true);data.setUint16(34,16,true)
  put(36,'data');data.setUint32(40,size,true)
  return bytes
}
export function cleanWave(bytes){
  const {rate,channels,pcm}=readWave(bytes)
  const out=allocate(rate,channels,pcm.length)
  out.set(pcm,44)
  return out
}

let cached
export function waveInfo(wav){
  if(cached?.wav===wav && cached) return cached.info
  check(typeof wav==='string' && wav.length<=4*Math.ceil(maxFile/3) && wav.length%4===0 &&
    !/[^A-Za-z0-9+/=]/.test(wav),'Invalid embedded WAV')
  const binary=atob(wav)
  const bytes=new Uint8Array(binary.length)
  for(let i=0;i<bytes.length;i++) bytes[i]=binary.charCodeAt(i)
  const info={...readWave(bytes,true),bytes}
  check(base64(bytes)===wav,'Invalid embedded WAV encoding')
  cached={wav,info}
  return info
}

// The raw source is always kept intact. Both boundaries count samples
// per channel. End is exclusive, including for stereo recordings.
export function sourceRange(audio,source=waveInfo(audio.wav)){
  if(!('trim' in audio)) return {start:0,end:source.length}
  const {trim}=audio
  check(trim && typeof trim==='object' && !Array.isArray(trim) &&
    Object.keys(trim).every(k=>k==='start' || k==='end') &&
    Number.isInteger(trim.start) && Number.isInteger(trim.end) &&
    trim.start>=0 && trim.start<trim.end && trim.end<=source.length,
    'Choose a nonempty source range in samples from 0 to '+source.length)
  return trim
}

export function selectedWave(audio){
  const info=waveInfo(audio.wav)
  const {start,end}=sourceRange(audio,info)
  const stride=2*info.channels
  const out=allocate(info.rate,info.channels,(end-start)*stride)
  out.set(info.pcm.subarray(start*stride,end*stride),44)
  return out
}

export function checkAudio({audio,assets}){
  check(audio && typeof audio==='object' && !Array.isArray(audio) &&
    Object.keys(audio).every(k=>['wav','offset','gain','muted','fadeInMs','fadeOutMs','trim'].includes(k)),'Invalid audio track')
  check(Number.isInteger(audio.offset) && Math.abs(audio.offset)<=65535,'Choose an offset of −65535 to 65535 frames')
  check(Number.isInteger(audio.gain) && audio.gain>=0 && audio.gain<=200,'Choose a volume of 0–200%')
  check(typeof audio.muted==='boolean','Choose a mute setting')
  for(const key of ['fadeInMs','fadeOutMs']){
    if(key in audio) check(Number.isInteger(audio[key]) && audio[key]>=0 && audio[key]<=60000,
      'Choose whole fade lengths from 0 to 60000 ms')
  }
  const info=waveInfo(audio.wav)
  sourceRange(audio,info)
  let size=info.bytes.length
  for(const value of Object.values(assets??{}))
    size+=value.length/4*3-(value.endsWith('==')?2:value.endsWith('=')?1:0)
  check(size<=maxFile,'Images and audio together exceed 8 MiB')
  return info
}

export function placeAudio(doc,wav,settings={},extend=false){
  const audio={offset:0,gain:100,muted:false,...doc.audio,...settings}
  if(wav!==undefined){
    audio.wav=wav
    if(!('trim' in settings)) delete audio.trim
  }
  if(settings.trim===null) delete audio.trim
  check(audio.wav,'Import a WAV recording first')
  const info=checkAudio({...doc,audio})
  const range=sourceRange(audio,info)
  for(const key of ['fadeInMs','fadeOutMs']) if(audio[key]===0 && doc.audio?.[key]!==0) delete audio[key]
  const end=audio.offset+Math.ceil((range.end-range.start)*doc.fps/info.rate)
  const frames=extend?Math.max(doc.frames,end):doc.frames
  check(frames<=65536,'Recording extends past frame 65535')
  return {...doc,frames,audio}
}

export function withoutAudio(doc){
  const {audio,...rest}=doc
  return rest
}

// Map absolute frame boundaries, then subtract. Adjacent range exports
// concatenate without accumulating one-sample rounding errors.
export function audioSpan(doc,sample,first=0,last=doc.frames-1){
  check(doc.audio,'Import a WAV recording first')
  check(Number.isInteger(first) && Number.isInteger(last) && first>=0 && last>=first && last<doc.frames,
    'Choose an inclusive audio frame range inside the composition')
  const {wav,offset}=doc.audio
  const source=waveInfo(wav)
  const [begin,end,delay,limit]=convertTimes([first,last+1,Math.abs(offset),doc.frames],doc.fps,source.rate,sample)
  const range=sourceRange(doc.audio,source)
  const placement=offset<0?-delay:delay
  const origin=placement-range.start
  const start=Math.max(range.start,begin-origin)
  const target=Math.max(0,placement-begin)
  const count=Math.max(0,Math.min(end-begin-target,range.end-start))
  // Fade positions always use the full intersection of source and
  // composition. A loop, seek or range export only slices that result.
  const trimmed=Math.max(range.start,-origin)
  const length=Math.max(0,Math.min(range.end,limit-origin)-trimmed)
  const position=Math.min(length,start-trimmed)
  return {source,start,target,count,total:end-begin,origin,position,length}
}

// Interleaved PCM for the selected, unpadded portion of a recording.
// Unit gain without fades can read the original bytes directly.
export function processedPcm(doc,sample,{source,start,count,position,length}){
  const {muted,gain,fadeInMs=0,fadeOutMs=0}=doc.audio
  const {rate,channels,pcm}=source
  const bytes=pcm.subarray(2*start*channels,2*(start+count)*channels)
  if(!count || muted || !gain) return new Uint8Array(bytes.length)
  if(gain===100 && !fadeInMs && !fadeOutMs) return bytes
  return sample.pcm(bytes,channels,gain,rate,fadeInMs,fadeOutMs,position,length)
}

export function renderWave(doc,sample,first,last){
  const span=audioSpan(doc,sample,first,last)
  const {source:{rate,channels},target,count,total}=span
  const result=allocate(rate,channels,total*channels*2)
  if(count && !doc.audio.muted && doc.audio.gain)
    result.set(processedPcm(doc,sample,span),44+2*target*channels)
  return result
}
