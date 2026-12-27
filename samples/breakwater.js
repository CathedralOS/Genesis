// An original stereo surf sound effect. Filter seeded noise into slow swells,
// breaking foam and receding water, with a shared low end across the shore.
import {readFileSync,writeFileSync} from 'node:fs'
import {placeAudio,renderWave} from '../src/audio.js'
import {applyMix,mixBrief} from '../src/mix.js'
import {motion,normalizeWave} from '../src/local.js'

const rate=44100,count=rate*6
const pcm=new Float64Array(count*2)
let seed=35290
function noise(){
  seed=(Math.imul(seed,1664525)+1013904223)>>>0
  return seed/2147483648-1
}
function filter(hz){
  const a=1-Math.exp(-2*Math.PI*hz/rate)
  let previous=0
  return input=>previous+=a*(input-previous)
}
function water(){
  const low=filter(260),rumble=filter(54),splash=filter(1890),mist=filter(6500),spray=filter(12)
  return (t,displacement)=>{
    const wave=(center,attack,decay)=>{
      const d=t-center-displacement
      return Math.exp(-((d/(d<0?attack:decay))**2))
    }
    const swell=wave(1.45,.61,1.14)+.89*wave(3.96,.57,1.37)
    const foam=wave(1.68,.17,.76)+.78*wave(4.24,.33,.62)
    const v=noise(),bottom=low(v)
    const mid=splash(v),top=mist(v)
    const air=Math.max(.2,1+spray(noise())*12)
    return (bottom-rumble(bottom))*(.95+1.82*swell)+
      (mid-bottom)*(.13+.25*swell+.16*foam)*air+(top-mid)*(.018+.29*foam)*air
  }
}
const shared=water(),left=water(),right=water()
let peak=0
for(let i=0;i<count;i++){
  const t=i/rate,common=shared(t,0)*.62
  pcm[2*i]=common+left(t,-.08)*.65
  pcm[2*i+1]=common+right(t,.13)*.65
  peak=Math.max(peak,Math.abs(pcm[i*2]),Math.abs(pcm[i*2+1]))
}
const wav=Buffer.alloc(44+pcm.length*2)
wav.write('RIFF')
wav.writeUInt32LE(wav.length-8,4)
wav.write('WAVEfmt ',8)
wav.writeUInt32LE(16,16)
wav.writeUInt16LE(1,20)
wav.writeUInt16LE(2,22)
wav.writeUInt32LE(rate,24)
wav.writeUInt32LE(rate*4,28)
wav.writeUInt16LE(4,32)
wav.writeUInt16LE(16,34)
wav.write('data',36)
wav.writeUInt32LE(pcm.length*2,40)
pcm.forEach((v,i)=>wav.writeInt16LE(Math.round(v*27800/peak),44+i*2))
writeFileSync('build/Shore.wav',wav)
const sample=motion()
const film=JSON.parse(readFileSync('build/Longer-Dusk.genesis.json'))
const draft=placeAudio(film,normalizeWave(wav).toString('base64'),{offset:-12})
const brief=await mixBrief(draft,sample)
const reply={base:brief.reply.base,mix:{gain:85,fadeInMs:730,fadeOutMs:1450}}
const final=await applyMix(draft,reply)
const save=(name,value)=>writeFileSync('build/'+name+'.json',JSON.stringify(value,null,2)+'\n')
save('Shore.genesis',draft)
save('Shore.brief',brief)
save('Breakwater.mix',reply)
save('Breakwater.genesis',final)
writeFileSync('build/Breakwater.wav',renderWave(final,sample))
