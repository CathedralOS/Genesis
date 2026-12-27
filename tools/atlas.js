import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {clock} from '../studio/clock.js'
import {parse,edit,write} from '../studio/project.js'
const run=clock(readFileSync('build/clock/genesis_clock.wasm'))
const source=parse(readFileSync('samples/afterlight/afterlight.genesis','utf8'),run)
const out='build/atlas/'
mkdirSync(out,{recursive:true})
const portraits=['Ridgeline','Red shift','Whiteout','Dust storm','In orbit','Ultraviolet','Rainfall','Last light','Station 04']
const lines=['Beyond the ridge','First contact','Control','Under the ice','Listen','Open channel']
const clips=['Field report','Distress call','The crossing']
const description=['Mara, field astronomer. Burnt orange jacket at dusk.','Cockpit lighting. Head-on, close framing.','Profile in a winter parka. Diffuse light.','Sandstorm at the south landing site.','Helmet close-up, reflections in the visor.','Aurora seen from the command deck.','Wet weather gear along the coast.','Sunset on the plains, side profile.','Inside the research station.']
let base='genesis 2 24 Afterlight\nfolder characters - Characters\nfolder mara characters Mara\nfolder places - Locations\nfolder footage - Footage\n'
function group(id,parent,label,names,file,length){
  for(const [i] of names.entries()){
    base+='media '+id+(i+1)+' '+length(i)+' '+file(i)+'\n'
    if(id==='mara') base+='note '+id+(i+1)+' '+description[i]+'\n'
  }
  base+='set '+id+' '+parent+' '+id+'1 '+label+'\n'
  names.forEach((name,i)=>base+='variant '+id+' '+id+(i+1)+' open '+name+'\n')
}
group('mara','mara','Appearance',portraits,i=>'mara-0'+(i+1)+'.png',()=>120)
group('voice','mara','Voice lines',lines,i=>'line-'+(i+1)+'.wav',i=>Math.ceil((readFileSync(out+'line-'+(i+1)+'.wav').length-44)/2000))
group('report','footage','Transmission',clips,i=>'report-'+(i+1)+'.webm',i=>[96,144,120][i])
const project=parse(base,run)
for(const [id,m] of source.media) project.media.set(id,m)
for(const [id,s] of source.sets){
  s.parent='places'
  for(const t of s.takes.values()) t.mark='open'
  project.sets.set(id,s)
}
project.recipes=source.recipes
project.branches=source.branches
const ops=clips.map((label,i)=>['recipe','report'+(i+1),'40',i?'mara'+(i+1):'@mara','Camera move · '+label])
for(const {id} of project.branches.values()){
  ops.push(['layer',id,'portrait','V2','72','report','*','100','72','50','42','follow'])
  ops.push(['layer',id,'radio','A1','72','voice','*','90','50','50','100','follow'])
}
writeFileSync(out+'afterlight.genesis',write(edit(project,ops,run)))
