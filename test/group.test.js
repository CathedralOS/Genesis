import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {createGroup,releaseMember,ungroup,edit,atFrame,brief,propose,validate} from '../src/document.js'
import {localDelta} from '../src/group.js'
import {svg} from '../src/render.js'
import {motion} from '../src/local.js'
import {previewView} from '../src/sheet.js'
import {blank} from './artwork.js'

const sample=motion()
const source=JSON.parse(readFileSync('samples/phase.genesis.json'))
const scope={group:'rotor'}
const doc=createGroup(source,'rotor',['core','sun'],{pivot:[833,438]})
const set=(id,values)=>({op:'set',id,values})
const posed=(doc,frame)=>atFrame(doc,frame,sample)
const frame=(doc,n=0)=>svg(doc,n,sample)

test('neutral groups preserve interleaved paint order and exact fractional poses across the loop',()=>{
  for(let n=0;n<source.frames;++n) assert.ok(frame(doc,n)===frame(source,n),'frame '+n)
  const jelly=JSON.parse(readFileSync('samples/pelagia.genesis.json'))
  const {ids,pivot}=JSON.parse(readFileSync('samples/drift.proposal.json')).ops[0]
  const held=createGroup(jelly,'body',ids,{pivot})
  for(let n=0;n<jelly.frames;++n) assert.ok(frame(held,n)===frame(jelly,n),'jelly '+n)
  assert.deepEqual(ungroup(held,'body'),jelly)
  assert.deepEqual(ungroup(doc,'rotor'),source)
})

test('pose composition follows Omega easing, fades and span, retaining local point keys',()=>{
  const line={id:'line',type:'path',x:15,y:12,rotation:10,scale:2,opacity:.8,
    points:[[0,0],[4,5]],fill:'#010203',tracks:{'point:0':[{frame:0,value:[0,0]},{frame:2,value:[4,8]}]}}
  const group=createGroup({...blank,layers:[line]},'rig',['line'],{pivot:[10,10],dx:10,dy:20,scale:.5})
  const movie=edit(group,[set('rig',{opacity:.5,span:{first:0,last:2,fadeIn:2},
    tracks:{rotation:[{frame:0,value:0},{frame:2,value:180}]}})])
  const [child,parent]=posed(movie,1)
  // Omega emits 16-bit interpolation fractions, so halfway is within one unit.
  const close=(v,target,span)=>assert.ok(Math.abs(v-target)<span/65535)
  close(child.world.x,19,10)
  close(child.world.y,32.5,10)
  close(child.world.rotation,100,180)
  assert.equal(child.world.scale,1)
  close(child.points[0][0],2,4)
  close(child.points[0][1],4,8)
  assert.equal(child.x,15)
  close(child.effectiveOpacity,.2,.4)
  const [dx,dy]=localDelta(-2,3,parent)
  close(dx,6,25)
  close(dy,4,25)
  assert.doesNotMatch(frame(movie),/data-layer/)
  assert.ok(frame(movie,1).includes('translate('+child.world.x+' '+child.world.y+') rotate('+child.world.rotation+') scale(1)'))
  assert.doesNotMatch(frame(edit(movie,[set('rig',{hidden:true})]),2),/data-layer/)
  assert.deepEqual(ungroup(movie,'rig').layers,[line])
})

test('membership is explicit, flat and exclusive, and release leaves other members alone',()=>{
  for(const ids of [[],['core'],['missing'],['orbit','orbit'],['rotor'],['mark']]){
    assert.throws(()=>createGroup(doc,'other',ids))
  }
  for(const pivot of [[1],[0,0,0],[0,Infinity]]){
    assert.throws(()=>createGroup(doc,'other',['orbit'],{pivot}))
  }
  for(const values of [{members:['orbit']},{pivot:[0,0]},{fill:'#123456'}]){
    assert.throws(()=>edit(doc,[set('rotor',values)]))
  }
  assert.throws(()=>edit(doc,[{op:'remove',id:'sun'}]),/Release/)
  assert.throws(()=>edit(doc,[{op:'layout',ids:['sun'],dx:1}]),/group/)
  const released=releaseMember(doc,'sun')
  assert.deepEqual(released.layers.at(-1).members,['core'])
  assert.deepEqual(releaseMember(released,'core'),source)
  assert.throws(()=>validate({...doc,layers:doc.layers.slice(1)}),/existing/)
})

test('motion-only handoff binds the revision, omits member data, and checks every operation',async()=>{
  const info=await brief(doc,scope)
  const {base}=info
  assert.equal(info.document.layers.length,1)
  assert.doesNotMatch(JSON.stringify(info),/sun|core|orbit|Aperture|Phase Shift|ff541d/)
  const view=previewView(doc,scope)
  assert.deepEqual(view.layers.map(l=>l.id),['sun','core','rotor'])
  assert.equal(view.background,'#888888')
  const good=set('rotor',{scale:1.25})
  const next=await propose(doc,{base,ops:[good,{op:'key',id:'rotor',property:'x',frame:0,value:455}]},scope)
  assert.deepEqual(ungroup(next,'rotor'),source)
  assert.equal(posed(next,0)[0].world.x,455)
  for(const bad of [null,set('sun',{x:0}),set('rotor',{name:'New'}),set('rotor',{hidden:false}),
    set('rotor',{members:['orbit']}),{op:'remove',id:'rotor'},{op:'layout',ids:['rotor'],dx:2}]){
    await assert.rejects(propose(doc,{base,ops:[good,bad]},scope),/Only motion/)
  }
  await assert.rejects(propose(next,info.exampleReply,scope),/Stale/)
  await assert.rejects(propose(doc,info.exampleReply),/Stale/)
  await assert.rejects(brief(doc,'rotor'),/Group motion/)
  await assert.rejects(brief(doc,{layers:['rotor']}),/visible/)
  await assert.rejects(brief(doc,{layout:['sun']}),/group/)
  for(const id of ['rotor','sun']) for(const flag of ['locked','hidden']){
    const blocked={...doc,layers:doc.layers.map(l=>l.id===id?{...l,[flag]:true}:l)}
    await assert.rejects(brief(blocked,scope),/unlocked/)
    assert.throws(()=>previewView(blocked,scope),/unlocked/)
  }
})

test('single member and wording previews inherit movement without including siblings',async()=>{
  const d=createGroup(source,'pair',['series','core'],{dx:85})
  for(const only of ['series',['series'],{layers:['series']}]){
    const view=previewView(d,only)
    assert.deepEqual(view.layers.map(l=>l.id),['series','pair'])
    assert.deepEqual(view.layers.at(-1).members,['series'])
    assert.match(frame(view),/translate\(183 76\)/)
    assert.doesNotMatch(JSON.stringify(await brief(d,only)),/"pair"|"core"/)
  }
  assert.doesNotMatch(JSON.stringify(previewView(d,{palette:['series']})),/FORM STUDIES|pair|core/)
  const hidden=edit(d,[set('pair',{hidden:true})])
  for(const only of [['series'],{palette:['series']},{layers:['series']}]){
    await assert.rejects(brief(hidden,only),/visible/)
  }
})

test('CLI creates, scopes and dissolves a controller without losing local animation',()=>{
  function cli(input,cmd,...args){
    const result=spawnSync(process.execPath,['src/cli.js',cmd,'-',...args],{input:JSON.stringify(input)})
    assert.equal(result.status,0,result.stderr.toString())
    return JSON.parse(result.stdout)
  }
  const grouped=cli(source,'group','rotor','core,sun','833','438')
  assert.deepEqual(grouped,doc)
  const info=cli(grouped,'brief','--group','rotor')
  assert.equal(info.document.layers[0].id,'rotor')
  assert.deepEqual(cli(grouped,'ungroup','rotor'),source)
})
