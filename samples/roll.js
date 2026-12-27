// Lengthen the blue interval by rolling each edge with the clock label.
// The second reply binds to the first result, just like two editor sessions.
import {readFileSync,writeFileSync} from 'node:fs'
import {propose,rollBrief,rollReply} from '../src/document.js'
import {rollCuts} from '../src/roll.js'

const save=(name,value)=>writeFileSync('build/'+name+'.json',JSON.stringify(value,null,2)+'\n')
let doc=JSON.parse(readFileSync('build/Two-Hours.genesis.json'))
for(const [name,from,to] of [['Earlier',48,32],['Longer-Dusk',84,96]]){
  const cut=rollCuts(doc).find(c=>c.from===from)
  const info=await rollBrief(doc,cut)
  const reply=structuredClone(info.reply)
  reply.ops[0].to=to
  await rollReply(doc,cut,reply)
  save(name+'.brief',info)
  save(name+'.proposal',reply)
  doc=await propose(doc,reply,{layers:[...cut.outgoing,...cut.incoming]})
  save(name+'.genesis',doc)
}
