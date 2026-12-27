// Run after samples/twilight.js. Flite reads our four original lines locally.
// Use the actual caption boundaries so no timing data needs to be duplicated.
import {execFileSync} from 'node:child_process'
import {readFileSync,writeFileSync} from 'node:fs'
import {brief,propose,validate} from '../src/document.js'
import {trackCues} from '../src/captions.js'
import {load,motion,normalizeWave} from '../src/local.js'
import {convertTimes} from '../src/motion.js'
import {placeAudio,renderWave} from '../src/audio.js'

const sample=motion(),rate=24000
const original=load('build/Twilight.genesis.json')
const cues=trackCues(original,'captions')
const ids=cues.map(c=>c.id)
const offset=cues[0].start
const boundary=frame=>convertTimes([frame-offset],original.fps,rate,sample)[0]
const samples=Buffer.alloc(2*boundary(cues.at(-1).end))
const raw=['-ar',String(rate),'-ac','1','-f','s16le']
const ff=(args,input)=>execFileSync('ffmpeg',['-v','error','-y',...args],{input})
for(const {text,start,end} of cues){
  const line=text.replaceAll('\n',' ')
  if(!/^[A-Za-z ,.]+$/.test(line)) throw Error('Expected the original Twilight lines')
  const pcm=ff(['-f','lavfi','-i',"flite=text='"+line+"':voice=slt",...raw,'pipe:1'])
  const space=2*(boundary(end)-boundary(start))
  const speech=pcm.length<=space?pcm:ff([...raw,'-i','pipe:0','-af','atempo='+pcm.length/(space-2400),...raw,'pipe:1'],pcm)
  if(speech.length>space) throw Error('Speech ran past the caption')
  speech.copy(samples,2*boundary(start))
}
const file='build/Ferry.wav'
ff([...raw,'-i','pipe:0','-c:a','pcm_s16le',file],samples)
const wav=normalizeWave(readFileSync(file))
writeFileSync(file,wav)
const doc=validate(placeAudio(original,wav.toString('base64'),{offset}))
const request=await brief(doc,ids)
const reply={...load('build/Twilight-ES.proposal.json'),base:request.base}
const translated=await propose(doc,reply,ids)
function save(name,data){
  writeFileSync('build/'+name+'.json',JSON.stringify(data,null,2)+'\n')
}
save('Ferry.genesis',doc)
save('Ferry.brief',request)
save('Ferry-ES.proposal',reply)
save('Ferry-ES.genesis',translated)
writeFileSync('build/Ferry-mix.wav',renderWave(doc,sample,0,239))
