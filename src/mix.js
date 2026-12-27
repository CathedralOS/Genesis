import {audioSpan,placeAudio} from './audio.js'
import {revision} from './document.js'

export const maxMix=16384
const base=doc=>revision({scope:'mix',doc})

// Give a model timing and headroom without sharing samples or a waveform.
// Calculate a conservative volume ceiling on the pre-fade, audible source.
export async function mixBrief(doc,sample){
  const {source,start,count}=audioSpan(doc,sample)
  if(!count) throw Error('Place the recording inside the composition first')
  const {channels,rate,pcm}=source
  const data=new DataView(pcm.buffer,pcm.byteOffset,pcm.length)
  let peak=0
  for(let i=start*channels;i<(start+count)*channels;i++)
    peak=Math.max(peak,Math.abs(data.getInt16(i*2,true)))
  // -32768 is allowed at unity. Above unity keep both rails within
  // the smaller positive limit, even before the last integer rounding.
  const safeGain=peak===0?200:Math.min(200,Math.max(100,Math.floor(3276700/peak)))
  const {gain,fadeInMs=0,fadeOutMs=0}=doc.audio
  return {
    instruction:'Return only the reply object as JSON. Keep base unchanged. Use integer gain in percent (0–200, 100 is unity) and linear fades in milliseconds (0–60000 each). Fades begin at the audible edges. If they overlap the quieter level wins. safeGain is a conservative upper limit before clipping.',
    audibleMs:Math.round(count*1000/rate),safeGain,
    reply:{base:await base(doc),mix:{gain,fadeInMs,fadeOutMs}}
  }
}

const exact=(value,fields)=>value && typeof value==='object' && !Array.isArray(value) &&
  Object.keys(value).length===fields.length && fields.every(k=>Object.hasOwn(value,k))

export async function applyMix(doc,reply){
  if(!exact(reply,['base','mix']) || !exact(reply.mix,['gain','fadeInMs','fadeOutMs']))
    throw Error('Use a mix reply containing only base and mix with gain, fadeInMs and fadeOutMs')
  if(!doc.audio) throw Error('Import a WAV recording first')
  if(reply.base!==await base(doc)) throw Error('Stale mix. Save a new brief for this draft.')
  return placeAudio(doc,undefined,reply.mix)
}
