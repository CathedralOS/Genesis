import {test} from 'node:test'
import assert from 'node:assert/strict'
import {atFrame,brief,edit,placeImage,propose,shiftBounds,validate} from '../src/document.js'
import {motion} from '../src/local.js'
import {intervalMode} from '../src/motion.js'
import {svg} from '../src/render.js'
import {rangeGesture} from '../web/range.js'
import {blank,swatch} from './artwork.js'

const sample=motion()
const layer={id:'title',type:'text',x:0,y:20,text:'Headline',size:20,fill:'#000000'}
const doc=validate({...blank,frames:20,layers:[layer]})
const trim=span=>({op:'set',id:'title',values:{span}})
const shift=by=>({op:'shift',id:'title',by})
const exposure=(d,f)=>atFrame(d,f,sample)[0].effectiveOpacity

test('Omega exposure handles one-frame cuts, full-length fades, and interleaved motion modes',()=>{
  const requests=[],expected=[]
  for(const [first,last,rise,fall] of [[0,0,0,0],[65535,65535,0,0],[0,65535,65535,0],
    [0,65535,0,65535],[260,900,4,636],[50,899,0,0],[0,65535,32767,32768]]){
    for(const frame of new Set([0,first,first+rise,last-fall,last,65535,32768,...Array.from({length:110},(_,i)=>i*11)])){
      requests.push([frame,first,last,intervalMode,rise,fall],[0,0,1,0])
      expected.push(frame<first||frame>last?0:Math.min(1,rise?(frame-first)/rise:1,fall?(last-frame)/fall:1),0)
    }
  }
  const result=sample(requests)
  for(const [i,n] of result.entries()) assert.ok(Math.abs(n-expected[i])<1/65535,JSON.stringify(requests[i]))
})

test('hard cuts include both endpoints, fades multiply animated opacity and reset restores the source',()=>{
  const hard=edit(doc,[trim({first:3,last:3})])
  assert.deepEqual([2,3,4].map(f=>exposure(hard,f)),[0,1,0])
  assert.ok(!svg(hard,2,sample).includes('Headline'))
  assert.ok(svg(hard,3,sample).includes('Headline'))
  assert.deepEqual(edit(hard,[trim({})]),doc)
  const timed=edit(doc,[trim({first:2,last:11,fadeIn:3,fadeOut:3}),
    {op:'key',id:'title',frame:2,property:'opacity',value:0.5},
    {op:'key',id:'title',frame:11,property:'opacity',value:1}])
  for(const [frame,gain] of [[1,0],[2,0],[3,1/3],[4,2/3],[5,1],[8,1],[9,2/3],[10,1/3],[11,0],[12,0]]){
    const l=atFrame(timed,frame,sample)[0]
    assert.equal(l.exposure,gain)
    assert.equal(l.effectiveOpacity,l.opacity*gain)
    assert.ok(l.opacity>=0.5)
  }
  const hidden=edit(timed,[{op:'set',id:'title',values:{hidden:true}}])
  assert.equal(exposure(hidden,7),0)
  const image=placeImage(doc,swatch(0,0,255).toString('base64'))
  const imageCut=edit(image,[{op:'set',id:'image1',values:{span:{first:7}}}])
  assert.ok(!svg(imageCut,6,sample).includes('image/png'))
  assert.ok(svg(imageCut,7,sample).includes('image/png'))
})

test('trim preserves keys, shift moves all of them, and invalid edits fail atomically',async()=>{
  const animation={opacity:[{frame:1,value:0.7,ease:'smooth'},{frame:16,value:1}],x:[{frame:7,value:30}]}
  const original=edit(doc,[{op:'set',id:'title',values:{tracks:animation}}])
  const span={first:3,last:12,fadeIn:2,fadeOut:3}
  const timed=edit(original,[trim(span)])
  assert.deepEqual(timed.layers[0].tracks,animation)
  assert.deepEqual(shiftBounds(timed.layers[0],doc.frames),{min:-1,max:3})
  const {base}=await brief(original,'title')
  const result=await propose(original,{base,ops:[trim(span),shift(3)]},'title')
  assert.deepEqual(result.layers[0].span,{first:6,last:15,fadeIn:2,fadeOut:3})
  assert.deepEqual(result.layers[0].tracks.opacity.map(k=>k.frame),[4,19])
  assert.deepEqual(result.layers[0].tracks.x,[{frame:10,value:30}])
  assert.deepEqual(edit(result,[shift(-3)]),timed)
  assert.deepEqual(edit(timed,[trim({})]),original)
  const locked={...timed,layers:[{...timed.layers[0],locked:true}]}
  assert.throws(()=>edit(locked,[shift(1)]),/locked/)
  await assert.rejects(propose(original,{base,ops:[{...shift(1),id:'other'}]},'title'),/Only set/)
  const before=JSON.stringify(timed)
  for(const by of [0,1.5,'1',4,-2,null]) assert.throws(()=>edit(timed,[shift(by)]))
  for(const invalid of [null,[],{first:-1},{last:20},{first:8,last:7},{fadeOut:-2},{fadeIn:1.5},
    {first:2,last:6,fadeIn:3,fadeOut:2},{first:null},{ease:'smooth'}])
    assert.throws(()=>edit(timed,[shift(1),trim(invalid)]))
  assert.equal(JSON.stringify(timed),before)
})

test('range gestures clamp to the composition, keys and the minimum fade duration',()=>{
  const l={...layer,span:{first:4,last:14,fadeIn:2,fadeOut:3},tracks:{x:[{frame:18,value:3}]}}
  const left=rangeGesture(l,20,'first',4),right=rangeGesture(l,20,'last',14),move=rangeGesture(l,20,null,10)
  assert.equal(left(-90).frame,0)
  assert.equal(left(99).frame,9)
  assert.equal(right(-99).frame,9)
  assert.equal(right(99).frame,19)
  assert.deepEqual(move(99).op,shift(1))
  assert.deepEqual(move(-99).op,shift(-4))
  assert.equal(move(0).op,null)
})

test('sample shot boundaries include both neighbors and use only the authorized visible layers',async()=>{
  const {load}=await import('../src/local.js')
  const {cutFrames,previewView,sheetGrid}=await import('../src/sheet.js')
  const d=validate(load('samples/form-in-motion.genesis.json'))
  assert.deepEqual(cutFrames(d),[47,48,95,96])
  assert.deepEqual(cutFrames(previewView(d,'lines')),[95,96])
  assert.deepEqual(cutFrames(previewView(d,'form')),[47,48])
  assert.deepEqual(cutFrames(previewView(d,'progress')),[])
  assert.throws(()=>sheetGrid(d,[0],true),/cuts or explicit/)
  assert.throws(()=>sheetGrid(doc,undefined,true),/No layer cuts/)
  const one=edit(doc,[trim({first:5,last:5})])
  assert.deepEqual(cutFrames(one),[4,5,6])
  assert.deepEqual(cutFrames(edit(one,[{op:'set',id:'title',values:{hidden:true}}])),[])
  for(const [frame,id] of [[47,'count1'],[48,'count2'],[95,'count2'],[96,'count3']]){
    const drawing=svg(d,frame,sample)
    assert.ok(drawing.includes('data-layer="'+id+'"'))
    assert.equal(drawing.match(/data-layer="count/g).length,1)
  }
})
