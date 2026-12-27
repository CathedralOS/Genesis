import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {blank,swatch} from './artwork.js'
import {validate} from '../src/document.js'
import {prepareTemplate,reviewBatch} from '../src/template.js'
import {batchCsv,displayCell,readCell,parseBatch,parseTable,importTable,pasteCells,rowsToBatch,tableRows} from '../src/table.js'

const label={id:'local',type:'text',text:'Master',x:8,y:15,fill:'#445566',size:12}
const art=swatch(24,43,81).toString('base64')
const doc=validate({...blank,title:'Private',assets:{img1:art},layers:[label,{...label,id:'lines',text:'Line 1\nLine 2'},
  {id:'photo',type:'image',asset:'img1',width:10,height:6,x:4,y:20}]})
const template={template:1,fields:[
  {key:'Title',targets:[['local','text']]},
  {key:'Copy',targets:[['lines','text']]},
  {key:'Tint',targets:[['lines','fill']]},
  {key:'Cover',targets:[['photo','image']]}
],images:{Garden:swatch(24,220,11).toString('base64')}}
const prepared=await prepareTemplate(doc,template)
const {brief}=prepared
const {base}=brief
const batch={base,variants:[
  {name:'A, "new" poster',values:{Title:'Été',Copy:'Hello, "friend"\n你好',Tint:'#556677',Cover:'Garden'}},
  {name:'02',values:{Title:''}},
  {name:'3',values:{}}
]}

test('CSV round trips UTF-8, commas, literal quotes, empty overrides and multiline text without exposing artwork',()=>{
  const text=batchCsv(prepared,batch)
  assert.ok(text.startsWith('\ufeff"Variant name"'))
  assert.ok(text.includes('"A, ""new"" poster"'))
  assert.ok(text.endsWith('\r\n'))
  assert.ok(!['local','Private','Master','img1',art,template.images.Garden].some(value=>text.includes(value)))
  for(const source of [text,text.slice(1),text.replaceAll('\r\n','\n'),text.replaceAll('\n你好','\r\n你好')]){
    const decoded=parseBatch(brief,source)
    assert.deepEqual(decoded,batch)
    const rows=reviewBatch(prepared,decoded)
    assert.equal(rows[1].doc.layers[0].text,'')
    assert.equal(rows[2].doc.layers[0].text,'Master')
  }
  assert.deepEqual(rowsToBatch(brief,tableRows(brief,batch.variants)),batch)
})

test('every CSV row has to match the current master, even after sorting and rearranging columns',()=>{
  const header='Genesis base\tTint\tVariant name\tTitle\n'
  const data=header+'g1:'+base+'\t#010203\tTwo\tBird\ng1:'+base+'\t\tOne\t'
  assert.deepEqual(parseBatch(brief,data),{base,variants:[
    {name:'Two',values:{Title:'Bird',Tint:'#010203'}},{name:'One',values:{}}
  ]})
  for(const manual of [true,false]){
    assert.throws(()=>importTable(brief,data.replace('g1:'+base+'\t\t','g1:wrong\t\t'),{manual}),/Stale variants in row 3/)
    assert.throws(()=>importTable(brief,data.replace('Tint','Title'),{manual}),/once/)
    assert.throws(()=>importTable(brief,data.replace('Title','ops'),{manual}),/Unknown table column/)
    assert.throws(()=>importTable(brief,data.replace('Variant name','Copy'),{manual}),/Variant name/)
  }
  const external='Title,Variant name\nFriday,A\n,Weekend'
  assert.throws(()=>parseBatch(brief,external),/Missing Genesis base/)
  const staged=importTable(brief,external,{manual:true})
  assert.equal(staged.bound,false)
  assert.deepEqual(rowsToBatch(brief,staged.rows).variants,[{name:'A',values:{Title:'Friday'}},{name:'Weekend',values:{}}])
})

test('the CSV export guards formula-like values and keeps literal backslashes reversible',()=>{
  const strings=['=1+1','+10','-20','@SUM(A1)','\\','\\A','\\\\','\\=2',' \n=1','\ufeff+test','＝1',' \u2060@name','0001','Quoté, "oui"']
  for(const text of strings) assert.equal(readCell(displayCell(text)),text)
  const variants=strings.filter(s=>!s.includes('\n')).map(name=>({name,values:{Title:name}}))
  const csv=batchCsv(prepared,{base,variants})
  const [, ...encoded]=parseTable(csv)
  for(const [name,title] of encoded){
    assert.doesNotMatch(name,/^[\s\p{Cf}]*[=+@\-＝＋＠－]/u)
    assert.equal(name,title)
  }
  assert.deepEqual(parseBatch(brief,csv),{base,variants})
  const multi={base,variants:[{name:'One',values:{Copy:' \n=1'}}]}
  assert.equal(parseTable(batchCsv(prepared,multi))[1][2],'\\ \n=1')
})

test('table parsing rejects malformed CSV and oversized rows before mapping fields',()=>{
  for(const bad of ['','x,y\nno','"unfinished','"x"x','a"b','a\tb\n1\t2\t3','a,\n\n','a\x00',
    'a'.repeat(1025),'"'+'""'.repeat(1025)+'"','x'.repeat(4*1024*1024+1),
    Array(67).fill('x').join(','),Array(34).fill('x').join('\n')])
    assert.throws(()=>parseTable(bad))
  assert.deepEqual(parseTable('a,b,c\r1,"2\r3",\r'),[['a','b','c'],['1','2\n3','']])
  assert.deepEqual(parseTable('""\t""\t""'),[['','','']])
})

test('rectangular paste extends a draft and leaves unrelated rows and failed pastes unchanged',()=>{
  const original=tableRows(brief,batch.variants),snapshot=structuredClone(original)
  const next=pasteCells(original,2,0,'Test\tHi\nMore\t"Second, choice"')
  assert.deepEqual(next.slice(0,2),snapshot.slice(0,2))
  assert.deepEqual(next.slice(2),[['Test','Hi','','',''],['More','Second, choice','','','']])
  const edits=pasteCells(next,3,2,'"Line 1\nLine 2"\t#113355\tGarden')
  assert.equal(reviewBatch(prepared,rowsToBatch(brief,edits)).length,4)
  for(const [r,c,text] of [[0,4,'one\ttwo'],[0,0,Array(33).fill('one').join('\n')],[2,2,'bad\nrow\textra']])
    assert.throws(()=>pasteCells(original,r,c,text))
  assert.deepEqual(original,snapshot)
})

test('variant table CLI emits a starter, converts stdin both ways, and validates the entire set before output',t=>{
  const dir=mkdtempSync('build/table-')
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const files=[doc,template].map((value,i)=>{
    const path=dir+'/'+i+'.json'
    writeFileSync(path,JSON.stringify(value))
    return path
  })
  const cli=(command,input,...args)=>spawnSync(process.execPath,['src/cli.js',command,...files,...args],{input,timeout:8000})
  const starter=cli('template',null,'--csv')
  assert.deepEqual(parseBatch(brief,starter.stdout.toString()),{base,variants:[{name:'Variant 1',values:{}}]})
  const csv=cli('variants',JSON.stringify(batch),'-','--csv')
  assert.equal(csv.stdout.toString(),batchCsv(prepared,batch))
  const json=cli('variants',csv.stdout,'-','--json')
  assert.deepEqual(JSON.parse(json.stdout),batch)
  assert.deepEqual(cli('variants',csv.stdout,'-').stdout,cli('variants',json.stdout,'-').stdout)
  const bad=csv.stdout.toString().replace('Garden','NoMatch')
  for(const result of [cli('template',null,'--unknown'),cli('variants',bad,'-','--pick','2'),cli('variants',bad,'-','--json'),
    cli('variants',Buffer.from([0xff]),'-','--csv'),cli('variants',csv.stdout,'-','--csv','0')]){
    assert.equal(result.status,1)
    assert.equal(result.stdout.length,0)
  }
})
