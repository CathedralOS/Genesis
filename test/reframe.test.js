import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {anchors,defaultPlacement,placement,reframe,settings,targets} from '../src/reframe.js'
import {atFrame,brief,createGroup,edit,placeImage,propose,validate} from '../src/document.js'
import {load,motion} from '../src/local.js'
import {svg} from '../src/render.js'
import {blank,swatch} from './artwork.js'

const sample=motion()
const source=load('samples/phase.genesis.json')
const square={reframe:1,width:1080,height:1080}
const plan={reframe:1,width:720,height:1280,base:{mode:'fill',dx:-80},
  overrides:[{id:'pair',anchor:'bottom-left',zoom:145,dy:-24}]}
const close=(v,n)=>assert.ok(Math.abs(v-n)<1e-8,v+' ≠ '+n)
const grouped=createGroup(source,'pair',['orbit','sun'],{pivot:[833,438]})
const animated=edit(grouped,[{op:'set',id:'pair',values:{
  mask:{points:[[-170,-120],[240,-120],[210,170],[-200,120]]},
  tracks:{x:[{frame:0,value:833,ease:'smooth'},{frame:90,value:507}],
    scale:[{frame:0,value:.7,ease:'ease-out'},{frame:169,value:1.1}],
    rotation:[{frame:10,value:12},{frame:180,value:-68}],
    'mask:0':[{frame:5,value:[-100,-155]},{frame:89,value:[-200,-125]}]}
}}])
const temp=t=>{
  const cwd=mkdtempSync(resolve('build/framing-'))
  t.after(()=>rmSync(cwd,{recursive:true,force:true}))
  return cwd
}

test('reframe computes uniform crop, fit, pixel size, width and height at all nine anchors',()=>{
  const original=structuredClone(source)
  for(const [mode,ratio] of Object.entries({fit:.9,fill:1.2,actual:1,width:.9,height:1.2})){
    for(const [index,anchor] of anchors.entries()){
      const rule={...defaultPlacement,mode,anchor,dx:-9,dy:15,zoom:110}
      const {scale,dx,dy}=placement(source,square,rule)
      close(scale,ratio*1.1)
      const x=index%3/2,y=Math.floor(index/3)/2
      close(1200*x*scale+dx,1080*x-9)
      close(900*y*scale+dy,1080*y+15)
      const copy=reframe(source,{...square,base:rule})
      close(copy.layers[0].x,833*scale+dx)
      close(copy.layers[3].scale,scale)
      assert.equal(copy.layers[3].locked,true)
    }
  }
  assert.deepEqual(source,original)
  assert.deepEqual(reframe(source,{reframe:1,width:1200,height:900}),original)
})

test('independent group placements transform every sampled pose exactly once and preserve local animation',()=>{
  const original=structuredClone(animated)
  const copy=reframe(animated,plan)
  const normalized=settings(animated,plan)
  assert.deepEqual(reframe(animated,normalized),copy)
  assert.deepEqual(copy.layers.slice(0,2),original.layers.slice(0,2))
  assert.deepEqual(copy.layers.at(-1).mask,original.layers.at(-1).mask)
  assert.deepEqual(copy.layers.at(-1).tracks['mask:0'],original.layers.at(-1).tracks['mask:0'])
  assert.deepEqual(copy.layers.at(-1).pivot,original.layers.at(-1).pivot)
  assert.deepEqual(targets(animated).filter(l=>['pair','sun','orbit','mark'].includes(l.id)).map(l=>l.id),['pair'])
  const {scale,dx,dy}=placement(animated,normalized,normalized.overrides[0])
  for(const frame of [0,5,10,41,63,89,90,119,169,180]){
    const a=atFrame(animated,frame,sample),b=atFrame(copy,frame,sample)
    for(const i of [0,1]){
      close(b[i].world.x,a[i].world.x*scale+dx)
      close(b[i].world.y,a[i].world.y*scale+dy)
      close(b[i].world.scale,a[i].world.scale*scale)
      assert.equal(a[i].world.rotation,b[i].world.rotation)
    }
    close(b[2].scale,1280/900)
    assert.deepEqual(b.at(-1).mask,a.at(-1).mask)
  }
  assert.deepEqual(animated,original)
})

test('reframe preserves the original assets, transparency, hidden poses, locks and key timing',()=>{
  const doc=placeImage({...blank,transparent:true},swatch(255,0,0).toString('base64'))
  Object.assign(doc.layers[0],{hidden:true,locked:true,tracks:{y:[{frame:0,value:10},{frame:2,value:20}]}})
  const copy=reframe(doc,{reframe:1,width:128,height:192,base:{anchor:'bottom'}})
  assert.deepEqual(copy.assets,doc.assets)
  assert.ok(copy.transparent && copy.layers[0].hidden && copy.layers[0].locked)
  assert.deepEqual(copy.layers[0].tracks.y,[{frame:0,value:84},{frame:2,value:104}])
  assert.equal(copy.layers[0].scale,2)
  assert.deepEqual(targets(copy),[])
  assert.equal(doc.layers[0].tracks.y[0].value,10)
})

test('invalid plans fail before commit and earlier proposals are stale on a different canvas',async()=>{
  const before=structuredClone(animated)
  for(const bad of [null,[],{}, {...plan,version:1},{...plan,reframe:0},{...plan,width:4097},{...plan,height:1.5},
    {...plan,base:null},{...plan,base:{anchor:'auto'}},{...plan,base:{rotation:15}},{...plan,base:{mode:'stretch'}},
    {...plan,base:{zoom:0}},{...plan,base:{zoom:10000}},{...plan,base:{dx:Infinity}},{...plan,base:{dy:27000}},
    {...plan,overrides:4},...[[null],[{}],[{id:'mark'}],[{id:'orbit'}],[{id:'pair'},{id:'pair'}],
      [{id:'pair',text:'hello'}],[{id:'missing'}],[{id:'pair',zoom:'150'}]].map(overrides=>({...plan,overrides}))]){
    assert.throws(()=>reframe(animated,bad))
  }
  const {base}=await brief(animated,'core')
  const op={op:'set',id:'core',values:{fill:'#aabbcc'}}
  await assert.rejects(propose(reframe(animated,plan),{base,ops:[op]},'core'),/Stale/)
  await assert.rejects(propose(animated,{base,ops:[{op:'reframe',...plan}]},'core'))
  assert.deepEqual(animated,before)
})

test('CLI reframe handles negative offsets, stdin, plans and conflicting or malformed arguments',t=>{
  const cwd=temp(t)
  const run=(...args)=>spawnSync(process.execPath,[resolve('src/cli.js'),'reframe','-',...args],{
    cwd,encoding:'utf8',input:JSON.stringify(animated)})
  const result=run('720','1280','--mode','fill','--dx','-80','--dy=-0.25','--anchor','bottom','--zoom','105')
  assert.equal(result.status,0,result.stderr)
  assert.deepEqual(JSON.parse(result.stdout),reframe(animated,{...plan,overrides:[],base:{...plan.base,dy:-.25,anchor:'bottom',zoom:105}}))
  writeFileSync(resolve(cwd,'plan.json'),JSON.stringify(plan))
  assert.deepEqual(JSON.parse(run('--plan','plan.json').stdout),reframe(animated,plan))
  for(const args of [['--plan','-'],['--plan','plan.json','--dx','0'],['720'],['4.2','500'],['720','1280','--mode','bad'],
    ['720','1280','--zoom','50','--zoom','100'],['720','1280','--dx','NaN'],['720','1280','--hidden']]){
    const failed=run(...args)
    assert.equal(failed.status,1)
    assert.equal(failed.stdout,'')
  }
})

test('one reframe plan works on both localized landscapes and keeps their 96-frame loops seamless',async t=>{
  const cwd=temp(t)
  for(const script of ['afterglow','wayfinder','reframe']){
    const run=spawnSync(process.execPath,[resolve('samples/'+script+'.js')],{cwd})
    assert.equal(run.status,0,run.stderr.toString())
  }
  const read=file=>load(resolve(cwd,'build/'+file+'.json'))
  for(const shape of ['Story','Square','Wide']){
    const plan=read(shape+'.reframe')
    for(const [name,suffix] of [['Sunset-Ridge',''],['Cresta-del-Sol','-ES']]){
      const doc=validate(read(name+'.genesis'))
      const result=validate(read(shape+suffix+'.genesis'))
      assert.deepEqual(reframe(doc,plan),result)
      assert.equal(svg(result,0,sample),svg(result,96,sample))
      const title=l=>l.layers.find(v=>v.id==='location')
      assert.deepEqual(title(doc),title(result))
    }
  }
  const story=read('Story.genesis'),scope=['series','location','altitude']
  const reply=read('Story-FR.proposal')
  assert.deepEqual(read('Story.brief'),await brief(story,scope))
  assert.deepEqual(await propose(story,reply,scope),read('Story-FR.genesis'))
  await assert.rejects(propose(read('Square.genesis'),reply,scope),/Stale/)
})
