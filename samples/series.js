// Render three of the bundled scenes as a private library of interchangeable
// illustrations. Only their short labels appear in the model brief.
import {existsSync,mkdirSync,writeFileSync} from 'node:fs'
import {load,motion,raster,prism} from '../src/local.js'
import {validate} from '../src/document.js'
import {prepareTemplate,reviewBatch} from '../src/template.js'
import {svg} from '../src/render.js'

mkdirSync('build',{recursive:true})
const sample=motion()
const images={}
for(const [key,name] of Object.entries({Alpine:'Afterglow',Garden:'Stillwater',Ocean:'Vesper'})){
  const file=name+'.genesis.json'
  const scene=validate(load((existsSync('build/'+file)?'build/':'samples/')+file))
  images[key]=prism(await raster(svg(scene,48,sample),{mode:'width',value:1000})).toString('base64')
}
const layers=[],ink='#151322',paper='#fff9ec',accent='#ffbd84'
const master={genesis:1,title:'Field Notes',width:720,height:960,frames:73,fps:24,
  background:paper,assets:{img1:images.Alpine},layers}
const rect=(id,x,y,width,height,fill,extra={})=>layers.push({type:'rect',id,x,y,width,height,fill,...extra})
const label=(id,x,y,text,size,extra={})=>layers.push({type:'text',id,x,y,text,size,fill:ink,font:'mono',...extra})
const keys=(...list)=>list.map(([frame,value,ease='smooth'])=>({frame,value,ease}))
const spin={rotation:keys([0,0,'linear'],[72,90])}
rect('stock',360,480,720,960,accent)
layers.push({type:'image',id:'artwork',asset:'img1',x:360,y:382,width:720,height:580,fit:'cover',
  tracks:{scale:keys([0,1],[36,1.085],[72,1])}})
layers.push({id:'window',type:'group',members:['artwork'],x:360,y:382,pivot:[360,382],
  mask:{points:[[-360,-290],[360,-290],[360,290],[-360,290]]}})
rect('masthead',360,46,720,92,ink)
layers.push({id:'emblem',type:'ellipse',x:62,y:46,width:50,height:17,copies:8,turn:22.5,
  fill:'none',stroke:accent,strokeWidth:1.7,tracks:spin})
label('series',110,55,'FIELD NOTES',25,{font:'sans',weight:700,spacing:4.5,fill:paper})
label('volume',678,53,'ISSUE 00',20,{align:'right',spacing:2,fill:accent})
rect('strip',360,676,720,8,{type:'linear',line:[-360,0,360,0],stops:[
  {at:0,color:accent},{at:.5,color:paper},{at:1,color:accent}]},{
  tracks:{fillLine:keys([0,[-1050,0,-330,0]],[36,[-360,0,360,0]],[72,[330,0,1050,0]])}})
label('heading',34,805,'Dusk',128,{font:'serif',spacing:-5,
  tracks:{y:keys([0,809],[36,798],[72,809])}})
rect('rule',360,841,642,2,ink)
label('caption',40,905,'A journal of the wild',23,{font:'sans'})
label('date',680,905,'00 / 26',21,{align:'right',spacing:1})
layers.push({type:'ellipse',id:'seal',x:609,y:670,width:146,height:146,fill:ink,stroke:accent,strokeWidth:3})
for(let i=0;i<4;i++){
  const a=i*Math.PI/2
  layers.push({type:'ellipse',id:'petal'+i,x:609+30*Math.cos(a),y:670+30*Math.sin(a),
    width:55,height:23,rotation:45+90*i,fill:accent})
}
layers.push({id:'rosette',type:'group',members:['petal0','petal1','petal2','petal3'],
  x:609,y:670,pivot:[609,670],tracks:spin})
const copy=(key,id,limit)=>({key,targets:[[id,'text']],limit})
const template={template:1,fields:[
  copy('Title','heading',9),copy('Subtitle','caption',36),copy('Issue','volume',12),copy('Month','date',10),
  {key:'Paper',targets:[['stock','fill'],['emblem','stroke'],['volume','fill'],['strip','fill:0'],['strip','fill:2'],
    ['seal','stroke'],...[0,1,2,3].map(i=>['petal'+i,'fill'])]},
  {key:'Cover',targets:[['artwork','image']]}
],images}
const {brief}=await prepareTemplate(validate(master),template)
const batch={base:brief.base,variants:[
  {name:'Ridge',values:{Title:'Ridge',Subtitle:'Last light on the high pass',Issue:'ISSUE 01',Month:'06 / 26',Cover:'Alpine',Paper:'#ffbb85'}},
  {name:'Drift',values:{Title:'Drift',Subtitle:'Life beneath the lily pads',Issue:'ISSUE 02',Month:'07 / 26',Cover:'Garden',Paper:'#b6ebc2'}},
  {name:'Beyond',values:{Title:'Beyond',Subtitle:'A doorway in the deep',Issue:'ISSUE 03',Month:'08 / 26',Cover:'Ocean',Paper:'#d4baff'}}
]}
reviewBatch({doc:master,template,brief},batch)
const save=(name,data)=>writeFileSync('build/'+name+'.json',JSON.stringify(data,null,2)+'\n')
save('Field-Notes.genesis',master)
save('Series.template',template)
save('Series.brief',brief)
save('Series.variants',batch)

// An intentionally overlong line still fits the nine-character limit.
// Review the first title in the browser proof, then try the original batch.
const wide=structuredClone(batch)
wide.variants[0].values.Title='MOUNTAINS'
reviewBatch({doc:master,template,brief},wide)
save('Wide-title.variants',wide)
