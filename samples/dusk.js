// Cut a moving photograph to a second palette, preserving the exact camera
// move and arch. Frames 48–83 change. Frame 84 returns to the first source.
import {execFileSync} from 'node:child_process'
import {readFileSync,writeFileSync} from 'node:fs'
import {brief,placeImage,propose} from '../src/document.js'
import {normalizeStill} from '../src/local.js'

const doc=JSON.parse(readFileSync('build/Last-Light.genesis.json'))
const save=(name,value)=>writeFileSync('build/'+name+'.json',JSON.stringify(value,null,2)+'\n')
const base=(await brief(doc)).base
const ops=[
  {op:'split',id:'image1',frame:48,newId:'dusk'},
  {op:'split',id:'dusk',frame:84,newId:'return'}
]
const pieces=await propose(doc,{base,ops})
save('Ridge-cuts.proposal',{base,ops})
save('Ridge-cuts.genesis',pieces)
const png=execFileSync(process.execPath,['src/cli.js','png','build/Blue-hour.genesis.json','22'])
const encoded=normalizeStill(png).toString('base64')
writeFileSync('build/Blue-hour.png',png)
const swapped=placeImage(pieces,encoded,'dusk')
const id='time'
const later={base:(await brief(swapped)).base,ops:[
  {op:'split',id,frame:48,newId:'later'},
  {op:'split',id:'later',frame:84,newId:'earlier'},
  {op:'set',id:'later',values:{text:'21:03',fill:'#1a6384'}}
]}
save('Dusk.genesis',swapped)
save('Dusk.proposal',later)
save('Two-Hours.genesis',await propose(swapped,later))
