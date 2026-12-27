import {test} from 'node:test'
import assert from 'node:assert/strict'
import {blank,swatch} from './artwork.js'
import {motion} from '../src/local.js'
import {sequenceMode} from '../src/motion.js'
import {base64,checkPixels} from '../src/assets.js'
import {readSequence,numbered,placeSequence} from '../src/sequence.js'
import {frameArchive,openFrames} from '../src/frames.js'
import {validate,atFrame,edit,placeImage,brief,propose,createGroup,pace} from '../src/document.js'
import {previewView} from '../src/sheet.js'
import {extract,insert} from '../src/transfer.js'
import {outputView} from '../src/output.js'
import {svg} from '../src/render.js'

const sample=motion()
const pngs=[swatch(255,0,0),swatch(0,255,0),swatch(0,0,255)]
const [red,green,blue]=pngs.map(base64)
const base={...blank,frames:120}
const clip={frames:[red,green,blue,green],fps:15}
const options={start:3,reverse:true,offset:1}
const placed=placeSequence(base,clip,options)
const pose=(doc,frame)=>atFrame(doc,frame,sample).at(-1)
const file=(name,data)=>({name,size:data.length,read:()=>data})
const identity=data=>data
async function archive(doc,first,last,render){
  const chunks=[]
  for await(const bytes of frameArchive(doc,first,last,render)) chunks.push(bytes)
  return Buffer.concat(chunks)
}

test('Omega sequence selection matches rate, phase, direction and wrap rules at extreme frames',()=>{
  for(const [fps,rate] of [[1,120],[120,1],[30,24],[24,60],[120,120]]){
    const requests=[],expected=[]
    for(const count of [2,3,4,17,255,256]) for(const reverse of [0,1]) for(let mode=0;mode<3;mode++){
      for(const offset of [0,1,count-1]) for(const elapsed of [0,1,2,3,4,5,9,100,5000,65534,65535]){
        const tick=Math.floor(elapsed*rate/fps)+offset
        const last=count-1
        const bounce=last-Math.abs(tick%(2*last)-last)
        const index=[Math.min(tick,last),tick%count,bounce][mode]
        requests.push([elapsed,rate,fps,sequenceMode,count,offset*6+reverse*3+mode])
        expected.push(reverse?last-index:index)
      }
    }
    assert.deepEqual(sample(requests),expected)
  }
  assert.deepEqual(sample([[65535,120,0,sequenceMode,12,2],[4,24,24,sequenceMode,1,2]]),[0,0])
})

test('sequence starts at its layer boundary, deduplicates images and embeds only the sampled PNG in SVG',async()=>{
  const {doc,id}=placed
  assert.equal(doc.layers.length,1)
  assert.equal(Object.keys(doc.assets).length,3)
  await checkPixels(doc)
  assert.deepEqual(doc.layers[0].sequence,['img1','img2','img3','img2'])
  assert.equal(pose(doc,2).exposure,0)
  assert.doesNotMatch(svg(doc,2,sample),/image\/png/)
  for(const [frame,index] of [[3,2],[4,2],[5,1],[7,0],[9,3],[11,2]]){
    const layer=pose(doc,frame)
    assert.equal(layer.sourceFrame,index)
    assert.equal(doc.assets[layer.asset],clip.frames[index])
    const drawing=svg(doc,frame,sample)
    for(const ref of [red,green,blue]) assert.equal(drawing.includes(ref),ref===clip.frames[index])
  }
  const trimmed=edit(doc,[{op:'set',id,values:{span:{first:9,last:23}}}])
  assert.equal(pose(trimmed,9).sourceFrame,2)
  const shifted=edit(trimmed,[{op:'shift',id,by:11}])
  assert.equal(pose(shifted,20).sourceFrame,2)
  assert.equal(pose(shifted,35).exposure,0)
  assert.equal(pose(pace(trimmed,240,[],sample),18).sourceFrame,2)
  assert.deepEqual(base.layers,[])
})

test('model proposals can reschedule sequence playback without changing references or adding images',async()=>{
  const {doc,id}=placed
  const request=await brief(doc,id)
  assert.equal(Object.keys(request.document.imageDimensions).length,3)
  assert.ok(!JSON.stringify(request).includes(red))
  const op=playback=>({op:'set',id,values:{playback}})
  const apply=(...ops)=>propose(doc,{base:request.base,ops},id)
  const next=await apply(op({fps:30,mode:'hold'}))
  assert.equal(next.assets,doc.assets)
  assert.equal(pose(next,119).sourceFrame,3)
  for(const values of [{asset:'img2'},{sequence:['img1','img2']},{playback:{mode:'skip',fps:1}},
    {playback:{mode:'loop',fps:121}},{playback:{mode:'loop',fps:30,offset:4}},
    {playback:{mode:'loop',fps:30,reverse:1}},{playback:{mode:'bounce',fps:30,file:'path'}}]){
    await assert.rejects(apply({op:'set',id,values}))
  }
  const full=await brief(doc)
  await assert.rejects(propose(doc,{base:full.base,ops:[{op:'add',layer:{...doc.layers[0],id:'copy'}}]}))
  await assert.rejects(propose(doc,{base:full.base,ops:[{op:'set',id,values:{sequence:[]}}]}))
  assert.throws(()=>edit(placeImage(base,red),[op({fps:1,mode:'loop'})]))
})

test('transfer across rates remaps all references, keeps shared pixels and excludes unrelated images',()=>{
  const privatePng=base64(swatch(100,0,31))
  const extra=placeImage(placed.doc,privatePng)
  const scene=createGroup(extra,'plate',['image1'],{pivot:[32,32]})
  for(const view of [extract(scene,'plate'),outputView(scene,{isolate:'image1'}),previewView(scene,'image1')]){
    assert.deepEqual(view.assets,placed.doc.assets)
    assert.ok(!Object.values(view.assets).includes(privatePng))
    assert.ok(svg(view,3,sample).includes(blue))
  }
  const destination=placeImage(placeImage({...base,fps:60},privatePng),blue)
  const copy=insert(destination,scene,'plate',sample,{start:10}).doc
  const layer=copy.layers[2]
  assert.equal(layer.span.first,16)
  assert.equal(layer.playback.fps,15)
  assert.equal(Object.keys(copy.assets).length,4)
  assert.deepEqual(layer.sequence.map(id=>copy.assets[id]),clip.frames)
  for(const f of [3,4,5,9,33,119]){
    const member=atFrame(copy,10+f*2,sample)[2]
    assert.equal(member.sourceFrame,pose(placed.doc,f).sourceFrame)
  }
})

test('replacing, removing and duplicating sequence layers prune only unused media',()=>{
  const {id,doc}=placed
  const copy=insert(doc,doc,id,sample).doc
  const fork=placeImage(copy,red,id)
  assert.equal(fork.layers[0].sequence,undefined)
  assert.equal(fork.layers[0].playback,undefined)
  assert.equal(Object.keys(fork.assets).length,3)
  const pruned=edit(fork,[{op:'remove',id:fork.layers[1].id}])
  assert.deepEqual(pruned.assets,{img1:red})
  const again=placeSequence(pruned,clip,{replace:id}).doc
  assert.deepEqual(again.layers[0].span,doc.layers[0].span)
  assert.equal(edit(again,[{op:'remove',id}]).assets,undefined)
  assert.throws(()=>placeSequence({...doc,layers:[{...doc.layers[0],locked:true}]},clip,{replace:id}))
  assert.throws(()=>placeSequence(doc,clip,{replace:id,start:4}))
  assert.throws(()=>placeSequence(base,clip,{start:65535,extend:true}))
  assert.equal(placeSequence(base,clip,{start:119,extend:true}).doc.frames,127)
})

test('a sequence rejects missing, invalid and differently sized artwork before placement',async()=>{
  const bad=base64(swatch(1,2,3,255,12,12))
  assert.throws(()=>placeSequence(base,{frames:[red,bad]}),/matching image/)
  for(const sequence of [[],['img1'],['img1','img4'],['img2','img1','img3'],['img1',2],Array(257).fill('img1')]){
    assert.throws(()=>validate({...placed.doc,layers:[{...placed.doc.layers[0],sequence}]}))
  }
  const inputs=[file('cut10.png',pngs[1]),file('cut9.png',pngs[0]),file('cut011.PNG',pngs[2])]
  assert.deepEqual((await readSequence(inputs,identity)).frames,[red,green,blue])
  for(const names of [['a1.png','a3.png'],['a1.png','a01.png'],['a1.png','b2.png'],['bad','c1.png'],['a1.png']]){
    assert.throws(()=>numbered(names.map(name=>({name}))))
  }
  await assert.rejects(readSequence([inputs[0],file('cut11.png',swatch(1,2,3,255,1,1))],identity),/must be/)
  const job=new AbortController()
  await assert.rejects(readSequence(inputs,identity,{signal:job.signal,progress:()=>job.abort()}),/abort/i)
})

test('numbered ZIP is deterministic and rejects corrupt or noncanonical archives',async()=>{
  const doc={...base,width:32,height:16}
  const bytes=await archive(doc,42,44,f=>pngs[f-42])
  const opened=openFrames(bytes)
  assert.deepEqual(opened.files.map(f=>f.name),['frame-00042.png','frame-00043.png','frame-00044.png'])
  assert.deepEqual(bytes,await archive(doc,42,44,f=>pngs[f-42]))
  const result=await readSequence([file('genesis.zip',bytes)],identity)
  assert.deepEqual(result.frames,[red,green,blue])
  assert.equal(result.fps,doc.fps)
  for(const index of [0,8,14,26,30,50,bytes.indexOf(pngs[0])+15,bytes.length-72,bytes.length-2]){
    const damaged=Buffer.from(bytes)
    damaged[index]^=1
    assert.throws(()=>openFrames(damaged))
  }
  assert.throws(()=>openFrames(bytes.subarray(0,-1)))
  assert.throws(()=>openFrames(Buffer.concat([bytes,Buffer.of(0)])))
  await assert.rejects(archive(doc,1,120,()=>pngs[0]))
  await assert.rejects(archive({...doc,frames:65536},0,65535,()=>pngs[0]))
})
