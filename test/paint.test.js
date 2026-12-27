import {test} from 'node:test'
import assert from 'node:assert/strict'
import {validate,edit,atFrame,brief,propose,keyedProperties} from '../src/document.js'
import {svg,inlineSvg} from '../src/render.js'
import {previewView} from '../src/sheet.js'
import {motion} from '../src/local.js'
import {blank} from './artwork.js'

const sample=motion()
const line=[-32,0,32,0],stops=[{at:0,color:'#ff0000'},{at:1,color:'#0000ff',opacity:.5}]
const fill={type:'linear',line,stops}
const stroke={type:'radial',line:[0,0,0,32],stops}
const layer={id:'light',type:'rect',width:64,height:64,x:32,y:32,fill,stroke,strokeWidth:2}
const doc=validate({...blank,layers:[layer]})
const set=values=>({op:'set',id:'light',values})
const key=(frame,value,property='fillLine')=>({op:'key',id:'light',property,frame,value})
const reverse=[32,0,-32,0]

test('gradient validation rejects malformed paint, markup and incompatible animation',()=>{
  const a=stops[0],b=stops[1]
  for(const patch of [
    {type:'pattern'},{type:'url(#mine)'},{href:'foreign'},{line:[1,2,3,4,5]},{line:[0,0,0,0]},
    {line:[0,0,0,16385]},{line:[0,0,0,Infinity]},{stops:[a]},{stops:[a,a]},{stops:[b,a]},
    {stops:[a,{...b,opacity:1.01}]},{stops:[a,{...b,at:1.01}]},{stops:[a,{...b,color:'" />'}]},
    {stops:[a,{...b,style:'fill:red'}]},{stops:Array.from({length:9},(_,i)=>({...a,at:i/8}))}
  ]){
    for(const field of ['fill','stroke']) assert.throws(()=>edit(doc,[set({[field]:{...fill,...patch}})]))
  }
  assert.throws(()=>edit(doc,[key(0,[1,2])]))
  assert.throws(()=>edit(doc,[key(0,line),set({fill:'#000000'})]))
  assert.throws(()=>edit(doc,[set({fill:'none'}),key(0,line)]))
  assert.throws(()=>validate({...doc,background:fill}))
})

test('gradient motion holds, interpolates four coordinates, survives retiming and handles a collapsed line',()=>{
  const keyed=edit(doc,[key(0,line),key(2,reverse),key(0,[1,2,3,4],'strokeLine'),key(2,[9,6,7,12],'strokeLine')])
  const [middle]=atFrame(keyed,1,sample)
  assert.ok(middle.fill.line.every(n=>Math.abs(n)<.001))
  assert.deepEqual(middle.stroke.line.map(Math.round),[5,4,5,8])
  assert.match(svg(keyed,1,sample),/fill="#0000ff" stroke="url\(#stroke-light\)" fill-opacity="0.5"/)
  assert.deepEqual(keyedProperties(keyed.layers[0],2),['fillLine','strokeLine'])
  const moved=edit(keyed,[{op:'retime',id:'light',from:2,to:1},{op:'unkey',id:'light',property:'strokeLine',frame:1}])
  assert.deepEqual(atFrame(moved,2,sample)[0].stroke.line,[1,2,3,4])
  assert.deepEqual(atFrame(moved,1,sample)[0].fill.line,reverse)
  assert.deepEqual(keyed.layers[0].fill.line,line)
})

test('gradient references resolve independently for simultaneous views and stable standalone exports',()=>{
  const view=inlineSvg(doc,0,sample)
  assert.match(view,/gradientUnits="userSpaceOnUse"/)
  for(const [,id] of view.matchAll(/url\(#([^)]+)\)/g)){
    assert.ok(view.includes('id="'+id+'"'))
    assert.ok(!inlineSvg(doc,0,sample).includes(id))
  }
  assert.match(svg(doc,0,sample),/linearGradient id="fill-light"/)
  assert.match(svg(doc,0,sample),/radialGradient id="stroke-light"/)
})

test('gradient palette edits merge colors only, and identical colors always produce identical swatches',async()=>{
  const scope={palette:['light']}
  const keyed=edit(doc,[key(0,line),key(2,reverse)])
  const {base,document}=await brief(keyed,scope)
  assert.deepEqual(document.layers,[{id:'light','fill:0':'#ff0000','fill:1':'#0000ff','stroke:0':'#ff0000','stroke:1':'#0000ff'}])
  const changed=edit(doc,[set({name:'private',x:4,fill:{...stroke,stops:[stops[0],{...stops[1],opacity:.2,at:.8}]}})])
  assert.deepEqual(previewView(changed,scope),previewView(keyed,scope))
  const apply=(...ops)=>propose(keyed,{base,ops},scope)
  const result=await apply(set({'fill:0':'#abcdef','fill:1':'#123456','stroke:0':'#808080'}))
  const expected=structuredClone(keyed)
  expected.layers[0].fill.stops[0].color='#abcdef'
  expected.layers[0].fill.stops[1].color='#123456'
  // The source fixture shares the same stop array for both paints.
  expected.layers[0].stroke={...stroke,stops:[{...stops[0],color:'#808080'},stops[1]]}
  assert.deepEqual(result,expected)
  for(const bad of [{fill:'#121212'},{stroke},{'fill:0':{at:.2}},{'stroke:1':'red'},{'fill:2':'#abcdef'},{'fill:01':'#abcdef'},{tracks:{}}]){
    await assert.rejects(apply(set(bad)))
  }
  await assert.rejects(apply(set({'fill:0':'#bbbbbb'}),set({'fill:1':'#cccccc'})))
  assert.equal(keyed.layers[0].fill.stops[0].color,'#ff0000')
})
