// Run after beacon.js. Both the human notes and replacement are local
// examples, so the review round trip works without a model or account.
import {writeFileSync} from 'node:fs'
import {propose,revision} from '../src/document.js'
import {makeNotes,feedback} from '../src/feedback.js'
import {load,motion} from '../src/local.js'

const sample=motion(),scope={timing:['story']}
const doc=load('build/Marked.genesis.json')
const patch=load('build/Crossing.proposal.json')
const notes=makeNotes(doc,patch.base,await revision(patch),[
  {first:0,last:43,text:'Keep the other three cuts on their current guide frames. Preserve the ten-second runtime.'},
  {first:20,last:20,text:'Let the title linger. Move the first cut from frame 17 to 21, just after this beat.'}
])
const request=await feedback(doc,patch,notes,scope,sample)
const replacement=structuredClone(patch)
replacement.ops[0].markers[0][1]=21
await propose(doc,replacement,scope,sample)
for(const [name,data] of Object.entries({'review.notes':notes,'revision-request':request,'revised.proposal':replacement}))
  writeFileSync('build/Crossing.'+name+'.json',JSON.stringify(data,null,2)+'\n')
