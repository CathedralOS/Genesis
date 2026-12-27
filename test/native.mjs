import {mkdtempSync, rmSync, writeFileSync} from "node:fs"
import {test} from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { Resvg } from '@resvg/resvg-js'
import { PNG } from 'pngjs'

const run=input=>spawnSync('build/png/omega-program',[],{input,timeout:10000,maxBuffer:10000000})
test('Prism rejects bad dimensions, incomplete pixels and trailing data without writing output',()=>{
  for(const data of [[],[1,0],[0,0,1,0],[1,16,1,0],[1,0,1,0,255,255,255],[1,0,1,0,1,2,3,4,5]]) {
    const result=run(Buffer.from(data))
    assert.equal(result.status,2)
    assert.equal(result.stdout.length,0)
  }
})
function decode(png,w,h){
  const decoded=PNG.sync.read(png,{checkCRC:true})
  assert.equal(decoded.width,w)
  assert.equal(decoded.height,h)
  return decoded.data
}
test('Prism round trips odd-sized RGBA including alpha and inputs crossing pipe boundaries',()=>{
  const w=517,h=301
  const input=Buffer.alloc(4+w*h*4)
  input.writeUInt16LE(w);input.writeUInt16LE(h,2)
  for(let i=4;i<input.length;i++)input[i]=(i*37)&255
  const result=run(input)
  assert.equal(result.status,0)
  assert.deepEqual(decode(result.stdout,w,h),input.subarray(4))
})
test('poster PNG has exactly the pixels rasterized from the same CLI SVG',()=>{
  const render=format=>spawnSync(process.execPath,['src/cli.js',format,'samples/phase.genesis.json','33'],{timeout:15000,maxBuffer:10000000})
  const svg=render('svg'),png=render('png')
  assert.equal(png.status,0,png.stderr.toString())
  const ref=new Resvg(svg.stdout,{font:{defaultFontFamily:'Liberation Sans'}}).render()
  assert.deepEqual(decode(png.stdout,1200,900),ref.pixels)
})

test('MCP can use the Omega Prism worker for a scoped image preview',async t=>{
  const {Client}=await import('@modelcontextprotocol/sdk/client/index.js')
  const {StdioClientTransport}=await import('@modelcontextprotocol/sdk/client/stdio.js')
  const client=new Client({name:'prism-preview',version:'1.0.0'})
  await client.connect(new StdioClientTransport({command:process.execPath,args:[
    'src/mcp.js','samples/phase.genesis.json','--layer','sun','--prism'
  ]}))
  t.after(()=>client.close())
  const result=await client.callTool({name:'genesis_preview',arguments:{frame:45}})
  assert.equal(result.isError,undefined)
  const pixels=decode(Buffer.from(result.content[1].data,'base64'),512,384)
  const start=4*(187*512+355)
  assert.deepEqual([...pixels.subarray(start,start+4)],[255,84,29,255])
  const sheet=await client.callTool({name:'genesis_sheet',arguments:{frames:[0,45,90]}})
  assert.equal(sheet.isError,undefined)
  const {width,height}=JSON.parse(sheet.content[0].text)
  const grid=decode(Buffer.from(sheet.content[1].data,'base64'),width,height)
  const offset=4*(width*20+20)
  assert.deepEqual([...grid.subarray(offset,offset+4)],[136,136,136,255])
})

test('CLI exports an inclusive APNG range with independent lossless frames',t=>{
  const clip=spawnSync(process.execPath,['src/cli.js','apng','samples/phase.genesis.json','80','82'],
    {timeout:15000,maxBuffer:16*1024*1024})
  assert.equal(clip.status,0,clip.stderr.toString())
  const png=clip.stdout
  let sequence=0,frames=0
  assert.equal(png.subarray(1,4).toString(),'PNG')
  for(let i=8;i<png.length;){
    const length=png.readUInt32BE(i)
    const tag=png.toString('ascii',i+4,i+8)
    const data=png.subarray(i+8,i+8+length)
    if(tag==='acTL') {
      assert.equal(data.readUInt32BE(),3)
      assert.equal(data.readUInt32BE(4),0)
    }
    if(tag==='fcTL' || tag==='fdAT') assert.equal(data.readUInt32BE(),sequence++)
    if(tag==='fcTL'){
      assert.equal(data.readUInt16BE(20),1)
      assert.equal(data.readUInt16BE(22),30)
      frames++
    }
    i+=12+length
  }
  assert.equal(frames,3)
  // FFmpeg is only needed for this independent native animation check.
  const tmp=mkdtempSync("build/frames-")
  t.after(()=>rmSync(tmp,{recursive:true,force:true}))
  writeFileSync(tmp+"/test.apng",png)
  const raw=spawnSync('ffmpeg',['-v','error','-f','apng','-i',tmp+'/test.apng','-fps_mode','passthrough',
    '-f','rawvideo','-pix_fmt','rgba','pipe:1'],{timeout:15000,maxBuffer:16*1024*1024})
  assert.equal(raw.status,0,raw.stderr?.toString() || raw.error?.message)
  const stride=1200*900*4
  assert.equal(raw.stdout.length,stride*3)
  for(let i=0;i<3;i++){
    const single=spawnSync(process.execPath,['src/cli.js','svg','samples/phase.genesis.json',String(80+i)])
    const ref=new Resvg(single.stdout,{font:{defaultFontFamily:'Liberation Sans'}}).render()
    assert.ok(raw.stdout.subarray(stride*i,stride*(i+1)).equals(ref.pixels))
  }
})

test('scanline encoder handles one-pixel edges and full-width noisy rows',()=>{
  let seed=52
  for(const [w,h] of [[1,1],[1,4096],[4096,1],[4096,23]]){
    const input=Buffer.alloc(4+w*h*4)
    input.writeUInt16LE(w);input.writeUInt16LE(h,2)
    for(let i=4;i<input.length;i++){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0
      input[i]=seed>>>24
    }
    const result=run(input)
    assert.equal(result.status,0)
    assert.ok(decode(result.stdout,w,h).equals(input.subarray(4)))
  }
})

test('Prism imports RGB and RGBA artwork losslessly, removes metadata and replaces in place',async t=>{
  const {blank,swatch,pixel}=await import('./artwork.js')
  const dir=mkdtempSync('build/import-')
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const file=dir+'/source.png'
  const cli=(input,...args)=>spawnSync(process.execPath,['src/cli.js',args[0],'-',...args.slice(1)],{input:JSON.stringify(input),timeout:15000})
  let doc=blank
  for(const colorType of [2,6]){
    const png=PNG.sync.write({...PNG.sync.read(swatch(79,44,199,colorType===2?255:129)),gamma:0.45},{colorType})
    writeFileSync(file,png)
    const result=cli(doc,'import',file,...doc.layers.map(l=>l.id))
    assert.equal(result.status,0,result.stderr.toString())
    doc=JSON.parse(result.stdout)
    assert.equal(doc.layers.length,1)
    const asset=Buffer.from(doc.assets[doc.layers[0].asset],'base64')
    assert.ok(!asset.includes('gAMA'))
    assert.deepEqual(decode(asset,32,16),decode(png,32,16))
    const frame=cli(doc,'png')
    assert.equal(frame.status,0,frame.stderr.toString())
    if(colorType===2) assert.deepEqual(pixel(PNG.sync.read(frame.stdout),32,32),[79,44,199,255])
    const header=Buffer.alloc(8)
    header.writeUInt32LE(png.length,4)
    for(const invalid of [png.subarray(0,-1),Buffer.concat([png,Buffer.of(0)]),Buffer.alloc(png.length)]) {
      const failure=run(Buffer.concat([header,invalid]))
      assert.ok(failure.status>0)
      assert.equal(failure.stdout.length,0)
    }
  }
  writeFileSync(file,'broken')
  assert.equal(cli(doc,'import',file).status,1)
})

test('CLI sheets use Prism and preserve scope, labels and independently rendered tiles',async()=>{
  const {layout}=await import('../src/sheet.js')
  const {load,motion,prism,rasterSheet,raster}=await import('../src/local.js')
  const {svg}=await import('../src/render.js')
  const {pixel}=await import('./artwork.js')
  const file='samples/phase.genesis.json'
  const render=(...args)=>spawnSync(process.execPath,['src/cli.js','sheet',file,...args],{timeout:12000,maxBuffer:10000000})
  const doc=load(file),sample=motion()
  const frames=[0,45,135]
  const grid=layout(doc,frames)
  const whole=render(...frames)
  assert.equal(whole.status,0,whole.stderr.toString())
  const expected=prism(await rasterSheet(doc,grid,sample))
  assert.ok(expected.equals(whole.stdout))
  const png=PNG.sync.read(whole.stdout)
  for(const tile of grid.tiles){
    const ref=await raster(svg(doc,tile.frame,sample,undefined,tile))
    const data=ref.pixels
    for(let y=0;y<tile.height;y++){
      const from=4*((y+tile.y)*png.width+tile.x)
      const start=y*tile.width*4
      assert.ok(png.data.subarray(from,from+tile.width*4).equals(data.subarray(start,start+tile.width*4)))
    }
  }
  const layer=render('--layer','sun',...frames)
  assert.equal(layer.status,0,layer.stderr.toString())
  const restricted=PNG.sync.read(layer.stdout)
  for(const {x,y} of grid.tiles) assert.deepEqual(pixel(restricted,x+10,y+10),[136,136,136,255])
  for(const args of [['--layer'],['--layer','mark'],['--layer','missing'],['1','0'],['181']]){
    const result=render(...args)
    assert.equal(result.status,1)
    assert.equal(result.stdout.length,0)
  }
})

test('native APNG respects inclusive layer cuts and faded compositing',async t=>{
  const {blank}=await import('./artwork.js')
  const doc={...blank,frames:8,width:8,height:8,layers:[
    {type:'rect',id:'block',x:4,y:4,width:8,height:8,fill:'#000000',span:{first:1,last:5,fadeIn:2,fadeOut:2}},
    {type:'rect',id:'flash',x:4,y:4,width:8,height:8,fill:'#ff0000',span:{first:6,last:6}}
  ]}
  const clip=spawnSync(process.execPath,['src/cli.js','apng','-'],{input:JSON.stringify(doc),timeout:10000})
  assert.equal(clip.status,0,clip.stderr.toString())
  // The APNG demuxer needs a seekable input.
  const dir=mkdtempSync('build/timing-')
  t.after(()=>rmSync(dir,{recursive:true}))
  writeFileSync(dir+'/timing.apng',clip.stdout)
  const decoded=spawnSync('ffmpeg',['-v','error','-f','apng','-i',dir+'/timing.apng','-fps_mode','passthrough',
    '-f','rawvideo','-pix_fmt','rgba','pipe:1'],{timeout:10000})
  assert.equal(decoded.status,0,decoded.stderr.toString())
  const size=8*8*4
  assert.equal(decoded.stdout.length,size*8)
  const colors=[255,255,128,0,128,255,0,255]
  for(const [i,g] of colors.entries()){
    const [r,green,b,a]=decoded.stdout.subarray(i*size,i*size+4)
    assert.equal(a,255)
    assert.equal(b,green)
    assert.ok(Math.abs(green-g)<=1)
    assert.equal(r,i===6?255:green)
  }
})

test('Prism exports show the first line before the delayed second and agree with CLI inspection',()=>{
  const file='samples/open-studios.genesis.json'
  function render(command,frame){
    const result=spawnSync(process.execPath,['src/cli.js',command,file,String(frame)],{maxBuffer:4000000,timeout:10000})
    assert.equal(result.status,0,result.stderr.toString())
    return result.stdout
  }
  const info=f=>JSON.parse(render('inspect',f)).layers.at(-1).lines
  const first=info(7),last=info(22)
  assert.ok(first[0].opacity>0 && first[0].opacity<1)
  assert.equal(first[1].opacity,0)
  assert.deepEqual(last.map(l=>l.opacity),[1,1])
  const ink=(pixels,top,bottom)=>{
    let count=0
    for(let y=top;y<bottom;y++) for(let x=32;x<510;x++) if(pixels[4*(960*y+x)]>100) count++
    return count
  }
  const a=decode(render('png',7),960,600),b=decode(render('png',22),960,600)
  assert.ok(ink(a,175,280)>1000)
  assert.equal(ink(a,285,390),0)
  assert.ok(ink(b,285,390)>1000)
})

test('the CLI text-only contact sheet matches a stripped project on gray',()=>{
  const file='samples/open-studios.genesis.json'
  const doc=JSON.parse(spawnSync(process.execPath,['src/cli.js','apply',file,'samples/taller-abierto.proposal.json',
    '--text','date,venue,hours,title,series']).stdout)
  function sheet(doc,args=[]){
    const result=spawnSync(process.execPath,['src/cli.js','sheet','-',...args,'7','22'],{
      input:JSON.stringify(doc),maxBuffer:5000000,timeout:10000
    })
    assert.equal(result.status,0,result.stderr.toString())
    return result.stdout
  }
  const png=sheet(doc,['--text','title,date'])
  const stripped={...doc,background:'#888888',layers:doc.layers.filter(l=>['title','date'].includes(l.id))}
  assert.ok(png.equals(sheet(stripped)))
  assert.ok(!png.equals(sheet(doc)))
})

test('Prism round-trips filled paths and a partially revealed Bézier stroke',()=>{
  const file='samples/high-pass.genesis.json'
  const render=(kind,frame)=>{
    const r=spawnSync(process.execPath,['src/cli.js',kind,file,String(frame)],{timeout:12000,maxBuffer:6000000})
    assert.equal(r.status,0,r.stderr.toString())
    return r.stdout
  }
  const counts=[]
  for(const frame of [0,40,80]){
    const pixels=decode(render('png',frame),1000,650)
    const ref=new Resvg(render('svg',frame),{font:{defaultFontFamily:'Liberation Sans'}}).render()
    assert.ok(pixels.equals(ref.pixels))
    let yellow=0
    for(let i=4*1000*300;i<4*1000*520;i+=4){
      if(pixels[i]===255 && pixels[i+1]===227 && pixels[i+2]===83) yellow++
    }
    counts.push(yellow)
  }
  assert.ok(counts[0]<counts[1] && counts[1]<counts[2],String(counts))
})

test('Prism APNG renders intermediate anchor positions exactly as inspected',async t=>{
  const {blank,pixel}=await import('./artwork.js')
  const doc={...blank,layers:[{type:'path',id:'line',x:0,y:0,points:[[4,32],[16,32]],
    stroke:'#ff0000',strokeWidth:4,fill:'none',tracks:{'point:1':[{frame:0,value:[16,32]},{frame:2,value:[48,32]}]}}]}
  const render=(...args)=>spawnSync(process.execPath,['src/cli.js',args[0],'-',...args.slice(1)],
    {input:JSON.stringify(doc),timeout:10000})
  const clip=render('apng')
  assert.equal(clip.status,0,clip.stderr.toString())
  const dir=mkdtempSync('build/point-')
  t.after(()=>rmSync(dir,{recursive:true}))
  writeFileSync(dir+'/ink.apng',clip.stdout)
  const decoded=spawnSync('ffmpeg',['-v','error','-f','apng','-i',dir+'/ink.apng','-fps_mode','passthrough',
    '-f','rawvideo','-pix_fmt','rgba','pipe:1'],{timeout:10000})
  assert.equal(decoded.status,0,decoded.stderr.toString())
  const size=64*64*4
  assert.equal(decoded.stdout.length,3*size)
  for(const [frame,end] of [16,32,48].entries()){
    const inspected=JSON.parse(render('inspect',String(frame)).stdout)
    assert.ok(Math.abs(inspected.layers[0].points[1][0]-end)<0.001)
    const image={width:64,data:decoded.stdout.subarray(size*frame,size*(frame+1))}
    assert.deepEqual(pixel(image,end-3,32),[255,0,0,255])
    assert.deepEqual(pixel(image,end+4,32),[255,255,255,255])
  }
})

test('Prism sheets honor multiple layers and palette previews ignore artwork and timing',async()=>{
  const {load}=await import('../src/local.js')
  const original=load('samples/phase.genesis.json')
  function sheet(doc,...args){
    const result=spawnSync(process.execPath,['src/cli.js','sheet','-',...args],{
      input:JSON.stringify(doc),timeout:10000,maxBuffer:5000000
    })
    assert.equal(result.status,0,result.stderr.toString())
    return result.stdout
  }
  const stripped={...original,layers:original.layers.slice(0,2),background:'#888888'}
  assert.ok(sheet(original,'--layers','orbit,sun','0','45').equals(sheet(stripped,'0','45')))
  const swatches=sheet(original,'--palette','sun,phase')
  const changed=structuredClone(original)
  changed.layers.find(l=>l.id==='phase').text='SECRET'
  changed.layers[0].x=55
  changed.width=940
  changed.frames=300
  assert.ok(swatches.equals(sheet(changed,'--palette','phase,sun')))
  changed.layers[0].fill='#101010'
  assert.ok(!swatches.equals(sheet(changed,'--palette','phase,sun')))
})

test('Prism layout sheets keep the relative offsets and discard unselected art',async()=>{
  const {load}=await import('../src/local.js')
  const {edit}=await import('../src/document.js')
  const doc=load('samples/phase.genesis.json')
  const ids=['sun','orbit']
  const shifted=edit(doc,[{op:'layout',ids,dx:-300,dy:35,scale:0.65,pivot:[833,438]}])
  function render(d,...options){
    const r=spawnSync(process.execPath,['src/cli.js','sheet','-',...options,'0','90','180'],{
      input:JSON.stringify(d),timeout:15000,maxBuffer:5000000
    })
    assert.equal(r.status,0,r.stderr.toString())
    return r.stdout
  }
  const isolated={...doc,background:'#888888',layers:doc.layers.slice(0,2).map(l=>({
    ...l,x:533,y:473,scale:0.65,tracks:l.id==='sun'?{scale:l.tracks.scale.map(k=>({...k,value:k.value*0.65}))}:l.tracks
  }))}
  const out=render(shifted,'--layout',ids.join(','))
  assert.ok(out.equals(render(isolated)))
  assert.ok(!out.equals(render(shifted)))
})

test('Prism PNG renders group motion, interleaved layers and parent visibility',async()=>{
  const {blank,pixel}=await import('./artwork.js')
  const {createGroup,edit}=await import('../src/document.js')
  const square={type:'rect',x:12,y:8,width:6,height:6}
  const original={...blank,layers:[
    {...square,id:'red',fill:'#ff0000'},
    {...square,id:'blue',x:32,y:40,fill:'#0000ff'},
    {...square,id:'green',x:4,fill:'#00ff00'}
  ]}
  const grouped=createGroup(original,'pair',['red','green'],{pivot:[8,8],dx:24,dy:24,scale:2})
  function render(values){
    const doc=edit(grouped,[{op:'set',id:'pair',values}])
    const png=spawnSync(process.execPath,['src/cli.js','png','-','1'],{input:JSON.stringify(doc),timeout:10000})
    assert.equal(png.status,0,png.stderr.toString())
    return PNG.sync.read(png.stdout)
  }
  const moved=render({rotation:90})
  assert.deepEqual(pixel(moved,32,24),[0,255,0,255])
  assert.deepEqual(pixel(moved,32,40),[0,0,255,255])
  assert.deepEqual(pixel(moved,36,40),[255,0,0,255])
  const gone=render({rotation:90,hidden:true})
  assert.deepEqual(pixel(gone,32,24),[255,255,255,255])
  assert.deepEqual(pixel(gone,32,40),[0,0,255,255])
})

test('a transferred PNG uses the right pixels and only appears in the retimed window',async()=>{
  const {blank,swatch,pixel}=await import('./artwork.js')
  const {createGroup,placeImage}=await import('../src/document.js')
  const {insert}=await import('../src/transfer.js')
  const {motion}=await import('../src/local.js')
  const make=r=>placeImage(blank,swatch(r,120,50).toString('base64'))
  const clip=createGroup({...make(234),fps:15},'drawing',['image1'])
  const {doc}=insert({...make(13),frames:10},clip,'drawing',motion(),{start:2,x:14,y:16,scale:.5})
  for(const frame of [1,2,6,7]){
    const result=spawnSync(process.execPath,['src/cli.js','png','-',String(frame)],{input:JSON.stringify(doc),timeout:10000})
    assert.equal(result.status,0,result.stderr.toString())
    const png=PNG.sync.read(result.stdout)
    assert.deepEqual(pixel(png,32,32),[13,120,50,255])
    assert.deepEqual(pixel(png,14,16),frame===1||frame===7?[255,255,255,255]:[234,120,50,255])
  }
})

test('Prism renders the correct background on both sides of moved shot boundaries',async()=>{
  const cli=(...args)=>spawnSync(process.execPath,['src/cli.js',...args],{timeout:15000,maxBuffer:2000000})
  const retimed=cli('pace','samples/form-in-motion.genesis.json','96')
  assert.equal(retimed.status,0,retimed.stderr.toString())
  const {pixel}=await import('./artwork.js')
  for(const [frame,expected] of [[31,[22,23,28,255]],[32,[213,250,100,255]],[63,[213,250,100,255]],[64,[63,64,236,255]]]){
    const result=spawnSync(process.execPath,['src/cli.js','png','-',String(frame)],{input:retimed.stdout,timeout:10000})
    assert.equal(result.status,0,result.stderr.toString())
    assert.deepEqual(pixel(PNG.sync.read(result.stdout),450,10),expected)
  }
})

test('gradient light and opacity reach Prism PNG pixels at each sampled frame',async()=>{
  const {blank,pixel}=await import('./artwork.js')
  const line=[-32,0,32,0],stops=[{at:0,color:'#ff0000'},{at:1,color:'#0000ff',opacity:.5}]
  const layer={id:'panel',type:'rect',x:32,y:32,width:64,height:64,fill:{type:'linear',line,stops},
    tracks:{fillLine:[{frame:0,value:line},{frame:2,value:[32,0,-32,0]}]}}
  function render(frame){
    const result=spawnSync(process.execPath,['src/cli.js','png','-',String(frame)],{input:JSON.stringify({...blank,layers:[layer]})})
    assert.equal(result.status,0,result.stderr.toString())
    return PNG.sync.read(result.stdout)
  }
  const left=render(0),middle=render(1),right=render(2)
  assert.deepEqual(pixel(left,0,32),pixel(right,63,32))
  assert.ok(pixel(left,0,32)[0]>=250 && pixel(right,0,32)[2]>=250)
  assert.ok(Math.abs(pixel(middle,32,32)[0]-128)<=1)
  assert.deepEqual(pixel(middle,0,31),pixel(middle,63,31))
  layer.fill.type='radial'
  delete layer.tracks
  layer.fill.line=[0,0,32,0]
  const radial=render(0)
  assert.ok(pixel(radial,32,32)[0]>245 && pixel(radial,0,0)[2]===255)
})

test('Omega unpremultiplies every RGBA8 coverage and color pair before Prism filtering',()=>{
  const input=Buffer.alloc(8+256*256*4)
  input.writeUInt16LE(1,2)
  input.writeUInt16LE(256,4)
  input.writeUInt16LE(256,6)
  const expected=Buffer.alloc(input.length-8)
  for(let a=0;a<256;a++) for(let c=0;c<256;c++){
    const n=4*(a*256+c)
    for(const [k,value] of [c,255-c,c>>1].entries()){
      input[n+8+k]=value
      expected[n+k]=a?Math.min(255,Math.round(value*255/a)):0
    }
    input[n+11]=expected[n+3]=a
  }
  const result=run(input)
  assert.equal(result.status,0)
  assert.deepEqual(decode(result.stdout,256,256),expected)
  for(const tail of [[],[0,0,0,0],[1,16,1,0],[1,0,1,0,1,2,3],[1,0,1,0,1,2,3,4,5]]){
    const bad=run(Buffer.from([0,0,1,0,...tail]))
    assert.equal(bad.status,2)
    assert.equal(bad.stdout.length,0)
  }
})

test('transparent Prism exports retain edges and clear pixels between isolated APNG frames',async t=>{
  const {blank,pixel}=await import('./artwork.js')
  const paint={type:'linear',line:[-8,0,8,0],stops:[
    {at:0,color:'#ff6600'},{at:1,color:'#ff6600',opacity:0}]}
  const patch={type:'rect',x:12,y:32,width:16,height:16,id:'patch',fill:paint,opacity:.5,
    tracks:{x:[{frame:0,value:12},{frame:2,value:52}]}}
  const doc={...blank,layers:[{...patch,id:'sibling',x:30,opacity:1,tracks:{},fill:'#998877'},patch]}
  const cli=(...args)=>spawnSync(process.execPath,['src/cli.js',args[0],'-',...args.slice(1)],{input:JSON.stringify(doc)})
  const png=cli('png','0','--transparent')
  assert.equal(png.status,0,png.stderr.toString())
  const image=PNG.sync.read(png.stdout)
  assert.deepEqual(pixel(image,30,32),[153,136,119,255])
  assert.deepEqual(pixel(image,0,0),[0,0,0,0])
  const [red,green,blue,a]=pixel(image,12,32)
  assert.ok(red===255 && Math.abs(green-102)<4 && blue===0 && a>55 && a<70)
  const animation=cli('apng','--isolate','patch')
  assert.equal(animation.status,0,animation.stderr.toString())
  const dir=mkdtempSync('build/clear-')
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  writeFileSync(dir+'/test.apng',animation.stdout)
  const decoded=spawnSync('ffmpeg',['-v','error','-f','apng','-i',dir+'/test.apng','-fps_mode','passthrough','-f','rawvideo','-pix_fmt','rgba','pipe:1'])
  assert.equal(decoded.status,0)
  const stride=64*64*4
  assert.equal(decoded.stdout.length,stride*3)
  for(let i=0;i<3;i++){
    const result=cli('png',String(i),'--isolate','patch')
    const raw=decode(result.stdout,64,64)
    assert.deepEqual(decoded.stdout.subarray(stride*i,stride*(i+1)),raw)
    assert.deepEqual([...raw.subarray((32*64+(i===0?52:12))*4,(32*64+(i===0?52:12))*4+4)],[0,0,0,0])
  }
})

test('Prism mask pixels follow a rotating controller, an inverted child hole, crop and paint order',async()=>{
  const {blank,swatch,pixel}=await import('./artwork.js')
  const {createGroup,placeImage,edit}=await import('../src/document.js')
  const square=(w,h)=>({points:[[-w,-h],[w,-h],[w,h],[-w,h]]})
  let doc=placeImage({...blank,transparent:true},swatch(255,0,0).toString('base64'))
  const mask={...square(5,5),invert:true}
  const front={id:'front',type:'rect',x:32,y:32,width:4,height:64,fill:'#0033ff'}
  const disk={id:'disk',type:'ellipse',width:6,height:6,x:32,y:32,fill:'#00ff00'}
  doc=edit(doc,[{op:'set',id:'image1',values:{width:52,height:42,fit:'cover',mask}},
    {op:'add',layer:front},{op:'add',layer:disk}])
  doc=edit(createGroup(doc,'pair',['image1','disk']),[{op:'set',id:'pair',values:{mask:square(28,10),
    tracks:{rotation:[{frame:0,value:0},{frame:2,value:90}]}}}])
  const render=(frame,...args)=>{
    const r=spawnSync(process.execPath,['src/cli.js','png','-',String(frame),...args],{input:JSON.stringify(doc)})
    assert.equal(r.status,0,r.stderr.toString())
    return PNG.sync.read(r.stdout)
  }
  const a=render(0),b=render(2),isolated=render(2,'--isolate','image1')
  assert.deepEqual(pixel(a,32,32),[0,255,0,255])
  assert.deepEqual(pixel(b,32,45),[0,51,255,255])
  assert.deepEqual(pixel(a,12,32),[255,0,0,255])
  assert.equal(pixel(a,5,32)[3],0)
  assert.equal(pixel(b,12,32)[3],0)
  assert.deepEqual(pixel(isolated,32,13),[255,0,0,255])
  assert.equal(pixel(isolated,32,32)[3],0)
  assert.equal(pixel(isolated,32,3)[3],0)
})

test('Omega difference checks both mattes, odd rows, every alpha pair, exact input size and trailing data',()=>{
  const width=257,height=256,n=width*height*4
  const bytes=Buffer.alloc(8+2*n),expected=Buffer.alloc(n)
  bytes.writeUInt16LE(2,2)
  bytes.writeUInt16LE(width,4)
  bytes.writeUInt16LE(height,6)
  for(let i=0;i<n;i+=4){
    const a=(i>>2)&255,b=(i>>10)&255
    bytes[8+i+3]=a
    bytes[8+n+i+3]=b
    expected[i+3]=255
    for(let c=0;c<3;c++){
      const x=c===0?0:c===1?a:(i*17)%(a+1)
      const y=c===0?0:c===1?b:(i*53)%(b+1)
      bytes[8+i+c]=x
      bytes[8+n+i+c]=y
      expected[i+c]=Math.max(Math.abs(x-y),Math.abs(x-a-y+b))
    }
  }
  const result=run(bytes)
  assert.equal(result.status,0)
  assert.deepEqual(decode(result.stdout,width,height),expected)
  for(const bad of [bytes.subarray(0,7),bytes.subarray(0,-1),Buffer.concat([bytes,Buffer.from([1])])]){
    const failed=run(bad)
    assert.equal(failed.status,2)
    assert.equal(failed.stdout.length,0)
  }
})

test('CLI difference compares exactly the selected artwork and rejects invalid frame or scope',async()=>{
  const diff=(frame,...flags)=>spawnSync(process.execPath,['src/cli.js','diff','samples/phase.genesis.json',
    'samples/pulse.proposal.json',frame,...flags])
  const result=diff('45','sun')
  assert.equal(result.status,0,result.stderr.toString())
  const png=PNG.sync.read(result.stdout)
  const {pixel}=await import('./artwork.js')
  assert.deepEqual(pixel(png,0,0),[0,0,0,255])
  // The core and orbital field would obscure this pixel in the full scene.
  assert.deepEqual(pixel(png,833,438),[188,9,205,255])
  for(const args of [['181','sun'],['45','orbit'],['45'],['45','--mask','sun'],['-1','sun']]){
    const error=diff(...args)
    assert.equal(error.status,1)
    assert.equal(error.stdout.length,0)
  }
})

test('MCP difference counts and bounds match scoped Prism pixels and a no-op has no bounds',async t=>{
  const {Client}=await import('@modelcontextprotocol/sdk/client/index.js')
  const {StdioClientTransport}=await import('@modelcontextprotocol/sdk/client/stdio.js')
  const client=new Client({name:'difference',version:'1.0.0'})
  await client.connect(new StdioClientTransport({command:process.execPath,args:[
    'src/mcp.js','samples/phase.genesis.json','--layer','sun','--prism'
  ]}))
  t.after(()=>client.close())
  const invoke=args=>client.callTool({name:'genesis_preview',arguments:{frame:45,difference:true,...args}})
  const {base,document}=JSON.parse((await client.callTool({name:'genesis_brief',arguments:{}})).content[0].text)
  assert.ok((await invoke({})).isError)
  const set=(id,fill)=>({base,ops:[{op:'set',id,values:{fill}}]})
  assert.ok((await invoke({proposal:set('orbit','#000000')})).isError)
  for(const fill of ['#434bea',document.layers[0].fill]){
    const result=await invoke({proposal:set('sun',fill)})
    assert.equal(result.isError,undefined)
    const {width,height,difference}=JSON.parse(result.content[0].text)
    const raw=decode(Buffer.from(result.content[1].data,'base64'),width,height)
    let count=0,x1=width,x2=0,y1=height,y2=0
    for(let y=0;y<height;y++) for(let x=0;x<width;x++){
      const i=4*(y*width+x)
      if(!raw[i] && !raw[i+1] && !raw[i+2]) continue
      count++
      x1=Math.min(x1,x);x2=Math.max(x2,x);y1=Math.min(y1,y);y2=Math.max(y2,y)
    }
    assert.equal(count>0,fill==='#434bea')
    assert.equal(difference.changedPixels,count)
    assert.deepEqual(difference.bounds,count?{x:x1,y:y1,width:x2-x1+1,height:y2-y1+1}:null)
  }
})

test('mask difference is invariant to the artwork, canvas and transforms behind the contour',async t=>{
  const {blank}=await import('./artwork.js')
  const {brief}=await import('../src/document.js')
  const {join}=await import('node:path')
  const dir=mkdtempSync('build/mask-diff-')
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const proposal=join(dir,'reply.json')
  const render=async(width,x,fill)=>{
    const mask={points:[[-14,-14],[14,-14],[14,14],[-14,14]]}
    const doc={...blank,width,layers:[{id:'square',type:'rect',x,y:32,width:64,height:64,fill,mask}]}
    const {base}=await brief(doc,{mask:'square'})
    writeFileSync(proposal,JSON.stringify({base,ops:[{op:'key',id:'square',property:'mask:1',frame:0,value:[0,-14]}]}))
    const result=spawnSync(process.execPath,['src/cli.js','diff','-',proposal,'0','--mask','square'],{input:JSON.stringify(doc)})
    assert.equal(result.status,0,result.stderr.toString())
    return decode(result.stdout,640,480)
  }
  const first=await render(64,32,'#ff0000')
  assert.ok(first.some((v,i)=>i%4!==3 && v!==0))
  assert.deepEqual(first,await render(400,-500,'#00ff00'))
})

test('Prism renders reframed masked images on transparent canvases with independently placed artwork',async()=>{
  const {blank,swatch,pixel}=await import('./artwork.js')
  const {createGroup,placeImage,edit}=await import('../src/document.js')
  const {reframe}=await import('../src/reframe.js')
  let source=placeImage({...blank,transparent:true},swatch(214,76,29).toString('base64'))
  source=edit(source,[{op:'set',id:'image1',values:{width:64,height:64,fit:'cover',x:32,y:32}},
    {op:'add',layer:{id:'bar',type:'rect',x:32,y:60,width:40,height:6,fill:'#009900'}}])
  source=edit(createGroup(source,'art',['image1']),[{op:'set',id:'art',values:{
    mask:{points:[[-10,-10],[10,-10],[10,10],[-10,10]]},
    tracks:{x:[{frame:0,value:28},{frame:2,value:36}]}
  }}])
  const doc=reframe(source,{reframe:1,width:64,height:128,base:{mode:'fill'},
    overrides:[{id:'bar',mode:'actual',anchor:'bottom-left'}]})
  function render(frame){
    const out=spawnSync(process.execPath,['src/cli.js','png','-',String(frame)],{input:JSON.stringify(doc)})
    assert.equal(out.status,0,out.stderr.toString())
    return PNG.sync.read(out.stdout)
  }
  const start=render(0),mid=render(1),end=render(2)
  assert.deepEqual([start.width,start.height],[64,128])
  for(const png of [start,mid,end]){
    assert.deepEqual(pixel(png,32,124),[0,153,0,255])
    assert.deepEqual(pixel(png,32,64),[214,76,29,255])
    assert.deepEqual(pixel(png,32,36),[0,0,0,0])
  }
  assert.equal(pixel(start,8,64)[3],255)
  assert.equal(pixel(mid,8,64)[3],0)
  assert.equal(pixel(end,56,64)[3],255)
  assert.equal(pixel(mid,56,64)[3],0)
  // The alpha must live on the same paint group as the clip chain.
  // Nested off-canvas isolation used to lose the right part of the mask.
  Object.assign(doc.layers[0],{opacity:.5,mask:{points:[[-2,-2],[2,-2],[2,2],[-2,2]],invert:true}})
  const dim=render(1)
  assert.equal(pixel(dim,32,64)[3],0)
  assert.equal(pixel(dim,8,64)[3],0)
  assert.equal(pixel(dim,46,64)[3],128)
  assert.equal(pixel(dim,18,64)[3],128)
})

test('Prism isolates timed caption lettering and clears it at the exclusive end',async()=>{
  const {captions,parseCaptions}=await import('../src/captions.js')
  const {blank}=await import('./artwork.js')
  const {motion}=await import('../src/local.js')
  const cues=parseCaptions('1\n00:00:00,100 --> 00:00:00,300\nNight\nfalls\n',30,motion())
  const {doc,id}=captions({...blank,width:480,height:270,frames:12,fps:30,layers:[
    {id:'art',type:'rect',x:240,y:135,width:480,height:270,fill:'#fa1234'}
  ]},cues,{size:32})
  function render(frame){
    const out=spawnSync(process.execPath,['src/cli.js','png','-',String(frame),'--isolate',id],{
      input:JSON.stringify(doc),maxBuffer:1024*1024})
    assert.equal(out.status,0,out.stderr.toString())
    return decode(out.stdout,doc.width,doc.height)
  }
  assert.ok(render(2).every(v=>v===0))
  const first=render(3)
  assert.deepEqual(first,render(8))
  assert.ok(first.subarray(0,150*480*4).every(v=>v===0))
  for(const y of [190,227]){
    const region=first.subarray(y*480*4,(y+22)*480*4)
    assert.ok(region.some((a,i)=>i%4===3 && a===255))
    assert.ok(region.some((a,i)=>i%4===3 && a>0 && a<255))
  }
  assert.ok(render(9).every(v=>v===0))
})

test('Prism imports numbered artwork, streams a standard ZIP with absolute labels and accepts it over stdin',async t=>{
  const {resolve,join}=await import('node:path')
  const {readFileSync}=await import('node:fs')
  const {blank,pixel,swatch}=await import('./artwork.js')
  const {openFrames}=await import('../src/frames.js')
  const dir=mkdtempSync(resolve('build/export-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const file=join(dir,'original.json')
  writeFileSync(file,JSON.stringify({...blank,frames:8,fps:24}))
  const colors=[[234,40,60],[23,142,81],[42,115,224]]
  for(const [i,color] of colors.entries()) writeFileSync(join(dir,'test'+(i+8)+'.png'),swatch(...color,255,64,64))
  function call(args,input){
    return spawnSync(process.execPath,[resolve('src/cli.js'),...args],{cwd:dir,input,maxBuffer:1024*1024,timeout:12000})
  }
  function ok(args,input){
    const out=call(args,input)
    assert.equal(out.status,0,out.stderr.toString())
    return out.stdout
  }
  const original=ok(['sequence',file,'test10.png','test8.png','test9.png','--start','2','--fps','12','--mode','bounce','--reverse'])
  const doc=JSON.parse(original)
  assert.deepEqual(doc.layers[0].playback,{fps:12,mode:'bounce',reverse:true,offset:0})
  const bytes=ok(['frames','-','1','6','--isolate','image1'],original)
  const {files,info}=openFrames(bytes)
  assert.deepEqual(info,{genesisFrames:1,width:64,height:64,fps:24,first:1,last:6})
  const expected=[[0,0,0,0],...[2,2,1,1,0].map(i=>[...colors[i],255])]
  for(const [n,f] of files.entries()) assert.deepEqual(pixel(PNG.sync.read(f.read()),32,32),expected[n])
  writeFileSync(join(dir,'frames.zip'),bytes)
  const verified=spawnSync('unzip',['-p','frames.zip','frame-00004.png'],{cwd:dir})
  if(verified.error?.code!=='ENOENT'){
    assert.equal(verified.status,0)
    assert.deepEqual(verified.stdout,files[3].read())
  }
  const again=ok(['sequence',file,'-'],bytes)
  assert.deepEqual(again,ok(['sequence',file,'frames.zip']))
  const frame=ok(['png','-','3','--isolate','image1'],again)
  assert.deepEqual(pixel(PNG.sync.read(frame),32,32),expected[3])
  assert.equal(JSON.parse(again).layers[0].sequence.length,6)
  assert.deepEqual(readFileSync(file),Buffer.from(JSON.stringify({...blank,frames:8,fps:24})))
  for(const [args,data] of [
    [['sequence',file,'test8.png','test10.png']],
    [['sequence',file,'-','--offset','6'],bytes],
    [['sequence',file,'frames.zip','--fps','1','--fps','2']],
    [['sequence',file,'-','--mode','outside'],bytes],
    [['sequence',file,'-'],bytes.subarray(0,-1)],
    [['frames',file,'1']], [['frames',file,'0','8']]
  ]){
    const out=call(args,data)
    assert.equal(out.status,1)
    assert.equal(out.stdout.length,0)
  }
})

test('variant PNG and APNG ZIP entries equal direct Prism renders for every version',async t=>{
  const {prepareTemplate}=await import('../src/template.js')
  const dir=mkdtempSync('build/native-variants-')
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const doc={genesis:1,title:'Plate',width:28,height:24,frames:3,fps:24,background:'#010203',
    layers:[{id:'dot',type:'ellipse',x:8,y:10,width:9,height:9,fill:'#abcdef',
      tracks:{x:[{frame:0,value:8},{frame:2,value:16}]}}]}
  const template={template:1,fields:[{key:'Dot',targets:[['dot','fill']]}]}
  const {brief:{base}}=await prepareTemplate(doc,template)
  const batch={base,variants:[{name:'A',values:{Dot:'#123456'}},{name:'B',values:{}}]}
  const paths=[doc,template,batch].map((data,i)=>{
    const file=dir+'/'+i+'.json'
    writeFileSync(file,JSON.stringify(data))
    return file
  })
  const cli=(...args)=>{
    const result=spawnSync(process.execPath,['src/cli.js',...args],{timeout:10000})
    assert.equal(result.status,0,result.stderr.toString())
    return result.stdout
  }
  for(const [mode,...frames] of [['png','1'],['apng','0','2']]){
    const zip=cli('variants',...paths,'--'+mode,...frames)
    let offset=0
    for(let i=1;i<=2;i++){
      const file=dir+'/selected.json'
      writeFileSync(file,cli('variants',...paths,'--pick',String(i)))
      const size=zip.readUInt32LE(offset+18)
      const start=offset+30+zip.readUInt16LE(offset+26)
      assert.equal(zip.toString('ascii',offset+30,start),'00'+i+'-'+batch.variants[i-1].name+'.'+mode)
      assert.deepEqual(zip.subarray(start,start+size),cli(mode,file,...frames))
      offset=start+size
    }
    assert.equal(zip.readUInt32LE(offset),0x02014b50)
  }
})

test('Prism proof command labels variants and rejects stale rows or invalid frames before output',async t=>{
  const {prepareTemplate}=await import('../src/template.js')
  const {proofGrid}=await import('../src/sheet.js')
  const {pixel,blank}=await import('./artwork.js')
  const dir=mkdtempSync('build/native-proof-')
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const doc={...blank,layers:[{id:'cover',type:'rect',x:32,y:32,width:64,height:64,fill:'#deafbe'}]}
  const template={template:1,fields:[{key:'Color',targets:[['cover','fill']]}]}
  const {brief:{base}}=await prepareTemplate(doc,template)
  const batch={base,variants:[{name:'One',values:{}},{name:'Two <&>',values:{Color:'#183d56'}}]}
  const files=[doc,template].map((obj,i)=>{
    const file=dir+'/'+i+'.json'
    writeFileSync(file,JSON.stringify(obj))
    return file
  })
  const cli=(input,...frames)=>spawnSync(process.execPath,['src/cli.js','variants',...files,'-','--proof',...frames],
    {input:JSON.stringify(input),timeout:10000,maxBuffer:8000000})
  const valid=cli(batch,'2')
  assert.equal(valid.status,0,valid.stderr.toString())
  const grid=proofGrid(doc,batch.variants.map(r=>r.name),2)
  const result=PNG.sync.read(valid.stdout)
  assert.deepEqual([result.width,result.height],[grid.width,grid.height])
  assert.deepEqual(grid.tiles.map(({x,y})=>pixel(result,x+80,y+80)),[[222,175,190,255],[24,61,86,255]])
  for(const bad of [cli({...batch,base:'stale'},'1'),cli(batch,'0','1'),cli(batch,'3'),cli(batch),cli(batch,'-1')]){
    assert.equal(bad.status,1)
    assert.equal(bad.stdout.length,0)
  }
})

import {recording} from './recording.js'
import {motion,normalizeWave} from '../src/local.js'
import {renderWave} from '../src/audio.js'

test('Prism WAV strips padded chunks across pipe boundaries and rejects invalid worker messages',()=>{
  const mono=recording({length:1})
  const config={channels:2,rate:44100,length:65539}
  const wave=recording({...config,meta:true})
  assert.deepEqual(normalizeWave(wave),recording(config))
  assert.deepEqual(normalizeWave(mono),mono)
  const size=Buffer.alloc(4)
  size.writeUInt32LE(mono.length)
  const msg=Buffer.concat([size,mono])
  const bad=Buffer.from(msg)
  bad.writeUInt16LE(3,24)
  for(const input of [size.subarray(0,1),msg.subarray(0,-1),Buffer.concat([msg,size]),bad,Buffer.alloc(4,255)]){
    const result=spawnSync('build/wave/omega-program',[],{input,timeout:10000})
    assert.ok(result.status===2 || result.status===7)
    assert.equal(result.stdout.length,0)
  }
})

test('CLI attaches, aligns, trims, mutes, restores and removes a recording with lossless source export',t=>{
  const dir=mkdtempSync('build/audio-cli-')
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const clip=dir+'/clip.wav',file=dir+'/edit.json'
  writeFileSync(clip,recording({meta:true}))
  const run=(...args)=>spawnSync(process.execPath,['src/cli.js',...args],{timeout:10000})
  const ok=(...args)=>{
    const result=run(...args)
    assert.equal(result.status,0,result.stderr.toString())
    return result.stdout
  }
  const project=ok('audio','samples/phase.genesis.json',clip,'--offset','180','--gain','80','--extend')
  writeFileSync(file,project)
  const doc=JSON.parse(project)
  assert.equal(doc.frames,210)
  assert.equal(doc.audio.gain,80)
  assert.deepEqual(ok('wav',file,'--source'),recording())
  assert.deepEqual(ok('wav',file,'170','199'),Buffer.from(renderWave(doc,motion(),170,199)))
  assert.deepEqual(ok('wav',file),Buffer.from(renderWave(doc,motion())))
  const request=JSON.parse(ok('audio',file,'--brief'))
  const reply=dir+'/reply.json'
  writeFileSync(reply,JSON.stringify({base:request.reply.base,mix:{gain:80,fadeInMs:300,fadeOutMs:655}}))
  const faded=ok('audio',file,'--fade-in','300','--fade-out','655')
  assert.deepEqual(JSON.parse(ok('audio',file,'--mix',reply)),JSON.parse(faded))
  writeFileSync(file,faded)
  assert.deepEqual(ok('wav',file,'180','209'),Buffer.from(renderWave(JSON.parse(faded),motion(),180,209)))
  assert.deepEqual(ok('wav',file,'--source'),recording())
  for(const args of [['--mix',reply],['--fade-in','1','--fade-in','2'],['--fade-out','-5'],['--fade-out','1.5']])
    assert.equal(run('audio',file,...args).status,1)
  writeFileSync(file,ok('audio',file,'--offset','-3','--mute'))
  assert.ok(ok('wav',file).subarray(44).every(b=>!b))
  assert.deepEqual(ok('wav',file,'--source'),recording())
  writeFileSync(file,ok('audio',file,'--unmute'))
  assert.ok(ok('wav',file).subarray(44).some(b=>b))
  for(const args of [['audio',file,'--mute','--unmute'],['audio',file,'--gain','201'],['wav',file,'10'],['wav',file,'--source','10']]){
    const result=run(...args)
    assert.equal(result.status,1)
    assert.equal(result.stdout.length,0)
  }
  assert.equal(JSON.parse(ok('audio',file,'--remove')).audio,undefined)
})

test('invalid sizes terminate before requesting a payload or EOF',async()=>{
  const {spawn}=await import('node:child_process')
  for(const [worker,header] of [
    ['wave',[255,255,255,255]],['wave',[45,0,0,0]],
    ['png',[0,0,0,0,255,255,255,255]],['png',[1,16,1,0]]
  ]){
    const child=spawn('build/'+worker+'/omega-program',[],{timeout:3000})
    const chunks=[]
    child.stdout.on('data',part=>chunks.push(part))
    const done=new Promise((resolve,reject)=>{
      child.once('error',reject)
      child.once('close',(code,signal)=>resolve({code,signal}))
    })
    // Keep the pipe open. An eager read would block until the timeout.
    child.stdin.write(Buffer.from(header))
    assert.deepEqual(await done,{code:2,signal:null})
    assert.equal(chunks.length,0)
  }
})

test('Prism JPEG import normalizes all eight orientations and strips private metadata',async()=>{
  const {jpeg,oriented}=await import('./photos.js')
  const {normalizeStill}=await import('../src/local.js')
  const {readPng}=await import('../src/assets.js')
  const {pixel}=await import('./artwork.js')
  const ref=PNG.sync.read(normalizeStill(jpeg('quadrants')))
  for(const [i,[x,y]] of [[2,2],[30,4],[3,12],[25,13]].entries()){
    assert.deepEqual(pixel(ref,x,y).map(channel=>channel>128?1:0),[[1,0,0,1],[0,1,0,1],[0,0,1,1],[1,1,0,1]][i])
  }
  for(let tag=1;tag<=8;tag++){
    const bytes=normalizeStill(oriented(tag))
    readPng(bytes,true)
    assert.ok(!bytes.includes('Exif') && !bytes.includes('private comment'))
    const png=PNG.sync.read(bytes)
    assert.deepEqual([png.width,png.height],tag>4?[16,32]:[32,16])
    for(let y=0;y<16;y++) for(let x=0;x<32;x++){
      const [u,v]=[[x,y],[31-x,y],[31-x,15-y],[x,15-y],[y,x],[15-y,x],[15-y,31-x],[y,31-x]][tag-1]
      assert.deepEqual(pixel(png,u,v),pixel(ref,x,y))
    }
  }
  const gray=decode(normalizeStill(jpeg('gray')),27,17)
  for(let i=0;i<gray.length;i+=4) assert.deepEqual([...gray.subarray(i,i+4)],[gray[i],gray[i],gray[i],255])
  decode(normalizeStill(jpeg('progressive')),37,19)
  const bytes=oriented(6),header=Buffer.from([0,0,3,0,0,0,0,0])
  header.writeUInt32LE(bytes.length,4)
  for(const invalid of [Buffer.alloc(bytes.length),bytes.subarray(0,-1),Buffer.concat([bytes,Buffer.of(0)])]){
    const bad=run(Buffer.concat([header,invalid]))
    assert.equal(bad.status,invalid.length===bytes.length?8:2)
    assert.equal(bad.stdout.length,0)
  }
})

test('CLI replaces an animated masked still with a rotated JPEG without changing its placement',async t=>{
  const {blank}=await import('./artwork.js')
  const {oriented}=await import('./photos.js')
  const cli=(doc,file,...args)=>spawnSync(process.execPath,['src/cli.js','import','-',file,...args],{input:JSON.stringify(doc),timeout:15000})
  const dir=mkdtempSync('build/photo-')
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const first=cli(blank,'build/fixtures/progressive.jpg')
  assert.equal(first.status,0,first.stderr.toString())
  const doc=JSON.parse(first.stdout)
  Object.assign(doc.layers[0],{fit:'cover',mask:{points:[[-5,-5],[5,-5],[5,5]]},tracks:{x:[{frame:0,value:5},{frame:2,value:44}]}})
  const file=dir+'/private.bin'
  writeFileSync(file,oriented(6))
  const next=cli(doc,file,'image1')
  assert.equal(next.status,0,next.stderr.toString())
  const revised=JSON.parse(next.stdout)
  assert.deepEqual(revised.layers,[{...doc.layers[0],asset:'img2'}])
  assert.deepEqual(Object.keys(revised.assets),['img2'])
  decode(Buffer.from(revised.assets.img2,'base64'),16,32)
  writeFileSync(file,oriented(6).subarray(0,-1))
  const bad=cli(doc,file,'image1')
  assert.equal(bad.status,1)
  assert.equal(bad.stdout.length,0)
})
