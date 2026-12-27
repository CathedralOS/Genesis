import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {clock} from '../studio/clock.js'
import {read} from '../workbench/model.js'
import {picturePlan,moveClip,splitClip,trimAudio,pixels,paint} from '../workbench/core.js'
import {sounds} from '../workbench/sound.js'

const decode=clock(readFileSync('build/clock/genesis_clock.wasm'))
const parse=body=>read('genesis 3 24 Test\n'+body,decode)
const scene=read(readFileSync('samples/observatory.genesis','utf8'),decode)

test('Omega chooses active pictures across nested cuts ordered by track, including held tails',()=>{
  const ids=at=>picturePlan(scene,'film',at).map(j=>j.node.id)
  assert.deepEqual(ids(59),['film','blue','scene','ridge','title1'])
  assert.deepEqual(ids(60),['film','blue','scene','dusk','title1'])
  assert.deepEqual(ids(72),['film','blue','scene','dusk'])
  assert.deepEqual(ids(120),['film','amber','scene','ridge','title1'])
  const p=parse('timeline t 32 32 T\nclip t V2 v 0 100 50 50 100 hold trim 4..15\nclip t V1 v 0 100 50 50 100 follow\nmedia v 10 a.mp4\nvideo v 40 40 1 A\n')
  assert.deepEqual(picturePlan(p,'t',6).slice(1).map(j=>[j.slot,j.time]),[[1,6],[0,9]])
  assert.deepEqual(picturePlan(p,'t',10).slice(1).map(j=>[j.slot,j.time]),[[0,9]])
})
test('large projects exceed a megabyte and simultaneous requests grow beyond one batch',()=>{
  const row='clip t V1 v 0 100 50 50 100 hold trim 0..3\n'
  const p=parse('canvas v 2 2 Test\ntimeline t 2 2 Film\n'+row.repeat(24000))
  assert.equal(picturePlan(p,'t',1).length,24001)
  assert.equal(p.nodes.get('t').frames,3)
})
test('Omega computes audio spans after a sub-frame trim and pads held footage with silence',()=>{
  const p=parse('media a 100 a.wav\naudio a 1000 125 500 75 0 0 A\ntimeline t 2 2 Cut\nclip t A1 a 24 50 50 50 100 hold trim 0..24\n')
  assert.equal(p.nodes.get('a').frames,9)
  const [s]=sounds(p,p.nodes.get('t'))
  assert.deepEqual([s.at,s.offset,s.length,s.gain],[1,.125,.375,.375])
  assert.deepEqual(sounds(p,p.nodes.get('t'),1.5,0.5),[])
})
test('clip splits, edge drags, moves and audio selections are bounded at the source',()=>{
  const c={first:8,length:12,at:4,rule:'trim 8..20'}
  assert.deepEqual(splitClip(c,9).map(s=>[s.at,s.first,s.length]),[[4,8,5],[9,13,7]])
  assert.throws(()=>splitClip(c,16),/playhead/)
  assert.equal(moveClip(c,'left',-10).rule,'hold trim 4..20')
  assert.equal(moveClip(c,'right',-200).length,1)
  assert.equal(moveClip(c,null,-12).at,0)
  const source={start:100,end:700}
  trimAudio(source,[.15,.8])
  assert.deepEqual(source,{start:250,end:700})
  assert.throws(()=>trimAudio(source,[0,.0001]),/millisecond/)
})
test('straight alpha, transparent edges and integer grading are reproducible',()=>{
  const b=new Uint8Array([255,0,0,255,0,0,0,0])
  pixels(4,[50],b,new Uint8Array([0,0,255,255,90,30,45,200]))
  assert.deepEqual([...b],[128,0,128,255,90,30,45,100])
  pixels(3,[100,100,0],b)
  assert.deepEqual([...b],[36,36,36,255,44,44,44,100])
  const pic=new Uint8Array(36)
  pic.set([255,0,0,255],16)
  pic.set([0,0,255,0])
  pixels(5,[3,3,1],pic)
  assert.deepEqual([...pic],Array(9).fill([255,0,0,28]).flat())
})
test('Omega paints a path once per pixel, erases it, and restores original translucent RGBA',()=>{
  const first=new Uint8Array(8*8*4)
  const center=4*(3*8+3)
  first.set([120,82,41,155],center)
  const stroke=(mode,points)=>({mode,color:'#f80307',width:4,points})
  const dab=stroke('brush',[3,3])
  const image=first.slice()
  paint(image,8,8,[dab])
  assert.deepEqual([...image.slice(center,center+4)],[248,3,7,255])
  assert.equal(image[3],0)
  const line=stroke('brush',[1,1,7,7])
  const a=first.slice(),b=first.slice()
  paint(a,8,8,[line])
  paint(b,8,8,[{...line,points:[1,1,7,7,1,1,7,7]}])
  assert.deepEqual(a,b)
  assert.equal(a[center+3],255)
  assert.equal(a[7*4+3],0)
  const eraser=stroke('erase',[3,3])
  paint(image,8,8,[eraser])
  assert.equal(image[center+3],0)
  paint(first,8,8,[line,eraser,stroke('restore',[3,3])])
  assert.deepEqual([...first.slice(center,center+4)],[120,82,41,155])
  assert.equal(first[4*(6*8+6)+3],255)
  assert.throws(()=>paint(first,8,8,[stroke('brush',[9000,10])]),/brush path/)
})
test('external edit mask inverts alpha and defaults to the whole image when opaque',()=>{
  const image=new Uint8Array([83,18,5,255,50,20,40,90,12,23,34,0])
  pixels(12,[],image)
  assert.deepEqual([...image],[0,0,0,255,165,165,165,255,255,255,255,255])
  pixels(12,[],image)
  assert.ok(image.every(x=>x===255))
})
