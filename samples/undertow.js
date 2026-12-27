// Build a second animation from Pelagia without duplicating its artwork in source.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {createGroup,edit,validate} from '../src/document.js'

const read=name=>JSON.parse(readFileSync(new URL(name,import.meta.url)))
const source=validate(read('pelagia.genesis.json'))
const {ids,pivot}=read('drift.proposal.json').ops[0]
const group=createGroup({...source,title:'Undertow'},'medusa',ids,{pivot,name:'Jellyfish'})
const track=values=>values.map((value,i)=>({frame:i*24,value,ease:'smooth'}))
const tracks={
  x:track([690,750,792,732,690]),
  y:track([380,320,350,402,380]),
  rotation:track([14,6,-16,-8,14]),
  scale:track([0.76,0.87,0.93,0.84,0.76])
}
const animation=edit(group,[{op:'set',id:'medusa',values:{tracks}}])
mkdirSync('build',{recursive:true})
writeFileSync('build/Undertow.genesis.json',JSON.stringify(animation).replaceAll('},{"id":','},\n{"id":')+'\n')
