// A scoped camera move over a JPEG made from the Afterglow illustration.
// Run node samples/afterglow.js first. FFmpeg is used only to make the JPEG.
import {execFileSync} from 'node:child_process'
import {writeFileSync} from 'node:fs'
import {brief,edit,placeImage,propose} from '../src/document.js'
import {normalizeStill} from '../src/local.js'

const frame=execFileSync(process.execPath,['src/cli.js','png','build/Afterglow.genesis.json','22'])
const jpg=execFileSync('ffmpeg',['-v','error','-i','pipe:0','-frames:v','1','-q:v','2','-f','mjpeg','pipe:1'],{input:frame})
writeFileSync('build/Ridge.jpg',jpg)
const ink='#231b35',paper='#f9f2de',red='#d84430'
const layers=[]
const text=(id,x,y,size,text,extra={})=>layers.push({id,type:'text',x,y,size,text,fill:ink,font:'mono',...extra})
const rect=(id,x,y,width,height,fill=ink)=>layers.push({id,type:'rect',x,y,width,height,fill})
rect('topRule',245,94,374,1.6)
rect('baseRule',245,491,374,1.6)
text('series',58,75,15,'ALPINE  /  JOURNAL',{weight:700,spacing:1})
text('number',432,75,15,'07',{align:'right',weight:700})
text('title',51,248,127,'Last\nlight',{font:'serif',lineHeight:.86,spacing:-5})
text('location',60,433,18,'A walk along the ridge',{font:'sans',spacing:.3})
text('folio',59,529,13,'46° 31′ N    12° 03′ E',{spacing:.6})
text('time',432,529,13,'20:16',{align:'right',fill:red,weight:700})
for(const [i,x] of [62,87,112].entries()) layers.push({
  type:'path',id:'peak'+i,x,y:139,fill:red,closed:true,points:[[0,0],[14,-22],[28,0]]})
const master=placeImage({genesis:1,title:'Last light',width:960,height:600,background:paper,fps:24,frames:120,layers},
  normalizeStill(jpg).toString('base64'))
const id='image1'
const doc=edit(master,[{op:'set',id,values:{
  name:'Ridgeline',width:410,height:512,x:691,y:300,fit:'cover',
  mask:{points:[[-205,256],[-205,-51,0,0,0,-113.22],[0,-256,-113.22,0,113.22,0],[205,-51,0,-113.22,0,0],[205,256]]}
}}])
const info=await brief(doc,id)
const ops=[]
for(const [property,values] of Object.entries({cropX:[13,56,85,13],cropY:[35,36,39,35],cropZoom:[1.45,1,1.8,1.45]}))
  for(const [i,frame] of [0,48,84,119].entries()) ops.push({op:'key',id,property,frame,value:values[i],ease:'smooth'})
const reply={base:info.base,ops}
const save=(name,obj)=>writeFileSync('build/'+name+'.json',JSON.stringify(obj,null,2)+'\n')
save('Ridge.genesis',doc)
save('Ridge.brief',info)
save('Ridge.proposal',reply)
save('Last-Light.genesis',await propose(doc,reply,id))
