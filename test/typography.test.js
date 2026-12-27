import {test} from 'node:test'
import assert from 'node:assert/strict'
import {motion,load,raster} from '../src/local.js'
import {intervalMode,lineMode} from '../src/motion.js'
import {atFrame,validate,edit,brief,propose,entranceLength} from '../src/document.js'
import {svg} from '../src/render.js'
import {rangeGesture} from '../web/range.js'
import {blank} from './artwork.js'

const sample=motion()
const layer={id:'type',type:'text',text:'A\nB',x:64,y:30,size:22,fill:'#000000'}
const doc=validate({...blank,width:128,height:90,frames:96,layers:[layer]})
const set=values=>({op:'set',id:'type',values})
const update=values=>edit(doc,[set(values)])
test('Omega line progress has exact endpoints, mixed modes and high-byte timing',()=>{
  const requests=[],expected=[]
  for(const [first,row,stagger,duration] of [
    [0,0,0,1],[0,0,0,65535],[0,31,2000,3535],[500,1,257,500],[65530,2,2,1],[65534,31,65535,2]
  ]){
    const start=first+row*stagger
    for(const frame of new Set([0,65535,first,start,start+duration,...Array.from({length:81},(_,i)=>start+Math.round(duration*i/80))])){
      if(frame>65535) continue
      const t=Math.min(1,Math.max(0,(frame-start)/duration))
      requests.push([frame,first,row,lineMode,stagger,duration],[0,0,30,intervalMode,2,0],[300,0,300,0])
      expected.push(1-(1-t)**3,0,1)
    }
  }
  const result=sample(requests)
  for(const [i,x] of expected.entries()){
    if(x===1||x===0) assert.equal(result[i],x)
    else assert.ok(Math.abs(result[i]-x)<4/65535,JSON.stringify(requests[i]))
  }
})

test('line layout respects blank lines, XML escaping, explicit spacing and anchors in raster output',async()=>{
  const special=update({text:'<first> &\n\n  LAST',lineHeight:1.1,align:'right'})
  const drawing=svg(special,0,sample)
  assert.match(drawing,/&lt;first&gt; &amp;/)
  assert.match(drawing,/xml:space="preserve"[^>]*>  LAST/)
  assert.doesNotMatch(drawing,/<first>/)
  const lines=atFrame(special,0,sample)[0].lines
  assert.deepEqual(lines.map(l=>l.text),['<first> &','','  LAST'])
  assert.ok(Math.abs(lines[2].y-48.4)<1e-8)
  for(const align of ['left','center','right']){
    const d=update({align,text:'HH\nHH',lineHeight:2})
    const {pixels,width}=await raster(svg(d,0,sample))
    const ink=[]
    for(let i=0;i<pixels.length;i+=4) if(pixels[i]<100) ink.push([i/4%width,Math.floor(i/4/width)])
    const xs=ink.map(([x])=>x)
    const left=Math.min(...xs),right=Math.max(...xs)
    assert.ok(ink.some(([,y])=>y<30)&&ink.some(([,y])=>y>50))
    if(align==='left') assert.ok(left>=64)
    if(align==='center') assert.ok(Math.abs((left+right)/2-64)<3)
    if(align==='right') assert.ok(right<64)
  }
})

test('span-relative entrances follow moves, coexist with fades, and constrain trims',()=>{
  const timed=update({span:{first:8,last:56,fadeIn:4,fadeOut:3},entrance:{duration:8,stagger:6,rise:-40}})
  const l=timed.layers[0]
  assert.equal(entranceLength(l),14)
  assert.equal(rangeGesture(l,96,'last',56)(-80).frame,22)
  assert.equal(rangeGesture(l,96,'first',8)(80).frame,42)
  assert.doesNotMatch(svg(timed,8,sample),/data-layer="type"/)
  assert.doesNotMatch(svg(timed,14,sample),/>B</)
  assert.match(svg(timed,15,sample),/>B</)
  const mid=atFrame(timed,10,sample)[0]
  assert.ok(Math.abs(mid.effectiveOpacity-0.5)<0.001)
  assert.ok(Math.abs(mid.lines[0].opacity-0.578125)<0.001)
  assert.ok(Math.abs(mid.lines[0].y+16.875)<0.01)
  assert.equal(mid.lines[1].opacity,0)
  const end=atFrame(timed,22,sample)[0]
  assert.deepEqual(end.lines,[{text:'A',y:0,opacity:1},{text:'B',y:26.4,opacity:1}])
  const moved=edit(timed,[{op:'shift',id:'type',by:20}])
  for(let f=0;f<70;f++) assert.equal(svg(timed,f,sample),svg(moved,f+20,sample))
  assert.deepEqual(edit(timed,[set({entrance:{},span:{}})]),doc)
})

test('invalid type edits fail atomically, and multiline input stays confined to text',()=>{
  for(const values of [
    {text:'A\r\nB'},{text:'\ud800'},{text:'a\tb'},{text:'a'.repeat(513)},{text:'\n'.repeat(32)},
    {name:'a\nb'},{align:'middle'},{lineHeight:0},{lineHeight:5.1},{lineHeight:'2'},
    ...[null,[],{duration:0},{duration:1.5},{duration:2,stagger:94},{duration:1,stagger:-1},
      {duration:1,stagger:1.5},{duration:1,rise:4097},{duration:5,foo:0}].map(entrance=>({entrance}))
  ]) assert.throws(()=>edit(doc,[set({size:96}),set(values)]))
  assert.equal(doc.layers[0].size,22)
  assert.throws(()=>validate({...doc,title:'a\nb'}))
  assert.throws(()=>validate({...doc,layers:[{...layer,entrance:{}}]}))
  const layers=Array.from({length:65},(_,i)=>({...layer,id:'a'+i,text:'\n'.repeat(31)+'a'}))
  assert.throws(()=>validate({...doc,layers}),/drawing/)
  assert.equal(validate({...doc,layers:layers.slice(0,64)}).layers.length,64)
})

test('Night Shift is scoped to the Open Studios title and leaves surrounding artwork intact',async()=>{
  const original=validate(load('samples/open-studios.genesis.json'))
  const patch=load('samples/night-shift.proposal.json')
  const info=await brief(original,'title')
  assert.match(info.typography,/stagger/)
  assert.equal(info.document.layers.length,1)
  assert.equal(info.base,patch.base)
  const revised=await propose(original,patch,'title')
  assert.deepEqual(revised.layers.slice(0,-1),original.layers.slice(0,-1))
  assert.equal(revised.layers.at(-1).text,'NIGHT\nSHIFT')
  assert.equal(entranceLength(revised.layers.at(-1)),28)
  await assert.rejects(propose(original,patch,'hours'),/Stale/)
})
