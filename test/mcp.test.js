import { test } from 'node:test'
import assert from 'node:assert/strict'
import { copyFileSync, writeFileSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { PNG } from 'pngjs'
import { createGroup, placeImage, propose } from '../src/document.js'

const sample=resolve('samples/phase.genesis.json')
const doc=JSON.parse(readFileSync(sample))
const script=resolve('src/mcp.js')
const body=result=>JSON.parse(result.content[0].text)
const picture=result=>PNG.sync.read(Buffer.from(result.content[1].data,'base64'))
const op={op:'set', id:'sun',values:{fill:'#012345'}}
async function connect(t,file,args) {
  const client=new Client({name:'genesis-integration-test',version:'1.0.0'})
  const transport=new StdioClientTransport({command:process.execPath,args:[script,file,...args]})
  await client.connect(transport)
  t.after(()=>client.close())
  const names=(await client.listTools()).tools.map(t=>t.name)
  const invoke=(name,args={})=>client.callTool({name:'genesis_'+name,arguments:args})
  return {names,invoke}
}

test('MCP requires explicit scope and refuses locked individual layers',()=>{
  for (const args of [[],['--all','--layer','sun'],['--layer','mark']]) {
    const result=spawnSync(process.execPath,[script,sample,...args],{timeout:5000})
    assert.equal(result.status,1)
    assert.equal(result.stdout.length,0)
  }
})

test('MCP layer preview is isolated and leaves the original unchanged',async t=>{
  const {names,invoke}=await connect(t,sample,['--layer','sun'])
  assert.deepEqual(names,['genesis_brief','genesis_preview','genesis_sheet'])
  const reply=await invoke('brief')
  const {base,document}=body(reply)
  assert.deepEqual(document.layers.map(l=>l.id),['sun'])
  assert.ok(!JSON.stringify(reply).includes(doc.title))
  const frame=45
  const original=await invoke('preview',{frame})
  const preview=await invoke('preview',{frame,proposal:{base,ops:[op]}})
  assert.equal(preview.isError,undefined)
  assert.equal(body(preview).ticket,undefined)
  const {width,height,data}=picture(preview)
  assert.deepEqual([width,height],[512,384])
  const pixel=(x,y)=>Array.from(data.subarray(4*(y*width+x),4*(y*width+x+1)))
  assert.deepEqual(pixel(0,0),[136,136,136,255])
  // The opaque black aperture would cover the center if the full document leaked.
  assert.deepEqual(pixel(355,187),[1,35,69,255])
  assert.notDeepEqual(original,preview)
  assert.deepEqual(original,await invoke('preview',{frame}))
  for(const args of [
    {frame,file:'another-document.json'}, {frame:181},
    {frame,proposal:{base,ops:[{...op,id:'orbit'}]}},
    {frame,proposal:{base,ops:[{op:'remove',id:'sun'}]}},
    {frame,proposal:{base:'stale',ops:[op]}}
  ]) assert.equal((await invoke('preview',args)).isError,true)
})

test('an explicit outbox accepts only a reviewed payload once, preserving its source',async t=>{
  const dir=mkdtempSync(resolve('build/mcp-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const file=join(dir,'source.json')
  copyFileSync(sample,file)
  const {names,invoke}=await connect(t,file,['--all','--outbox',dir])
  assert.ok(names.includes('genesis_submit'))
  const {base,document}=body(await invoke('brief'))
  assert.deepEqual(document,doc)
  const proposal={base,ops:[op]}
  const {ticket}=body(await invoke('preview',{frame:0,proposal}))
  assert.ok(ticket)
  assert.deepEqual(readdirSync(dir),['source.json'])
  assert.equal((await invoke('submit',{ticket,name:'source.json'})).isError,true)
  const {name}=body(await invoke('submit',{ticket}))
  assert.match(name,/^genesis-.+\.proposal\.json$/)
  const submitted=JSON.parse(readFileSync(join(dir,name)))
  assert.deepEqual(submitted,proposal)
  assert.equal((await propose(doc,submitted)).layers[0].fill,'#012345')
  await assert.rejects(propose({...doc,title:'Other revision'},submitted),/Stale/)
  assert.deepEqual(readFileSync(file),readFileSync(sample))
  assert.equal((await invoke('submit',{ticket})).isError,true)
  assert.equal(readdirSync(dir).length,2)
})

test('MCP image previews include only authorized pixels, with no original file in the brief',async t=>{
  const {blank,swatch,pixel}=await import('./artwork.js')
  const dir=mkdtempSync(resolve('build/mcp-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const file=join(dir,'art.json')
  const mixed=placeImage(placeImage(blank,swatch(255,0,0).toString('base64')),swatch(0,0,255).toString('base64'))
  writeFileSync(file,JSON.stringify(mixed))
  const {invoke}=await connect(t,file,['--layer','image1'])
  const {document,base}=body(await invoke('brief'))
  assert.deepEqual(document.imageDimensions,{img1:{width:32,height:16}})
  assert.equal(document.assets,undefined)
  const rendered=picture(await invoke('preview',{frame:0}))
  assert.deepEqual(pixel(rendered,rendered.width/2,rendered.height/2),[255,0,0,255])
  const ops=[{op:'set',id:'image1',values:{asset:'img2'}}]
  assert.equal((await invoke('preview',{frame:0,proposal:{base,ops}})).isError,true)
})

test('scoped MCP previews key operations and rejects collisions and wider edits',async t=>{
  const {invoke}=await connect(t,sample,['--layer','sun'])
  const {base,operations}=body(await invoke('brief'))
  assert.match(operations.join(' '),/retime/)
  const ops=[
    {op:'key',id:'sun',frame:45,value:0.3,property:'scale',ease:'ease-in'},
    {op:'retime',id:'sun',from:45,to:60,copy:true},
    {op:'unkey',id:'sun',frame:45}
  ]
  const frame=60
  const original=picture(await invoke('preview',{frame}))
  const result=await invoke('preview',{frame,proposal:{base,ops}})
  assert.equal(result.isError,undefined)
  assert.ok(!picture(result).data.equals(original.data))
  for(const op of [{...ops[1],from:0,to:90},{...ops[0],id:'orbit'},{...ops[0],property:'size'}]){
    assert.equal((await invoke('preview',{frame,proposal:{base,ops:[op]}})).isError,true)
  }
})

test('MCP sheets match authorized proposal frames and issue a single-use review ticket',async t=>{
  const {layout}=await import('../src/sheet.js')
  const {pixel}=await import('./artwork.js')
  const dir=mkdtempSync(resolve('build/sheet-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const {invoke}=await connect(t,sample,['--layer','sun','--outbox',dir])
  const proposal=JSON.parse(readFileSync('samples/pulse.proposal.json'))
  const frames=[0,45,90,135,180]
  for(const args of [
    {frames:[]},{frames:[180,0]},{frames:[181]},{frames:[0,0]},{frames,only:'orbit'},
    {frames,proposal:{...proposal,base:'stale'}},{frames,proposal:{...proposal,ops:[{...op,id:'orbit'}]}}
  ]) assert.equal((await invoke('sheet',args)).isError,true)
  const original=await invoke('sheet')
  assert.equal(body(original).frames.length,9)
  assert.equal(body(original).ticket,undefined)
  const result=await invoke('sheet',{frames,proposal})
  assert.equal(result.isError,undefined)
  const meta=body(result)
  const grid=layout(doc,frames,true)
  assert.deepEqual(meta.frames,frames)
  assert.deepEqual([meta.columns,meta.rows,meta.fps],[grid.cols,grid.rows,30])
  assert.ok(!result.content[0].text.includes(doc.title))
  const img=picture(result)
  const gray=[136,136,136,255],blue=[67,75,234,255]
  for(const {x,y,width:w,height:h,frame} of grid.tiles){
    const at=(u,v)=>pixel(img,x+Math.round(u*w/1200),y+Math.round(v*h/900))
    assert.deepEqual(at(100,100),gray)
    assert.deepEqual(at(833,438),blue)
    assert.deepEqual(at(620,438),[45,135].includes(frame)?gray:blue)
  }
  assert.deepEqual(readdirSync(dir),[])
  const {name}=body(await invoke('submit',{ticket:meta.ticket}))
  assert.deepEqual(JSON.parse(readFileSync(join(dir,name))),proposal)
  assert.equal((await invoke('submit',{ticket:meta.ticket})).isError,true)
})

test('layer proposals can time visibility and move a clip without crossing the scope boundary',async t=>{
  const {invoke}=await connect(t,sample,['--layer','sun'])
  const {base}=body(await invoke('brief'))
  const set={op:'set',id:'sun',values:{tracks:{},span:{first:10,last:25,fadeIn:4}}}
  const shift={op:'shift',id:'sun',by:10}
  const proposal={base,ops:[set,shift]}
  const cuts=await invoke('sheet',{cuts:true,proposal})
  assert.deepEqual(body(cuts).frames,[19,20,35,36])
  assert.equal((await invoke('sheet',{cuts:true})).isError,true)
  assert.equal((await invoke('sheet',{cuts:true,frames:[2],proposal})).isError,true)
  const {pixel}=await import('./artwork.js')
  for(const [frame,expected] of [[19,[136,136,136,255]],[24,[255,84,29,255]],[35,[255,84,29,255]],[36,[136,136,136,255]]]){
    const result=await invoke('preview',{frame,proposal})
    assert.equal(result.isError,undefined)
    assert.deepEqual(pixel(picture(result),355,187),expected)
  }
  for(const op of [{...shift,id:'core'},{...shift,by:200},{...shift,by:0}]){
    const next={base,ops:[set,op]}
    assert.equal((await invoke('preview',{frame:15,proposal:next})).isError,true)
  }
})

test('scoped MCP previews animate only the requested title and reject an impossible line entrance',async t=>{
  const {invoke}=await connect(t,resolve('samples/open-studios.genesis.json'),['--layer','title'])
  const patch=JSON.parse(readFileSync('samples/night-shift.proposal.json'))
  const info=body(await invoke('brief'))
  assert.equal(info.base,patch.base)
  assert.match(info.typography,/lineHeight/)
  assert.ok(!JSON.stringify(info).includes('Warehouse'))
  const render=async frame=>picture(await invoke('preview',{frame,proposal:patch})).data
  const still=await render(0)
  assert.ok(still.every((byte,i)=>byte===(i%4===3?255:136)))
  const first=await render(10),last=await render(28)
  assert.ok(!first.equals(still)&&!last.equals(first))
  assert.ok((await render(60)).equals(last))
  const sheet=await invoke('sheet',{frames:[0,10,28],proposal:patch})
  assert.equal(sheet.isError,undefined)
  patch.ops[0].values.entrance.duration=96
  assert.equal((await invoke('preview',{frame:0,proposal:patch})).isError,true)
})

test('text-only MCP previews and submits a translation without exposing the other poster layers',async t=>{
  const dir=mkdtempSync(resolve('build/text-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const file=resolve('samples/open-studios.genesis.json')
  const proposal=JSON.parse(readFileSync('samples/taller-abierto.proposal.json'))
  const {invoke}=await connect(t,file,['--text','date,venue,hours,title,series','--outbox',dir])
  const info=body(await invoke('brief'))
  assert.equal(info.base,proposal.base)
  assert.doesNotMatch(JSON.stringify(info),/Event title|Open Studios|VOL\. 04|fill|#21122f/)
  const still=await invoke('preview',{frame:45,proposal})
  const image=picture(still)
  const center=4*(Math.round(283*image.height/600)*image.width+Math.round(729*image.width/960))
  assert.deepEqual([...image.data.subarray(center,center+4)],[136,136,136,255])
  assert.ok(!image.data.equals(picture(await invoke('preview',{frame:45})).data))
  for(const op of [
    {op:'set',id:'number',values:{text:'OK'}},
    {op:'set',id:'title',values:{text:'One line'}},
    {op:'set',id:'title',values:{text:'A\nB',size:2}},
    {op:'remove',id:'title'}
  ]){
    const reply=await invoke('sheet',{frames:[10,28],proposal:{base:info.base,ops:[op]}})
    assert.equal(reply.isError,true)
    assert.equal(reply.content.length,1)
  }
  const review=await invoke('sheet',{frames:[10,28],proposal})
  const {ticket}=body(review)
  const {name}=body(await invoke('submit',{ticket}))
  assert.deepEqual(JSON.parse(readFileSync(join(dir,name))),proposal)
  assert.equal((await invoke('submit',{ticket})).isError,true)
})

test('MCP proposes individual Bézier anchors and isolates the animated stroke',async t=>{
  const file=resolve('samples/high-pass.genesis.json')
  const {invoke}=await connect(t,file,['--layer','route'])
  const proposal=JSON.parse(readFileSync('samples/detour.proposal.json'))
  const info=body(await invoke('brief'))
  assert.equal(info.base,proposal.base)
  assert.equal(info.document.layers.length,1)
  assert.match(info.operations.join(' '),/point/)
  const before=picture(await invoke('preview',{frame:0}))
  assert.ok(before.data.every((n,i)=>n===(i%4===3?255:136)))
  const frames=[0,40,80]
  const original=picture(await invoke('sheet',{frames}))
  const detour=picture(await invoke('sheet',{frames,proposal}))
  assert.ok(!original.data.equals(detour.data))
  for(const op of [{id:'snow'},{index:51},{value:[1,2,3]},{value:[1,2,3,4,'5',6]}]){
    const patch={base:info.base,ops:[{...proposal.ops[0],...op}]}
    assert.equal((await invoke('preview',{frame:80,proposal:patch})).isError,true)
  }
})

test('MCP accepts point animation under the selected path and isolates the result',async t=>{
  const {invoke}=await connect(t,resolve('samples/pelagia.genesis.json'),['--layer','strand11'])
  const proposal=JSON.parse(readFileSync('samples/current.proposal.json'))
  const info=body(await invoke('brief'))
  assert.deepEqual(info.document.layers.map(l=>l.id),['strand11'])
  assert.equal(info.base,proposal.base)
  const frame=23
  const before=picture(await invoke('preview',{frame}))
  const edited=await invoke('preview',{frame,proposal})
  assert.equal(edited.isError,undefined)
  assert.ok(!picture(edited).data.equals(before.data))
  for(const invalid of [{id:'strand10'},{property:'point:6'},{value:[1,2,3]},{value:10}]){
    const ops=[{...proposal.ops[0],...invalid}]
    assert.equal((await invoke('preview',{frame,proposal:{base:info.base,ops}})).isError,true)
  }
  assert.ok(picture(await invoke('preview',{frame})).data.equals(before.data))
})

test('chosen layer MCP previews exclude the aperture and refuse edits to it',async t=>{
  const {invoke}=await connect(t,sample,['--layers','orbit,sun'])
  const proposal=JSON.parse(readFileSync('samples/eclipse.proposal.json'))
  const info=body(await invoke('brief'))
  assert.equal(info.base,proposal.base)
  assert.deepEqual(info.document.layers.map(l=>l.id),['sun','orbit'])
  const result=await invoke('preview',{frame:90,proposal})
  assert.equal(result.isError,undefined)
  const png=picture(result)
  const offset=4*(187*png.width+355)
  assert.deepEqual([...png.data.subarray(offset,offset+4)],[51,82,237,255])
  const invalid={...proposal,ops:[{...op,id:'core'}]}
  assert.equal((await invoke('sheet',{proposal:invalid})).isError,true)
  assert.equal((await invoke('sheet',{proposal,frames:[0,90]})).isError,undefined)
})

test('palette MCP previews only swatches and submits a scoped recolor for review',async t=>{
  const dir=mkdtempSync(resolve('build/palette-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const {invoke}=await connect(t,resolve('samples/pelagia.genesis.json'),['--palette','rim,bell,mantle','--outbox',dir])
  const proposal=JSON.parse(readFileSync('samples/lagoon.proposal.json'))
  const info=body(await invoke('brief'))
  assert.equal(info.base,proposal.base)
  assert.doesNotMatch(JSON.stringify(info),/Pelagia|points|tracks|Filament|Scalloped/)
  const original=picture(await invoke('preview',{frame:0}))
  const result=await invoke('preview',{frame:0,proposal})
  assert.equal(result.isError,undefined)
  assert.deepEqual([original.width,original.height],[320,240])
  const png=picture(result)
  assert.ok(!png.data.equals(original.data))
  const offset=4*(54*320+31)
  assert.deepEqual([...png.data.subarray(offset,offset+4)],[39,196,203,255])
  assert.deepEqual(body(await invoke('sheet')).frames,[0])
  assert.equal((await invoke('preview',{frame:1})).isError,true)
  for(const values of [{strokeWidth:12},{fill:'none'},{fill:'#000000',x:12}]){
    const ops=[{op:'set',id:'bell',values}]
    assert.equal((await invoke('preview',{frame:0,proposal:{base:info.base,ops}})).isError,true)
  }
  const {ticket}=body(result)
  const saved=body(await invoke('submit',{ticket}))
  assert.deepEqual(JSON.parse(readFileSync(join(dir,saved.name))),proposal)
})

test('MCP layout moves a group as one, retains isolated previews and submits only the reviewed payload',async t=>{
  const dir=mkdtempSync(resolve('build/layout-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const {invoke}=await connect(t,sample,['--layout','orbit,sun','--outbox',dir])
  const info=body(await invoke('brief'))
  assert.deepEqual(info.document.layers.map(l=>l.id),['sun','orbit'])
  assert.doesNotMatch(JSON.stringify(info.document),/tracks|Solar disc|core|#ff541d/)
  const {base}=info
  const move={op:'layout',ids:['sun','orbit'],dx:-600,dy:0,scale:0.5,pivot:[833,438]}
  const proposal={base,ops:[move]}
  const edited=await invoke('preview',{frame:45,proposal})
  assert.equal(edited.isError,undefined)
  const png=picture(edited)
  const pixel=x=>[...png.data.subarray(4*(187*png.width+x),4*(187*png.width+x+1))]
  assert.deepEqual(pixel(99),[255,84,29,255])
  assert.deepEqual(pixel(355),[136,136,136,255])
  for(const ops of [[move,move],[op],[{...move,ids:['sun']}],[{...move,ids:['orbit','caption']}],[{...move,scale:20}]]){
    assert.equal((await invoke('preview',{frame:45,proposal:{base,ops}})).isError,true)
  }
  const sheet=await invoke('sheet',{frames:[0,45,90],proposal})
  assert.equal(sheet.isError,undefined)
  const {name}=body(await invoke('submit',{ticket:body(sheet).ticket}))
  assert.deepEqual(JSON.parse(readFileSync(join(dir,name))),proposal)
})

test('MCP group shows isolated artwork and restricts edits to controller motion',async t=>{
  const dir=mkdtempSync(resolve('build/group-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const file=join(dir,'group.json')
  const grouped=createGroup(doc,'rotor',['sun','core'],{pivot:[833,438]})
  writeFileSync(file,JSON.stringify(grouped))
  const {invoke}=await connect(t,file,['--group','rotor'])
  const reply=await invoke('brief')
  const {base,document}=body(reply)
  assert.deepEqual(document.layers.map(l=>l.id),['rotor'])
  assert.doesNotMatch(JSON.stringify(reply),/sun|core|orbit|Phase Shift|Aperture/)
  const before=picture(await invoke('preview',{frame:0}))
  const pixel=(p,x,y)=>Array.from(p.data.subarray(4*(p.width*y+x),4*(p.width*y+x+1)))
  assert.deepEqual(pixel(before,355,187),[28,28,26,255])
  assert.deepEqual(pixel(before,29,29),[136,136,136,255])
  const proposal={base,ops:[{op:'key',id:'rotor',property:'x',frame:0,value:300}]}
  const after=picture(await invoke('preview',{frame:0,proposal}))
  assert.deepEqual(pixel(after,355,187),[136,136,136,255])
  assert.deepEqual(pixel(after,128,187),[28,28,26,255])
  assert.equal((await invoke('sheet',{frames:[0,90],proposal})).isError,undefined)
  for(const bad of [op,{op:'set',id:'rotor',values:{hidden:true}},{op:'remove',id:'rotor'}]){
    assert.equal((await invoke('preview',{frame:0,proposal:{base,ops:[bad]}})).isError,true)
  }
  assert.deepEqual(JSON.parse(readFileSync(file)),grouped)
})

test('MCP timing-only scope authorizes event changes without sharing artwork in the brief',async t=>{
  const outbox=mkdtempSync(resolve('build/timing-'))
  t.after(()=>rmSync(outbox,{recursive:true,force:true}))
  const {invoke}=await connect(t,sample,['--timing','sun','--outbox',outbox])
  const info=body(await invoke('brief'))
  assert.deepEqual(info.document.ids,['sun'])
  assert.deepEqual(info.document.keys,[0,90,180])
  assert.doesNotMatch(JSON.stringify(info),/orbit|Solar disc|ff541d|Phase Shift|ellipse/)
  const proposal={base:info.base,ops:[{op:'pace',markers:[[90,45]]}]}
  const before=await invoke('preview',{frame:45})
  const after=await invoke('preview',{frame:45,proposal})
  assert.equal(after.isError,undefined)
  assert.ok(!picture(before).data.equals(picture(after).data))
  assert.deepEqual([...picture(after).data.subarray(0,4)],[136,136,136,255])
  const sheet=await invoke('sheet',{frames:[0,45,90],proposal})
  assert.deepEqual(body(sheet).frames,[0,45,90])
  for(const ops of [[op],[{op:'pace',markers:[[0,3]]}],[{op:'pace',markers:[[90,45]],ids:['orbit']}],proposal.ops.concat(proposal.ops)]){
    const rejected=await invoke('preview',{frame:45,proposal:{base:info.base,ops}})
    assert.ok(rejected.isError)
  }
  const {name}=body(await invoke('submit',{ticket:body(sheet).ticket}))
  assert.deepEqual(JSON.parse(readFileSync(join(outbox,name))),proposal)
})

test('gradient MCP shares indexed swatches in palette mode and supports moving light in layer mode',async t=>{
  const dir=mkdtempSync(resolve('build/gradient-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const file=join(dir,'poster.json')
  const poster=structuredClone(doc)
  const line=[-250,0,250,0]
  poster.layers[0].fill={type:'linear',line,stops:[{at:0,color:'#ff0000'},{at:.89,color:'#00ff00',opacity:.25}]}
  writeFileSync(file,JSON.stringify(poster))
  const {invoke}=await connect(t,file,['--palette','sun'])
  const {base,document}=body(await invoke('brief'))
  assert.deepEqual(document.layers,[{id:'sun','fill:0':'#ff0000','fill:1':'#00ff00'}])
  const repaint=values=>invoke('preview',{frame:0,proposal:{base,ops:[{op:'set',id:'sun',values}]}})
  const swatches=picture(await repaint({'fill:1':'#abcdef'}))
  const offset=4*(63*swatches.width+125)
  assert.deepEqual([...swatches.data.subarray(offset,offset+4)],[171,205,239,255])
  assert.ok((await repaint({'fill:2':'#000000'})).isError)
  assert.ok((await repaint({fill:poster.layers[0].fill})).isError)
  const layer=await connect(t,file,['--layer','sun'])
  const info=body(await layer.invoke('brief'))
  const ops=[{op:'key',id:'sun',property:'fillLine',frame:0,value:line},
    {op:'key',id:'sun',property:'fillLine',frame:60,value:[0,-250,0,250]}]
  const preview=await layer.invoke('preview',{frame:30,proposal:{base:info.base,ops}})
  assert.ok(!preview.isError)
  assert.ok(!picture(preview).data.equals(picture(await layer.invoke('preview',{frame:30})).data))
})

test('MCP mask preview, sheets and reviewed tickets expose and edit only a local silhouette',async t=>{
  const dir=mkdtempSync(resolve('build/mask-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const file=join(dir,'poster.json')
  const poster=structuredClone(doc)
  poster.layers[0].mask={points:[[-180,-180],[180,-180],[180,180],[-180,180]]}
  writeFileSync(file,JSON.stringify(poster))
  const {invoke}=await connect(t,file,['--mask','sun','--outbox',dir])
  const {base,document,exampleReply}=body(await invoke('brief'))
  assert.deepEqual(document.layers,[{id:'sun',mask:poster.layers[0].mask,tracks:{}}])
  assert.doesNotMatch(JSON.stringify(document),/Solar|ff541d|orbit|scale|width|height/)
  const origin=picture(await invoke('preview',{frame:0}))
  const result=await invoke('preview',{frame:0,proposal:exampleReply})
  const output=picture(result)
  assert.deepEqual([output.width,output.height],[512,384])
  const center=4*(192*512+256)
  assert.deepEqual([...origin.data.subarray(center,center+4)],[219,252,121,255])
  assert.deepEqual([...output.data.subarray(center,center+4)],[27,29,36,255])
  const key={op:'key',id:'sun',property:'mask:0',frame:5,value:[50,60]}
  const sheet=await invoke('sheet',{frames:[0,5],proposal:{base,ops:[key]}})
  assert.deepEqual(body(sheet).frames,[0,5])
  for(const bad of [{...key,property:'point:0'},{...key,property:'x',value:4},{...key,id:'orbit'},op,
      {op:'unkey',frame:0,id:'sun'}]){
    assert.ok((await invoke('preview',{frame:0,proposal:{base,ops:[bad]}})).isError)
  }
  const {ticket}=body(result)
  const saved=body(await invoke('submit',{ticket}))
  assert.deepEqual(JSON.parse(readFileSync(join(dir,saved.name))),exampleReply)
  assert.deepEqual(JSON.parse(readFileSync(file)),poster)
})

test('MCP caption selection matches text scope and rejects changes to timing and surrounding artwork',async t=>{
  const {captions}=await import('../src/captions.js')
  const {brief}=await import('../src/document.js')
  const dir=mkdtempSync(resolve('build/track-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const file=join(dir,'title.genesis.json')
  const result=captions(doc,[{start:0,end:26,text:'Welcome'},{start:30,end:75,text:'The lake'}])
  writeFileSync(file,JSON.stringify(result.doc))
  const {invoke}=await connect(t,file,['--captions',result.id])
  const info=body(await invoke('brief'))
  const {instruction,...expected}=await brief(result.doc,result.members)
  assert.deepEqual(info,expected)
  assert.doesNotMatch(JSON.stringify(info),/Phase Shift|span|#ff541d|caption"/i)
  const propose=values=>({base:info.base,ops:[{op:'set',id:result.members[0],values}]})
  const good=await invoke('preview',{frame:10,proposal:propose({text:'Bienvenue'})})
  assert.ok(picture(good).width>0)
  const gap=picture(await invoke('preview',{frame:28}))
  for(let i=0;i<gap.data.length;i+=4){
    if(gap.data.readUInt32BE(i)!==0x888888ff) assert.fail('Shared pixels outside cue range')
  }
  for(const proposal of [propose({text:'Now',span:{first:10}}),
    {base:info.base,ops:[{op:'set',id:'caption',values:{text:'Changed'}}]}]){
    const bad=await invoke('preview',{frame:10,proposal})
    assert.equal(bad.isError,true)
  }
})

test('MCP playback proposals change only the source frame and reject media swaps',async t=>{
  const {base64}=await import('../src/assets.js')
  const {placeSequence}=await import('../src/sequence.js')
  const {blank,swatch,pixel}=await import('./artwork.js')
  const dir=mkdtempSync(resolve('build/flip-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const file=join(dir,'reel.json')
  const frames=[[255,0,0],[0,0,255]].map(color=>base64(swatch(...color,255,64,64)))
  const {doc,id}=placeSequence(blank,{frames})
  writeFileSync(file,JSON.stringify(doc))
  const {invoke}=await connect(t,file,['--layer',id])
  const info=body(await invoke('brief'))
  assert.doesNotMatch(JSON.stringify(info),/iVBOR/)
  const args=values=>({frame:0,proposal:{base:info.base,ops:[{op:'set',id,values}]}})
  const before=picture(await invoke('preview',{frame:0}))
  const after=picture(await invoke('preview',args({playback:{mode:'loop',fps:30,reverse:true}})))
  assert.deepEqual(pixel(before,32,32),[255,0,0,255])
  assert.deepEqual(pixel(after,32,32),[0,0,255,255])
  for(const values of [{sequence:['img1','img1']},{asset:'img2'},{playback:{fps:30,mode:'loop',offset:2}}]){
    assert.equal((await invoke('preview',args(values))).isError,true)
  }
})

test('template MCP only shares field data and accepts a checked batch once',async t=>{
  const dir=mkdtempSync(resolve('build/mcp-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const file=join(dir,'private.json')
  writeFileSync(file,JSON.stringify({template:1,fields:[{key:'Accent',targets:[['sun','fill']]}]}))
  const args=['--template',file]
  const {names,invoke}=await connect(t,sample,[...args,'--outbox',dir])
  assert.deepEqual(names,['genesis_brief','genesis_check','genesis_submit'])
  const brief=body(await invoke('brief'))
  assert.deepEqual(brief.fields,[{key:'Accent',type:'color',value:'#ff541d'}])
  assert.ok(!JSON.stringify(brief).includes('"sun"'))
  const batch={base:brief.base,variants:[{name:'Cool',values:{Accent:'#6688ee'}}]}
  for(const invalid of [{...batch,base:'a'.repeat(64)},{...batch,ops:[]},
    {...batch,variants:[{name:'bad',values:{Accent:'red'}}]}]){
    const result=await invoke('check',{batch:invalid})
    assert.equal(result.isError,true)
    assert.ok(!JSON.stringify(result).includes('"sun"'))
  }
  const {ticket,count}=body(await invoke('check',{batch}))
  assert.equal(count,1)
  const {name}=body(await invoke('submit',{ticket}))
  assert.ok(name.endsWith('.variants.json'))
  assert.deepEqual(JSON.parse(readFileSync(join(dir,name))),batch)
  assert.equal((await invoke('submit',{ticket})).isError,true)
  const plain=await connect(t,sample,args)
  assert.deepEqual(plain.names,['genesis_brief','genesis_check'])
  assert.deepEqual(body(await plain.invoke('check',{batch})),{valid:true,count:1})
  for(const mixed of [['--all'],['--prism'],['--layer','sun'],args])
    assert.equal(spawnSync(process.execPath,[script,sample,...args,...mixed],{timeout:5000}).status,1)
})

test('MCP timing guide labels stay private until checked and proposals cannot change the guides',async t=>{
  const {bursts}=await import('./recording.js')
  const {placeAudio}=await import('../src/audio.js')
  const dir=mkdtempSync(resolve('build/guide-server-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const file=join(dir,'Voice.json')
  const guides=[{frame:41,label:'Off the record'},{frame:68,label:'End of opening',share:true}]
  const project=placeAudio({...doc,guides},bursts([[20,80]]).toString('base64'))
  writeFileSync(file,JSON.stringify(project))
  const {invoke}=await connect(t,file,['--timing','sun'])
  const info=body(await invoke('brief'))
  assert.deepEqual(info.document.guides,[{frame:68,label:'End of opening'}])
  assert.doesNotMatch(JSON.stringify(info),/Off the record|UklGR|audio|muted/)
  const op={op:'pace',markers:[[90,68]]}
  const proposal={base:info.base,ops:[op]}
  const result=await invoke('preview',{frame:68,proposal})
  assert.equal(result.isError,undefined)
  assert.equal(picture(result).width,512)
  const invalid=await invoke('preview',{frame:68,proposal:{...proposal,ops:[{...op,guides:[]}]}})
  assert.ok(invalid.isError)
  assert.deepEqual(JSON.parse(readFileSync(file)),project)
  const all=await connect(t,file,['--all'])
  assert.doesNotMatch(JSON.stringify(body(await all.invoke('brief'))),/Off the record|End of opening|UklGR/)
})

test('MCP previews a scoped crop key while preserving the source and rejects excessive zoom',async t=>{
  const {blank,pixel}=await import('./artwork.js')
  const dir=mkdtempSync(resolve('build/mcp-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const file=join(dir,'framed.json')
  const data=Buffer.alloc(128*64*4)
  for(let i=0;i<128*64;i++) data.set(i%128<64?[255,0,0,255]:[0,0,255,255],4*i)
  const doc=placeImage(blank,PNG.sync.write({width:128,height:64,data}).toString('base64'))
  Object.assign(doc.layers[0],{width:60,height:60,fit:'cover'})
  writeFileSync(file,JSON.stringify(doc))
  const {invoke}=await connect(t,file,['--layer','image1'])
  const {base,crop}=body(await invoke('brief'))
  assert.match(crop,/cropX/)
  const ops=[0,2].map(frame=>({op:'key',id:'image1',property:'cropX',frame,value:frame*50}))
  for(const frame of [0,2]){
    const img=picture(await invoke('preview',{frame,proposal:{base,ops}}))
    assert.deepEqual(pixel(img,img.width/2,img.height/2),frame?[0,0,255,255]:[255,0,0,255])
  }
  ops.push({op:'key',id:'image1',property:'cropZoom',frame:2,value:11})
  assert.equal((await invoke('preview',{frame:0,proposal:{base,ops}})).isError,true)
  assert.deepEqual(JSON.parse(readFileSync(file)),doc)
})

test('MCP whole-project split preview changes only the second piece and stays unavailable to layer scope',async t=>{
  const {blank,pixel}=await import('./artwork.js')
  const dir=mkdtempSync(resolve('build/mcp-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const file=join(dir,'split.json')
  const doc={...blank,layers:[{id:'block',type:'rect',x:32,y:32,width:48,height:48,fill:'#ff0000'}]}
  writeFileSync(file,JSON.stringify(doc))
  const ops=[{op:'split',id:'block',frame:1,newId:'later'},{op:'set',id:'later',values:{fill:'#0000ff'}}]
  const {invoke}=await connect(t,file,['--all'])
  const {base}=body(await invoke('brief'))
  for(const frame of [0,1,2]){
    const img=picture(await invoke('preview',{frame,proposal:{base,ops}}))
    assert.deepEqual(pixel(img,img.width/2,img.height/2),frame?[0,0,255,255]:[255,0,0,255])
  }
  const restricted=await connect(t,file,['--layer','block'])
  const scoped=body(await restricted.invoke('brief'))
  const bad=await restricted.invoke('preview',{frame:1,proposal:{base:scoped.base,ops:[ops[0]]}})
  assert.equal(bad.isError,true)
  assert.deepEqual(JSON.parse(readFileSync(file)),doc)
})

test('MCP roll previews one atomic cut for authorized artwork and rejects either out-of-scope side',async t=>{
  const {blank,pixel}=await import('./artwork.js')
  const dir=mkdtempSync(resolve('build/mcp-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const file=join(dir,'cut.json')
  const doc={...blank,frames:10,layers:['a','secret1','b','secret2'].map((id,i)=>({
    id,type:'rect',width:50,height:50,x:32,y:32,fill:i<2?'#ff0000':'#0000ff',span:i<2?{last:4}:{first:5}
  }))}
  writeFileSync(file,JSON.stringify(doc))
  const {invoke}=await connect(t,file,['--layers','a,b'])
  const result=body(await invoke('brief'))
  assert.ok(!JSON.stringify(result).includes('secret'))
  const op={op:'roll',outgoing:['a'],incoming:['b'],from:5,to:3}
  const preview=values=>invoke('preview',{frame:4,proposal:{base:result.base,ops:[{...op,...values}]}})
  const before=picture(await invoke('preview',{frame:4}))
  const after=picture(await preview({}))
  assert.deepEqual(pixel(before,before.width/2,before.height/2),[255,0,0,255])
  assert.deepEqual(pixel(after,after.width/2,after.height/2),[0,0,255,255])
  for(const values of [{outgoing:['secret1']},{incoming:['secret2']},{to:5},{from:4}])
    assert.equal((await preview(values)).isError,true)
  assert.deepEqual(JSON.parse(readFileSync(file)),doc)
})
