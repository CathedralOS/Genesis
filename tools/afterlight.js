import {readFileSync,writeFileSync} from 'node:fs'
import {clock} from '../studio/clock.js'
import {parse,write,edit} from '../studio/project.js'
const resolve=clock(readFileSync('build/clock/genesis_clock.wasm'))
const names=['Eclipse','Icefall','Solar flare','Nightfall','Dust veil','Aurora','Rose sky','Blue hour','Twilight','Tundra','Burnout','Violet','Solstice','Viridian','Ember','Nocturne','Arrival','Glacier']
const shots=['Departure','The ridge','First light','Crossing','The signal','Homeward']
const labels=['Main cut','Long exposure','Slow passage','Still horizon','Cold open','Blue shift','Short cut','Sunrise','Warm grade','Overcast','Teaser','Dark ending','Festival cut','Extended','Vertical draft','Last transmission','Solitary']
const parents=[-1,0,1,1,0,4,4,0,7,7,7,0,11,11,11,11,11]
let text='genesis 1 24 Afterlight\n'
const durations=[96,120,144,96,120,144]
for(let i=0;i<24;i++) text+='media a'+(i+1)+' '+(i<18?[144,216,96,144,168,120][i%6]:durations[i-18])+' a'+(i+1)+'.jpg\n'
for(const [i,label] of shots.entries()){
  const id='s'+(i+1)
  text+='shot '+id+' a'+(i===2?1:19+i)+' '+label+'\n'
  if(i===2) names.forEach((name,k)=>text+='take '+id+' a'+(k+1)+' '+([1,4,7].includes(k)?'keep':'open')+' '+name+'\n')
  else for(const [j,k] of [19+i, (i*3+5)%18+1,(i*3+7)%18+1].entries())
    text+='take '+id+' a'+k+' open '+(j?names[k-1]:label)+'\n'
}
for(const [i,label] of labels.entries()){
  const id='b'+i
  text+='branch '+id+' '+(i?'b'+parents[i]:'-')+' '+label+'\n'
  for(let j=0;j<6;j++){
    if((i===6||i===10)&&[0,4].includes(j)) continue
    const pin=i&&j!==2&&j===i%6?'a'+((j*3+(i%2?5:7))%18+1):'*'
    const rule=j===2&&i%4===1?'hold trim 0..144':j===2&&i%4===3?'trim 24..132':'follow'
    text+='cut '+id+' s'+(j+1)+' '+pin+' '+rule+'\n'
  }
}
const project=edit(parse(text,resolve),[
  ['recipe','a22','80','@s3','Continue the selected sky across the pass'],
  ['recipe','a23','45','a22','Match the last frame at the signal tower'],
  ['recipe','a24','60','a22,a23','Resolve the horizon into evening']
],resolve)
writeFileSync('samples/afterlight/afterlight.genesis',write(project))
