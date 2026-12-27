import {test} from 'node:test'
import assert from 'node:assert/strict'
import {PNG} from 'pngjs'
import {spawnSync} from 'node:child_process'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {validate} from '../src/document.js'
import {prepareTemplate,fieldChoices,reviewBatch,variantName} from '../src/template.js'
import {storedArchive} from '../src/frames.js'

const png=value=>PNG.sync.write({width:1,height:1,data:Buffer.from([255,value,32,255])}).toString('base64')
const gradient={type:'linear',line:[-3,0,3,0],stops:[{at:0,color:'#abcdef'},{at:1,color:'#050505'}]}
const title={id:'sensitive',type:'text',text:'One\nTwo',x:10,y:10,size:18,fill:'#abcdef'}
const doc=validate({genesis:1,title:'Classified',width:40,height:30,frames:9,fps:3,background:'#f0f0f0',
  assets:{img1:png(3)},layers:[
    title,{...title,id:'mirror',fill:gradient,tracks:{fillLine:[{frame:5,value:[-3,0,2,0]}]}},
    {type:'image',id:'private',asset:'img1',x:12,y:11,width:10,height:20,fit:'cover'},
    {...title,id:'fixed',locked:true},{...title,id:'away',hidden:true},
    {...title,id:'member'},{id:'parent',type:'group',pivot:[10,10],x:12,y:12,members:['member'],locked:true}
  ]})
const fields=[
  {key:'Words',limit:12,targets:[['sensitive','text'],['mirror','text']]},
  {key:'Ink',targets:[['sensitive','fill'],['mirror','fill:0']]},
  {key:'Art',targets:[['private','image']]}
]
const template={template:1,images:{Orange:png(112),Green:png(224)},fields}
const row={name:'../orange',values:{Words:'New\nType',Ink:'#ff0000',Art:'Orange'}}
const prepared=await prepareTemplate(doc,template)
const {base}=prepared.brief
const batch={base,variants:[row,{name:'Default',values:{}}]}

test('template brief excludes layer names, artwork and local mappings',async()=>{
  const data=JSON.stringify(prepared.brief)
  for(const hidden of ['sensitive','Classified','mirror','private','img1',png(112),'targets','tracks'])
    assert.ok(!data.includes(hidden))
  assert.deepEqual(prepared.brief.fields[2],{key:'Art',type:'image',choices:['Green','Orange']})
  assert.deepEqual(prepared.brief.fields[0],{key:'Words',type:'text',value:'One\nTwo',lines:2,limit:12})
  reviewBatch(prepared,prepared.brief.example)
  const reordered=await prepareTemplate(doc,{fields,images:template.images,template:1})
  assert.equal(reordered.brief.base,base)
  for(const changed of [await prepareTemplate({...doc,title:'Later'},template),
    await prepareTemplate(doc,{...template,images:{...template.images,Orange:png(0)}})])
    assert.throws(()=>reviewBatch(changed,batch),/Stale/)
})

test('template links solid colors, gradient stops and text while preserving keys and image placement',()=>{
  const original=structuredClone(doc)
  const [one,two]=reviewBatch(prepared,batch)
  assert.equal(one.filename,'001-orange')
  assert.equal(variantName({name:'東京'},1),'002-variant')
  assert.deepEqual(doc,original)
  assert.deepEqual(two.doc,doc)
  assert.deepEqual(one.doc.layers[0],{...title,text:'New\nType',fill:'#ff0000'})
  const mirror=one.doc.layers[1]
  assert.equal(mirror.text,'New\nType')
  assert.deepEqual(mirror.fill.stops.map(s=>s.color),['#ff0000','#050505'])
  assert.deepEqual(mirror.tracks,doc.layers[1].tracks)
  assert.deepEqual(one.doc.layers[2],{...doc.layers[2],asset:'img2'})
  assert.deepEqual(one.doc.assets,{img2:png(112)})
  assert.deepEqual(one.doc.layers.slice(3),doc.layers.slice(3))
})

test('template rejects unavailable targets, ambiguous mappings, bad limits and invalid libraries',async()=>{
  const choices=fieldChoices(doc)
  for(const id of ['member','fixed','away','parent']) assert.ok(!choices.some(c=>c.id===id))
  const clip={...doc.layers[2],sequence:['img1','img1'],playback:{fps:2,mode:'hold'}}
  assert.deepEqual(fieldChoices(validate({...doc,layers:[clip]})),[])
  for(const targets of [[['sensitive','text'],['mirror','fill']],[['mirror','fill:0'],['mirror','fill:1']],
    [['private','asset']],[['member','fill']],[['away','text']],[['fixed','fill']],[['mirror','x']],
    [['mirror','text'],['mirror','text']],[['missing','text']]])
    await assert.rejects(prepareTemplate(doc,{template:1,fields:[{key:'Bad',targets}]}))
  for(const bad of [{template:2},{fields:[]},{extra:1},{fields:[{...fields[0],limit:6}]},
    {fields:[...fields,{...fields[1],key:'New'}]},{fields:[{...fields[1],key:'Ink',limit:1}]},
    {fields:[{...fields[0],key:'Art'},fields[2]]},{images:{}},{images:{url:'https://example.com'}},
    {images:{'../path':png(55)}},{fields:[{...fields[0],key:'__proto__'}]}])
    await assert.rejects(prepareTemplate(doc,{...template,...bad}))
})

test('variants validate every row, restricting input to text, swatches and supplied labels',()=>{
  for(const values of [{Words:'One'},{Words:'1\n2\n3'},{Words:'Hello\nBeautiful'},{Words:'a\n\u0000'},
    {Words:'a\n\ud800'},{Words:7},{Art:'img1'},{Art:png(3)},{Art:'../image.png'},{Ink:'#fff'},{Ink:[]},
    {Words:'ok\nnow',opacity:0},{ops:[]},JSON.parse('{"__proto__":"a"}')])
    assert.throws(()=>reviewBatch(prepared,{base,variants:[row,{name:'B',values}]}),/Variant 2/)
  for(const variants of [[],[row,row],[{...row,extra:0}],[{name:' ',values:{}}],Array(33).fill(row)])
    assert.throws(()=>reviewBatch(prepared,{base,variants}))
  assert.throws(()=>reviewBatch(prepared,{...batch,ops:[]}))
})

test('variant CLI validates before writing ZIP, accepts stdin once and extracts one project',t=>{
  const dir=mkdtempSync('build/template-')
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const [a,b]=[doc,template].map((data,i)=>{
    const file=dir+'/'+i+'.json'
    writeFileSync(file,JSON.stringify(data))
    return file
  })
  const call=(args,input=batch)=>spawnSync(process.execPath,['src/cli.js',...args],{input:JSON.stringify(input),timeout:8000})
  assert.deepEqual(JSON.parse(call(['template',a,b]).stdout),prepared.brief)
  const args=['variants',a,b,'-']
  const zip=call(args)
  assert.equal(zip.status,0,zip.stderr.toString())
  assert.ok(zip.stdout.includes('001-orange.genesis.json'))
  assert.ok(zip.stdout.includes('002-Default.genesis.json'))
  assert.deepEqual(JSON.parse(call([...args,'--pick','2']).stdout),doc)
  for(const extra of [['--pick','0'],['--pick','3'],['--png','9'],['--apng','1','0'],['--png','3','--pick','1']])
    assert.equal(call([...args,...extra]).status,1)
  const invalid=call(args,{base,variants:[row,{name:'Bad',values:{Art:'Other'}}]})
  assert.equal(invalid.status,1)
  assert.equal(invalid.stdout.length,0)
  assert.match(call(['variants','-',b,'-']).stderr.toString(),/stdin/)
})
test('stored ZIP entries reject unsafe names before emitting data',async()=>{
  const zip=storedArchive(1,async()=>['../file',new Uint8Array(0)])
  await assert.rejects(zip.next(),/entry name/)
})
