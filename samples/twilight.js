// Run after samples/afterglow.js. The translation is a local example reply.
import {readFileSync,writeFileSync} from 'node:fs'
import {brief,pace,propose} from '../src/document.js'
import {captions,parseCaptions,subtitle} from '../src/captions.js'
import {load,motion} from '../src/local.js'

const sample=motion()
const original=load('build/Afterglow.genesis.json')
const lake={...pace(original,241,[],sample),title:'Twilight'}
const cues=parseCaptions(readFileSync(new URL('twilight.srt',import.meta.url),'utf8'),lake.fps,sample)
const {doc,members,id}=captions(lake,cues)
const request=await brief(doc,members)
const lines=['Ya salió el último ferry.','Al otro lado del lago,\nse encienden las luces.','Una a una.','La tuya sigue encendida.']
const reply={base:request.base,ops:members.map((id,i)=>({op:'set',id,values:{text:lines[i]}}))}
const translated=await propose(doc,reply,members)
function save(name,data){
  writeFileSync('build/'+name+'.json',JSON.stringify(data,null,2)+'\n')
}
save('Lake.genesis',lake)
save('Twilight.brief',request)
save('Twilight-ES.proposal',reply)
for(const [name,project] of [['Twilight',doc],['Twilight-ES',translated]]){
  save(name+'.genesis',project)
  for(const format of ['srt','vtt']) writeFileSync('build/'+name+'.'+format,subtitle(project,id,format,sample))
}
