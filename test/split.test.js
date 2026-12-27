import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {motion,raster} from '../src/local.js'
import {createGroup,atFrame,brief,edit,pace,propose,validate} from '../src/document.js'
import {placeSequence} from '../src/sequence.js'
import {effectRange,timings} from '../src/pace.js'
import {cutFrames} from '../src/sheet.js'
import {reviewProposal} from '../src/review.js'
import {insert} from '../src/transfer.js'
import {svg} from '../src/render.js'
import {nextPiece} from '../src/split.js'
import {rangeGesture} from '../web/range.js'
import {blank,swatch} from './artwork.js'

const sample=motion()
const split=(id,frame,newId='second')=>({op:'split',id,frame,newId})
const span={first:2,last:17,fadeIn:6,fadeOut:7}
const path={type:'path',id:'stroke',x:30,y:31,points:[[-15,14],[0,-15],[15,14]],fill:'none',stroke:'#aa2200',
  strokeWidth:4,draw:12,drawEase:'smooth',span,tracks:{rotation:[{frame:1,value:0,ease:'smooth'},{frame:18,value:90}]}}
const text={type:'text',id:'words',text:'one\ntwo',size:13,x:10,y:28,fill:'#000000',
  span,entrance:{duration:8,stagger:4,rise:6}}
const master=createGroup({...blank,frames:20,fps:24,layers:[path,text]},'card',['stroke','words'],{pivot:[32,32]})
const render=async(doc,f)=>(await raster(svg(doc,f,sample))).asPng()
const active=(doc,frame)=>atFrame(doc,frame,sample).filter(l=>l.type!=='group' && l.exposure!==0)
  .map(({id,span,name,...pose})=>pose)
function sameFrames(a,b){
  assert.equal(a.frames,b.frames)
  for(let i=0;i<a.frames;i++) assert.deepEqual(active(a,i),active(b,i),'Frame '+i)
}

test('splitting a group member during reveals, arrivals, or either fade preserves all pixels',async()=>{
  const before=structuredClone(master)
  for(const frame of [3,6,10,15,17]){
    const result=edit(master,[split('stroke',frame),split('words',frame,'nextWords')])
    assert.deepEqual(result.layers.map(l=>l.id),['stroke','second','words','nextWords','card'])
    assert.deepEqual(result.layers.at(-1).members,['stroke','second','words','nextWords'])
    assert.deepEqual(timings(result).cuts,[2,frame,18])
    assert.ok(cutFrames(result).includes(frame-1) && cutFrames(result).includes(frame))
    sameFrames(master,result)
    for(const f of [frame-1,frame]) assert.deepEqual(await render(master,f),await render(result,f))
  }
  assert.deepEqual(master,before)
})

test('successive cuts retain sequence phase through mixed rates, reversal, masks, cropping and every playback mode',()=>{
  const clip={frames:[0,75,130,201,249].map(v=>swatch(v,230,71).toString('base64'))}
  for(const mode of ['loop','bounce','hold']) for(const reverse of [true,false]){
    const {doc,id}=placeSequence({...blank,frames:51,fps:24},clip,{fps:17,mode,reverse,start:2,offset:1})
    const input=edit(doc,[{op:'set',id,values:{fit:'cover',width:18,height:23,mask:{points:[[-6,1],[0,8],[6,1]]},
      tracks:{cropX:[{frame:0,value:85,ease:'ease-in'},{frame:50,value:12}]}}}])
    const next=edit(input,[split(id,5),split('second',19,'third'),split('second',11,'middle')])
    assert.strictEqual(next.assets,input.assets)
    assert.deepEqual(next.layers.map(l=>l.id),[id,'second','middle','third'])
    sameFrames(input,next)
    assert.notEqual(next.layers[0].tracks,next.layers[1].tracks)
    const revised=edit(next,[{op:'key',id:'second',property:'cropX',frame:7,value:0}])
    assert.deepEqual(revised.layers[0],next.layers[0])
    assert.equal(revised.layers[1].tracks.cropX.length,3)
  }
})

test('split edges trim without restarting motion and shifting may carry source time beyond the composition',()=>{
  const input={...master,layers:[text]}
  const result=edit(input,[split('words',7)])
  const [left,right]=result.layers
  const extend=rangeGesture(right,20,'first',7)(-3)
  assert.deepEqual(extend.span,{...span,first:4,lead:2})
  const exposed=edit({...input,layers:[right]},[extend.op])
  assert.deepEqual(active(exposed,4),active(input,4))
  const shorten=rangeGesture(left,20,'last',6)(-4)
  assert.equal(shorten.span.last,2)
  assert.equal(shorten.span.trail,15)
  validate(edit(result,[shorten.op]))
  for(const [piece,by] of [[right,-7],[left,13]]){
    const moved=edit({...input,layers:[piece]},[{op:'shift',id:piece.id,by}])
    for(let f=piece.span.first;f<=piece.span.last;f++) assert.deepEqual(active(moved,f+by),active(input,f))
    const twice=pace(moved,40,[],sample)
    assert.equal(effectRange(twice.layers[0],40).first,2*(span.first+by))
  }
})

test('retiming and frame-rate conversion map both sides of a cut together',()=>{
  const splitDoc=edit(master,[split('stroke',6),split('words',6,'part2')])
  for(const markers of [[],[[6,13],[14,24]]]){
    const input=pace(master,36,markers,sample)
    const next=pace(splitDoc,36,markers,sample)
    assert.equal(next.layers[0].span.last+1,next.layers[1].span.first)
    sameFrames(input,next)
  }
  for(const fps of [20,30,48]){
    const copy=d=>insert({...blank,fps},d,'card',sample,{start:5}).doc
    const after=copy(splitDoc)
    assert.equal(after.layers[0].span.last+1,after.layers[1].span.first)
    sameFrames(copy(master),after)
  }
})

test('splits validate fresh IDs, layer limits, lock state, group ownership and source duration atomically',()=>{
  const old=structuredClone(master)
  const op=split('words',7)
  for(const bad of [{frame:2},{frame:18},{frame:3.5},{newId:'stroke'},{newId:'?'},{newId:''},{newId:undefined},{id:'card'},{x:3}])
    assert.throws(()=>edit(master,[{...op,...bad}]))
  for(const id of ['card','words']) assert.throws(()=>edit({...master,layers:master.layers.map(l=>l.id===id?{...l,locked:true}:l)},[op]),/lock/)
  for(const bad of [{lead:-1},{trail:0.1},{lead:65534,trail:1},{lead:null},{trail:'4'}])
    assert.throws(()=>edit(master,[{op:'set',id:'words',values:{span:{...span,...bad}}}]))
  const long='Z'.repeat(64)
  const full={...master,layers:Array.from({length:256},(_,i)=>({...text,id:'layer'+i}))}
  assert.throws(()=>edit(full,[split('layer0',3)]),/256/)
  assert.equal(nextPiece([{id:long.slice(2)+'_2'}],long),long.slice(2)+'_3')
  assert.deepEqual(master,old)
  const limit=validate({...blank,frames:65536,layers:[{...text,span:{fadeIn:65535}}]})
  const final=edit(limit,[split('words',65535)])
  assert.deepEqual(active(limit,65535),active(final,65535))
})

test('only whole-project proposals can split, review shows the seam and rejects dependent edits alone',async()=>{
  const ops=[split('words',11),{op:'set',id:'second',values:{fill:'#123456'}}]
  const info=await brief(master)
  assert.ok(info.operations.some(rule=>rule.includes('split')))
  const report=await reviewProposal(master,{base:info.base,ops},undefined,sample)
  assert.deepEqual(report.items[0].frames,[10,11])
  sameFrames(master,(await report.select([1])).doc)
  await assert.rejects(report.select([2]),/missing/)
  assert.equal(report.full.layers.find(l=>l.id==='second').fill,'#123456')
  for(const scope of ['words',{layers:['words']},{group:'card'}]){
    const {base}=await brief(master,scope)
    await assert.rejects(propose(master,{base,ops:[ops[0]]},scope,sample),/Only/)
  }
})

test('CLI split supports pipes, auto IDs and explicit names with no partial output on failure',()=>{
  const run=(...args)=>spawnSync(process.execPath,['src/cli.js','split','-','words',...args],{input:JSON.stringify(master),timeout:10000})
  for(const args of [['9'],['9','ending']]){
    const out=run(...args)
    assert.equal(out.status,0,out.stderr.toString())
    assert.deepEqual(JSON.parse(out.stdout),edit(master,[split('words',9,args[1]??'words_2')]))
  }
  for(const args of [[],['2'],['5.5'],['19'],['4','words'],['4','a','b']]){
    const bad=run(...args)
    assert.equal(bad.status,1)
    assert.equal(bad.stdout.length,0)
  }
})

test('a shifted piece with a hidden source end beyond the 16-bit frame limit transfers using elapsed time',()=>{
  const input=validate({...blank,fps:60,frames:65536,layers:[{...text,span:{first:64000,last:65535,fadeOut:128}}]})
  const left=edit(input,[split('words',64200),{op:'shift',id:'words',by:1200}])
  const out=insert({...blank,fps:30},left,'words',sample).doc
  assert.deepEqual(effectRange(out.layers[0],out.frames),{first:32600,last:33368,fadeIn:0,fadeOut:64})
  assert.equal(active(out,32620)[0].exposure,1)
})
