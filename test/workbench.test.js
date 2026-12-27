import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {read,write,downstream,rewire} from '../workbench/model.js'
import {sounds,level} from '../workbench/sound.js'
import {clock} from '../studio/clock.js'
import {storedArchive,openStored} from '../src/frames.js'

const decode=clock(readFileSync('build/clock/genesis_clock.wasm'))
const parse=body=>read('genesis 3 24 Program\n'+body,decode)
const scene=`media still 1 still.png
image still 960 540 Desert
stroke still erase #ffffff 43 10 20 30 40
media line 144 line.wav
audio line 6000 500 5500 80 500 200 Spoken
gain loud line 125 Boost
timeline scene 1280 720 Scene
clip scene V1 still 0 100 50 50 100 hold trim 0..120
clip scene A1 loud 24 50 50 50 100 trim 12..84
grade result scene 94 120 88 Late
timeline movie 1920 1080 Final
clip movie V1 result 48 80 50 50 100 trim 12..108
`
test('timeline → grade → timeline retains sound, placement, and IDs across a round trip',()=>{
  const p=parse(scene),m=p.nodes.get('movie')
  assert.equal(m.frames,144)
  assert.equal(m.type,'av')
  assert.equal(p.nodes.get('scene').clips[0].freeze,false)
  assert.deepEqual([...downstream(p,'line')],['loud','scene','result','movie'])
  assert.equal(write(read(write(p),decode)),write(p))
  const [clip]=sounds(p,m)
  assert.equal(clip.at,2.5)
  assert.equal(clip.offset,1)
  assert.equal(clip.gain,.4)
  assert.equal(clip.length,3)
  const [part]=sounds(p,m,3,1)
  assert.equal(part.at,0);assert.equal(part.offset,1.5);assert.equal(part.length,1)
  assert.equal(level(part,.25),.2)
})
test('shared changes propagate to 17 cuts while held and fixed placements retain their lengths',()=>{
  const source=scene.replace('hold trim 0..120','hold trim 0..48')
  const forks=Array.from({length:17},(_,i)=>'timeline t'+i+' 1280 720 Cut '+i+'\nclip t'+i+' V1 result 0 100 50 50 100 follow\n').join('')
  const p=parse(source+forks)
  assert.equal(p.nodes.get('movie').clips[0].conflict,true)
  const changed=parse(source.replace('0..48','0..168')+forks)
  for(let i=0;i<17;i++){
    assert.equal(p.nodes.get('t'+i).frames,96)
    assert.equal(changed.nodes.get('t'+i).frames,168)
  }
  assert.equal(changed.nodes.get('movie').frames,144)
  assert.equal(changed.nodes.get('movie').clips[0].conflict,false)
})
test('typed ports and both directions of nesting reject bad connections',()=>{
  assert.throws(()=>parse(scene.replace('grade result scene','grade result line')),/picture/)
  assert.throws(()=>parse(scene.replace('gain loud line','gain loud still')),/sound/)
  assert.throws(()=>parse(scene.replace('V1 still','V1 line')),/Incompatible/)
  assert.throws(()=>parse(scene.replace('V1 still','V1 movie')),/Circular/)
  const p=parse(scene)
  assert.throws(()=>rewire(p,p.nodes.get('scene'),0,'result'),/cycle/)
  assert.throws(()=>parse(scene.replace('still.png','../still.png')),/Invalid source/)
  assert.throws(()=>parse(scene.replace('12..108','12..0')),/Invalid cut/)
})
test('branching visual and audio operations do not double-count sound from image overlays',()=>{
  const p=parse(scene+'overlay comp result scene 80 50 50 50 Split\nmix mixdown comp loud 50 Sound\n')
  const nodes=sounds(p,p.nodes.get('mixdown'))
  assert.equal(nodes.length,2)
  assert.equal(nodes[0].gain,.5)
  assert.equal(nodes[1].gain,.5)
  assert.equal(p.nodes.get('mixdown').type,'av')
})
test('stored archives validate their payload and central directory',async()=>{
  const parts=[]
  for await(const part of storedArchive(1,async()=>['project.genesis',new TextEncoder().encode(scene)])) parts.push(part)
  const bytes=new Uint8Array(await new Blob(parts).arrayBuffer())
  assert.equal(new TextDecoder().decode(openStored(bytes,()=>true).get('project.genesis')),scene)
  assert.throws(()=>openStored(bytes.slice(0,-1),()=>true))
  assert.throws(()=>openStored(bytes,()=>false))
  bytes[55]^=1
  assert.throws(()=>openStored(bytes,()=>true))
})

import {attach,brief,checkBrief,substitute} from '../workbench/edits.js'
test('external edits keep immutable provenance, track upstream effects, and ignore layout and labels',()=>{
  const p=parse('canvas art 20 30 Base\ngrade tone art 100 90 80 Mood\ntimeline cut 60 80 Cut\nclip cut V1 tone 0 100 50 50 100 hold trim 0..10\n')
  const b=brief(p.nodes.get('tone'),2,40,'Fill')
  assert.throws(()=>checkBrief(p,b,3))
  assert.throws(()=>checkBrief(p,b.replace('estimate-cents 80','estimate-cents 2'),1))
  const origin=checkBrief(p,b,1)
  const node={op:'image',id:'result',file:'blue.png',raw:1,w:20,h:30,strokes:[],label:'Blue'}
  assert.throws(()=>attach(p,{...node,w:50},origin))
  attach(p,node,origin);p.nodes.set('result',node)
  const next=read(write(p),decode)
  assert.equal(substitute(next,'result','cut'),1)
  assert.throws(()=>rewire(next,next.nodes.get('result'),0,'art'))
  next.nodes.get('art').pos=[-50,20]
  next.nodes.get('tone').label='Evening'
  const moved=read(write(next),decode)
  assert.equal(moved.nodes.get('result').stale,false)
  moved.nodes.get('tone').brightness=50
  const updated=read(write(moved),decode)
  assert.throws(()=>checkBrief(updated,b,1),/changed/)
  assert.equal(updated.nodes.get('result').stale,true)
  assert.equal(updated.nodes.get('cut').stale,true)
  assert.equal(updated.nodes.get('cut').clips[0].ref,'result')
})
