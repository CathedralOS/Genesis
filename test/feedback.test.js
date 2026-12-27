import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {load,motion} from '../src/local.js'
import {reviewProposal} from '../src/review.js'
import {brief,propose,revision} from '../src/document.js'
import {checkComment,feedback,makeNotes,readNotes} from '../src/feedback.js'
import {placeAudio} from '../src/audio.js'
import {recording} from './recording.js'

const project='samples/phase.genesis.json',file='samples/pulse.proposal.json'
const doc=load(project),patch=load(file),sample=motion()
const item={first:44,last:46,text:'Slow the pulse\nKeep the shape.'}
const notes=makeNotes(doc,patch.base,await revision(patch),[item])

test('notes bind the selected edits and base with no hidden project or operation data',async()=>{
  const review=await reviewProposal(doc,patch,'sun',sample)
  const subset=(await review.select([2])).patch
  const changed=structuredClone(patch)
  changed.ops[0].values.fill='#ffcc11'
  assert.deepEqual(Object.keys(notes).sort(),['base','genesisNotes','notes','proposal'])
  assert.deepEqual(await readNotes(doc,{ops:patch.ops,base:patch.base},notes),notes)
  for(const other of [changed,subset,{...patch,ops:patch.ops.toReversed()}])
    await assert.rejects(readNotes(doc,other,notes),/different proposal/)
  await assert.rejects(readNotes(doc,{...patch,base:'other'},notes),/different project/)
  await assert.rejects(feedback(doc,patch,notes,'core',sample),/Stale/)
  await assert.rejects(feedback({...doc,title:'Updated'},patch,notes,'sun',sample),/Stale/)
  await assert.rejects(propose(doc,notes,'sun'),/unknown/)
  const request=await feedback(doc,patch,notes,'sun',sample)
  assert.deepEqual(request.brief,await brief(doc,'sun'))
  assert.deepEqual(request.proposal,patch)
  assert.deepEqual(request.notes,[item])
  await assert.rejects(propose(doc,request,'sun'),/unknown/)
  request.proposal.ops[0].id='number'
  assert.equal(patch.ops[0].id,'sun')
})

test('plain notes reject extra data, bad ranges, oversized lists, malformed text and unknown versions',async()=>{
  for(const bad of [null,[],{}, {...notes,genesisNotes:2},{...notes,ops:[]},
    {...notes,notes:Array(65).fill(item)},{...notes,notes:[]},{...notes,notes:[null]}])
    await assert.rejects(readNotes(doc,patch,bad))
  for(const change of [{first:47},{last:181},{first:-1},{last:46.5},{first:'44'},{text:' '},
    {text:12},{text:'a\u0000b'},{text:'\ud800'},{text:'x'.repeat(513)},{image:'bytes'}])
    assert.throws(()=>checkComment(doc,{...item,...change}))
  const edge={first:180,last:180,text:'界'.repeat(512)}
  assert.equal(makeNotes(doc,patch.base,notes.proposal,Array(64).fill(edge)).notes.length,64)
})

test('timing revision request keeps private guides, audio and layer fields outside the packet',async()=>{
  const source=load('samples/form-in-motion.genesis.json')
  source.guides=[{frame:14,label:'not approved'},{frame:43,label:'chapter',share:true}]
  const scene=placeAudio(source,recording().toString('base64'))
  const scope={timing:['disc']}
  const {base}=await brief(scene,scope)
  const timing={base,ops:[{op:'pace',markers:[[48,42]]}]}
  const file=makeNotes(scene,base,await revision(timing),[{first:42,last:42,text:'Hold until 43.'}])
  const request=await feedback(scene,timing,file,scope,sample)
  const raw=JSON.stringify(request)
  for(const privateValue of ['not approved','Vermilion','#ff542d',scene.audio.wav,scene.title])
    assert.ok(!raw.includes(privateValue))
  assert.deepEqual(request.brief.document.guides,[{frame:43,label:'chapter'}])
  const revised={base,ops:[{op:'pace',markers:[[48,43]]}]}
  assert.equal((await propose(scene,revised,scope,sample)).layers[0].span.last,42)
  assert.equal(scene.layers[0].span.last,47)
})

test('feedback CLI accepts notes on stdin, rejects mismatches and emits no partial request',async()=>{
  const run=(args,input)=>spawnSync(process.execPath,['src/cli.js','feedback',...args],
    {input:JSON.stringify(input),encoding:'utf8',timeout:10000})
  const args=[project,file,'-','sun']
  const result=run(args,notes)
  assert.equal(result.status,0,result.stderr)
  assert.deepEqual(JSON.parse(result.stdout),await feedback(doc,patch,notes,'sun',sample))
  for(const [names,bad] of [[args,{...notes,proposal:'other'}],[args,{...notes,notes:[]}],
    [[project,file,'-','number'],notes],[[project,file],notes],[['-',file,'-','sun'],notes],
    [[project,file,'-','sun','stray'],notes]]){
    const failed=run(names,bad)
    assert.equal(failed.status,1)
    assert.equal(failed.stdout,'')
  }
})
