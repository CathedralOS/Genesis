import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {validate,brief,placeImage,createGroup,edit} from '../src/document.js'
import {blank,swatch} from './artwork.js'
import {overlayChoices,outputView} from '../src/output.js'
import {previewView,sheetMarkup,layout} from '../src/sheet.js'
import {extract,insert} from '../src/transfer.js'
import {svg} from '../src/render.js'
import {motion} from '../src/local.js'

const sample=motion()
const rect={type:'rect',width:12,height:10,x:10,y:21,id:'frame',fill:'#bb5500'}
const clip=validate({...blank,layers:[rect,{...rect,id:'other',x:60}]})
const linked=createGroup(clip,'pair',['frame','other'],{dx:12,dy:6})
const doc=edit(linked,[{op:'set',id:'pair',values:{opacity:.5,span:{first:1}}}])

test('transparent projects keep their saved matte and respect model preview scope',async()=>{
  for(const transparent of [null,1,'true',[],{}]) assert.throws(()=>validate({...clip,transparent}))
  const clear=validate({...clip,transparent:true})
  assert.doesNotMatch(svg(clear,1,sample),/#ffffff/)
  assert.match(svg(clip,1,sample),/#ffffff/)
  assert.equal((await brief(clear)).document.transparent,true)
  assert.ok(!('transparent' in (await brief(clear,'frame')).document))
  assert.notEqual((await brief(clear,'frame')).base,(await brief(clip,'frame')).base)
  const view=previewView(clear,'frame')
  assert.match(svg(view,0,sample),/#888888/)
  assert.doesNotMatch(svg(view,0,sample),/other/)
  assert.match(sheetMarkup(clear,layout(clear)),/url\(#checks\)/)
  assert.doesNotMatch(sheetMarkup(view,layout(view)),/url\(#checks\)/)
  assert.equal(extract(clear,'frame').transparent,true)
  assert.equal(insert(blank,clear,'frame',sample).doc.transparent,undefined)
  assert.equal(insert({...blank,transparent:true},clip,'frame',sample).doc.transparent,true)
})

test('isolated overlay keeps parent timing, transforms and opacity without rendering siblings',()=>{
  const child=outputView(doc,{isolate:'frame'})
  assert.deepEqual(child.layers.map(l=>l.id),['frame','pair'])
  assert.deepEqual(child.layers[1].members,['frame'])
  assert.deepEqual(doc.layers[2].members,['frame','other'])
  assert.doesNotMatch(svg(child,0,sample),/data-layer/)
  const pose=svg(child,1,sample)
  assert.match(pose,/translate\(22 27\)/)
  assert.match(pose,/opacity="0.5"/)
  assert.doesNotMatch(pose,/other|#ffffff/)
  const group=outputView(doc,{isolate:'pair'})
  assert.deepEqual(group.layers.map(l=>l.id),['frame','other','pair'])
  assert.match(svg(group,1,sample),/data-layer="other"/)
  assert.ok(!doc.transparent)
  const hidden=edit(doc,[{op:'set',id:'other',values:{hidden:true}}])
  assert.deepEqual(overlayChoices(hidden).map(l=>l.id),['frame','pair'])
  assert.deepEqual(outputView(hidden,{isolate:'pair'}).layers[1].members,['frame'])
  const muted=edit(doc,[{op:'set',id:'pair',values:{hidden:true}}])
  assert.deepEqual(overlayChoices(muted),[])
  for(const id of ['frame','pair','missing']) assert.throws(()=>outputView(muted,{isolate:id}))
})

test('isolated image exports contain only the requested bytes including for locked visible layers',()=>{
  const first=swatch(10,20,30,70).toString('base64')
  const second=swatch(90,80,70).toString('base64')
  const both=placeImage(placeImage(blank,first),second)
  both.layers[0].locked=true
  const view=outputView(validate(both),{isolate:'image1'})
  assert.deepEqual(Object.values(view.assets),[first])
  assert.ok(svg(view,1,sample).includes(first))
  assert.ok(!svg(view,1,sample).includes(second))
})

test('transparent CLI exports support frame and target selection and reject ambiguous options',()=>{
  const run=(...args)=>spawnSync(process.execPath,['src/cli.js','svg','-',...args],{input:JSON.stringify(doc),encoding:'utf8'})
  assert.equal(run('--isolate','frame','1').stdout.trim(),svg(outputView(doc,{isolate:'frame'}),1,sample))
  assert.equal(run('1','--transparent').stdout.trim(),svg({...doc,transparent:true},1,sample))
  for(const args of [['1','2'],['--isolate','absent'],['--transparent','--isolate','frame'],['--isolate','pair','--isolate','other'],['--unknown']]){
    const result=run(...args)
    assert.equal(result.status,1)
    assert.equal(result.stdout,'')
  }
})

test('Wayfinder translates in text scope and exports the identical transparent group from either landscape',async t=>{
  const {mkdtempSync,readFileSync,rmSync}=await import('node:fs')
  const {resolve}=await import('node:path')
  const {propose}=await import('../src/document.js')
  const cwd=mkdtempSync(resolve('build/wayfinder-'))
  t.after(()=>rmSync(cwd,{force:true,recursive:true}))
  for(const script of ['afterglow','wayfinder']){
    const run=spawnSync(process.execPath,[resolve('samples/'+script+'.js')],{cwd})
    assert.equal(run.status,0,run.stderr.toString())
  }
  const read=name=>JSON.parse(readFileSync(resolve(cwd,'build',name+'.json')))
  const english=validate(read('Wayfinder.genesis')),spanish=validate(read('Wayfinder-ES.genesis'))
  const scope=['series','location','altitude']
  const info=await brief(english,scope)
  assert.doesNotMatch(JSON.stringify(info.document),/transparent|background|tracks|badge|points/)
  const result=await propose(english,read('Wayfinder-ES.proposal'),scope)
  assert.deepEqual({...result,title:spanish.title},spanish)
  for(const [name,overlay] of [['Sunset-Ridge',english],['Cresta-del-Sol',spanish]]){
    const scene=validate(read(name+'.genesis'))
    assert.ok(!scene.transparent && overlay.transparent)
    const view=outputView(scene,{isolate:'wayfinder'})
    for(const frame of [0,9,30,45,87,96]) assert.equal(svg(view,frame,sample),svg(overlay,frame,sample))
  }
})
