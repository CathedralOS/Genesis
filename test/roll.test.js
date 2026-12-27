import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {blank,swatch} from './artwork.js'
import {recording} from './recording.js'
import {motion} from '../src/local.js'
import {validate,edit,propose,brief,atFrame,createGroup,rollBrief,rollReply} from '../src/document.js'
import {rollCuts,rollLimits} from '../src/roll.js'
import {placeSequence} from '../src/sequence.js'
import {reviewProposal} from '../src/review.js'
import {cutFrames} from '../src/sheet.js'
import {renderWave} from '../src/audio.js'

const sample=motion()
const box=(id,first,last,fill)=>({type:'rect',id,x:32,y:32,width:40,height:48,fill,span:{first,last}})
const before=box('a',1,6,'#aabbcc'),after=box('b',7,13,'#334455')
const layer=(id,first,last)=>({id,type:'text',x:12,y:26,fill:'#123456',text:'Caption',size:16,span:{first,last}})
const doc=validate({...blank,frames:15,fps:24,layers:[before,after,layer('one',3,6),layer('two',7,12)],
  guides:[{frame:9,label:'local note'}],audio:{wav:recording().toString('base64'),gain:80,offset:1,muted:false}})
const roll={op:'roll',from:7,to:10,outgoing:['a'],incoming:['b']}
const both={...roll,outgoing:['one','a'],incoming:['two','b']}
const split=(id,frame)=>({op:'split',id,frame,newId:'next'})

test('rolling one boundary leaves other artwork, audio, guides and the outer range in place',()=>{
  assert.deepEqual(rollCuts(doc),[{from:7,outgoing:['a','one'],incoming:['b','two']}])
  assert.deepEqual(rollLimits(doc,roll),{min:2,max:13})
  assert.deepEqual(rollLimits(doc,both),{min:4,max:12})
  const next=edit(doc,[roll])
  assert.deepEqual(next.layers.map(l=>[l.span.first,l.span.last]),[[1,9],[10,13],[3,6],[7,12]])
  assert.equal(next.layers[2],doc.layers[2])
  const pair=edit(doc,[both])
  assert.deepEqual(pair.layers.map(l=>[l.span.first,l.span.last]),[[1,9],[10,13],[3,9],[10,12]])
  assert.deepEqual(cutFrames(pair),[0,1,2,3,9,10,12,13,14])
  assert.equal(pair.frames,doc.frames)
  assert.equal(pair.audio,doc.audio)
  assert.equal(pair.guides,doc.guides)
  assert.deepEqual(renderWave(pair,sample),renderWave(doc,sample))
  assert.deepEqual(rollCuts(doc).map(c=>c.from),[7])
})

test('the same Omega playback phase, fades, masks and keys survive every legal roll of a split sequence',()=>{
  const clip={frames:[45,72,113,200].map(v=>swatch(v,0,0).toString('base64'))}
  const {doc:input,id}=placeSequence({...blank,fps:24,frames:18},clip,{fps:13,mode:'bounce',reverse:true})
  const master=edit(input,[{op:'set',id,values:{fit:'cover',span:{first:1,last:16,fadeIn:8,fadeOut:6},
    mask:{points:[[-4,-4],[4,-4],[0,7]]},tracks:{cropZoom:[{frame:2,value:1,ease:'smooth'},{frame:14,value:3}]}}}])
  const parts=edit(master,[split(id,7)])
  const op={...roll,outgoing:[id],incoming:['next']}
  assert.deepEqual(rollLimits(parts,op),{min:2,max:16})
  for(let to=2;to<=16;to++){
    if(to===7) continue
    const changed=edit(parts,[{...op,to}])
    assert.strictEqual(changed.assets,master.assets)
    for(let f=0;f<18;f++){
      const visible=d=>atFrame(d,f,sample).filter(l=>l.exposure!==0).map(({span,id,...pose})=>pose)
      assert.deepEqual(visible(changed),visible(master),'Roll to '+to+' at frame '+f)
    }
    assert.deepEqual(edit(changed,[{...op,from:to,to:7}]),parts)
  }
})

test('a roll respects fixed source edges, group ranges, locks and one-frame shots',async()=>{
  const fixed=validate({...doc,layers:[{...before,span:{...before.span,fadeOut:3}},
    {...doc.layers[3],entrance:{duration:4}}]})
  const op={...roll,incoming:['two']}
  assert.deepEqual(rollLimits(fixed,op),{min:7,max:7})
  await assert.rejects(rollBrief(fixed,op),/No room/)
  assert.throws(()=>edit(fixed,[op]),/7 to 7/)
  const g=createGroup(doc,'pair',['a','b'])
  const grouped=edit(g,[{op:'set',id:'pair',values:{span:{first:4,last:11}}}])
  assert.deepEqual(rollLimits(grouped,roll),{min:5,max:11})
  for(const id of ['a','b','pair']) for(const key of ['locked','hidden']){
    const altered={...grouped,layers:grouped.layers.map(l=>l.id===id?{...l,[key]:true}:l)}
    assert.throws(()=>edit(altered,[roll]),/visible/)
  }
  const huge=validate({...blank,frames:65536,layers:[box('a',0,65533,'#111111'),box('b',65534,65535,'#222222')]})
  const one=edit(huge,[{...roll,from:65534,to:65535}])
  assert.equal(one.layers[1].span.first,65535)
  assert.equal(atFrame(one,65535,sample)[1].exposure,1)
  assert.deepEqual(rollLimits(one,{...roll,from:65535}),{min:1,max:65535})
})

test('scoped roll replies authorize both lists, validate the original cut and review both sides atomically',async()=>{
  const scope={layers:['b','a']}
  const info=await brief(doc,scope)
  assert.ok(info.operations.some(v=>v.includes('roll')))
  assert.ok(!JSON.stringify(info).includes('local note'))
  assert.equal(info.document.audio,undefined)
  assert.equal(info.document.guides,undefined)
  const patch={base:info.base,ops:[roll]}
  const report=await reviewProposal(doc,patch,scope,sample)
  assert.equal(report.items.length,1)
  assert.deepEqual(report.items[0].frames,[6,7,9,10])
  assert.deepEqual((await report.select([1])).doc,edit(doc,[roll]))
  for(const bad of [both,{...roll,incoming:['two']},{...roll,outgoing:['one']}])
    await assert.rejects(propose(doc,{base:info.base,ops:[bad]},scope,sample),/Only/)
  for(const narrower of ['a',{layers:['a']},{timing:['a','b']},{layout:['a','b']},['one','two']]){
    const {base}=await brief(doc,narrower)
    await assert.rejects(propose(doc,{base,ops:[roll]},narrower,sample))
  }
  await assert.rejects(propose(edit(doc,[roll]),patch,scope,sample),/Stale/)
  await assert.rejects(propose(doc,patch,undefined,sample),/Stale/)
})

test('malformed or nonadjacent rolls fail without partial edits and CLI pipes accept two ID lists',()=>{
  const original=structuredClone(doc)
  for(const bad of [{from:0},{from:3},{to:7},{to:9.1},{to:14},{incoming:['b','b']},{incoming:['a']},
    {incoming:'b'},{incoming:[]},{outgoing:null},{outgoing:['other']},{unexpected:true}]){
    assert.throws(()=>edit(doc,[{op:'set',id:'a',values:{x:1}},{...roll,...bad}]))
  }
  assert.deepEqual(doc,original)
  const cli=(...args)=>spawnSync(process.execPath,['src/cli.js','roll','-',...args],{input:JSON.stringify(doc),timeout:10000})
  const result=cli('7','10','one,a','two,b')
  assert.equal(result.status,0,result.stderr.toString())
  assert.deepEqual(JSON.parse(result.stdout),edit(doc,[both]))
  for(const args of [['7','9','a'],['7','3','a,','b'],['7','7','a','b'],['7','10','a','b','c']]){
    const bad=cli(...args)
    assert.equal(bad.status,1)
    assert.equal(bad.stdout.length,0)
  }
})

test('a cut brief discloses timing and checked IDs only, and imports a single matching operation',async()=>{
  const info=await rollBrief(doc,roll)
  assert.deepEqual(Object.keys(info),['instruction','fps','frames','min','max','reply'])
  assert.deepEqual(info.reply.ops,[{...roll,to:7}])
  for(const text of ['Caption','local note','one"','aabbcc','RIFF','audio','guides']) assert.ok(!JSON.stringify(info).includes(text))
  const reply={base:info.reply.base,ops:[roll]}
  assert.equal(await rollReply(doc,roll,reply),10)
  await assert.rejects(rollReply(doc,roll,info.reply),/different/)
  await assert.rejects(rollReply(doc,roll,{...reply,base:'other'}),/Stale/)
  for(const ops of [[roll,roll],[both],[{...roll,from:3}],[{op:'set',id:'a',values:{x:5}}]])
    await assert.rejects(rollReply(doc,roll,{base:reply.base,ops}),/one roll/)
  const cli=spawnSync(process.execPath,['src/cli.js','roll','-','7','--brief','a','b'],{input:JSON.stringify(doc),timeout:10000})
  assert.equal(cli.status,0,cli.stderr.toString())
  assert.deepEqual(JSON.parse(cli.stdout),info)
})
