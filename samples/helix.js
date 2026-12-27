// From the project root, render samples/helix.py first or use the packaged Vanes.zip.
import {existsSync,readFileSync,writeFileSync,createWriteStream,mkdirSync} from 'node:fs'
import {pipeline} from 'node:stream/promises'
import {normalizePng} from '../src/local.js'
import {frameArchive} from '../src/frames.js'
import {placeSequence,readSequence} from '../src/sequence.js'
import {brief,propose,placeImage} from '../src/document.js'

mkdirSync('build',{recursive:true})
const source='build/Vanes.zip'
const file=i=>'build/helix/vane-'+String(i).padStart(4,'0')+'.png'
if(existsSync(file(0))){
  const image=i=>normalizePng(readFileSync(file(i)))
  await pipeline(frameArchive({width:392,height:392,fps:15},0,29,image),createWriteStream(source))
}else if(existsSync('samples/Vanes.zip')){
  writeFileSync(source,readFileSync('samples/Vanes.zip'))
}
const zip=readFileSync(source)
const clip=await readSequence([{name:'Vanes.zip',size:zip.length,read:()=>zip}],bytes=>bytes)
const layers=[]
const ink='#111122',light='#f0eeff',dim='#b6b6d9',lime='#d4ff70'
const doc={genesis:1,title:'Helix',width:1120,height:700,fps:30,frames:121,background:ink,layers}
const keys=(...list)=>list.map(([frame,value,ease='smooth'])=>({frame,value,ease}))
const rect=(id,x,y,width,height,fill,opts={})=>layers.push({id,type:'rect',x,y,width,height,fill,...opts})
const label=(id,x,y,text,size,fill=light,opts={})=>layers.push({id,type:'text',x,y,size,text,fill,font:'mono',...opts})
const disc=(id,x,y,r,fill,opts={})=>layers.push({id,type:'ellipse',x,y,width:2*r,height:2*r,fill,...opts})
rect('dusk',560,350,1120,700,{type:'radial',line:[242,20,884,20],stops:[
  {at:0,color:'#433586'},{at:.57,color:'#211d49'},{at:1,color:'#0d0e18'}]})
for(const [i,r] of [194,251,308].entries())
  disc('arc'+i,764,350,r,'none',{stroke:'#9691ed',strokeWidth:1.1,opacity:.31})
for(let i=0;i<72;i++){
  const theta=2*Math.PI*i/72
  const strong=i%6===0
  rect('tick'+i,764+308*Math.cos(theta),350+308*Math.sin(theta),strong?16:6,1.5,strong?light:dim,
    {rotation:theta*180/Math.PI,opacity:strong?.78:.45})
}
disc('needle',1072,350,7,lime,{
  tracks:Object.fromEntries(['x','y'].map((p,j)=>[p,keys(...Array.from({length:49},(_,n)=>{
    const f=Math.round(n*120/48),t=(f%120)*Math.PI/60
    return [f,(j?350:764)+308*(j?Math.sin(t):Math.cos(t)),'linear']
  }))]))})
for(let i=0;i<6;i++)rect('mark'+i,61+i*7,65,3.5,25,lime,{rotation:19})
label('gallery',124,71,'KINETIC STUDIES',16,light,{weight:700,spacing:2.8})
label('catalog',56,240,'OBJECT   /   01',16,lime,{spacing:2.5})
label('name',42,386,'Helix',158,light,{font:'sans',weight:700,spacing:-10})
rect('line',235,438,355,1,'#616178')
label('details',56,483,'Polished aluminium',24,light,{font:'sans'})
label('edition',56,519,'25 vanes on a single axis',18,dim,{font:'sans'})
label('number',56,646,'01   —   03',16,light,{spacing:1.2})
rect('rail',303,640,210,2,'#4a4864')
rect('progress',224,640,52,3,lime,{tracks:{x:keys([0,224],[60,382],[120,224])}})
const plate=placeImage(doc,clip.frames[0])
Object.assign(plate.layers.at(-1),{name:'Vanes',x:764,y:350,width:652,height:652})
const {doc:full,id}=placeSequence(plate,clip,{replace:'image1'})
const request=await brief(full,id)
const reply={base:request.base,ops:[
  {op:'set',id,values:{playback:{fps:29,mode:'bounce',reverse:true,offset:3}}},
  ...[[0,1],[60,1.12],[120,1]].map(([frame,value])=>({op:'key',id,property:'scale',frame,value,ease:'smooth'}))
]}
const save=(name,value)=>writeFileSync('build/'+name+'.json',JSON.stringify(value,null,2)+'\n')
save('Plate.genesis',plate)
save('Helix.genesis',full)
save('Helix.brief',request)
save('Return.proposal',reply)
save('Return.genesis',await propose(full,reply,id))
