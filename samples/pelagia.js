// Rebuild the editable Pelagia poster with node samples/pelagia.js.
// All positions are authored as ordinary Genesis keys, including both ends
// of the loop. The sample needs no script at playback time.
import {fileURLToPath} from 'node:url'
import {writeFileSync} from 'node:fs'
import {validate,brief,propose} from '../src/document.js'
const layers=[]
const add=(id,type,values)=>layers.push({id,type,...values})
const ink='#071534',ice='#8ceeff',peach='#ffccab',cream='#fff1db',rose='#ff78ac'
const tau=Math.PI*2
const r=n=>Math.round(100*n)/100
const point=(...n)=>n.map(r)
const times=Array.from({length:17},(_,i)=>i*6)
function keys(f,ease='linear'){
  return times.map(frame=>({frame,value:f(frame/96),ease}))
}
function text(id,x,y,value,size,fill,extra={}){
  add(id,'text',{x,y,text:value,size,fill,...extra})
}
function dot(id,x,y,size,fill,extra={}){
  add(id,'ellipse',{x,y,width:size,height:size,fill,...extra})
}
const drift=t=>Math.cos(2*tau*t)
const body={
  x:keys(t=>r(744+14*Math.sin(tau*t))),
  y:keys(t=>r(259+21*Math.cos(2*tau*t-0.58)))
}
const path=(id,name,points,attributes,tracks={})=>add(id,'path',{
  name,x:744,y:259,fill:'none',points,...attributes,tracks:{...body,...tracks}
})
const fixed={locked:true}
dot('halo',748,356,614,'#0d2250',fixed)
dot('orbit',748,356,660,'none',{stroke:'#284376',strokeWidth:1,...fixed})
for(let i=0;i<38;i++){
  const x=460+((i*157)%607),y=20+(i*223)%675
  const tracks={y:keys(t=>r(y+12*Math.sin(tau*t+i))),opacity:keys(t=>r(0.52+0.36*Math.cos(tau*t+i)))}
  dot('light'+i,x,y,2+i%5,i%3?ice:peach,{tracks})
}
for(const [i,x,y] of [[1,528,134],[2,960,398],[3,855,584],[4,498,495],[5,929,80]]){
  add('spark'+i,'ellipse',{x,y,width:i%2?23:17,height:3.5,copies:2,turn:90,fill:cream,
    tracks:{scale:keys(t=>r(1+0.38*Math.sin(2*tau*t+i)))}})
}

// A delayed wave travels down each strand. Handles follow the local
// tangent, with the base of every strand attached to the moving bell.
function strand(i,start,height,spread,width,color,opacity){
  const x=(t,u)=>start*(1+0.14*drift(t))+spread*u+
    (15+46*u)*Math.sin(tau*(u*1.32-t)+i*0.74)*Math.min(1,u*4)
  function pose(t,j){
    const u=j/5,dx=(x(t,u+0.025)-x(t,u-0.025))/0.05/15,dy=height/15
    return point(x(t,u),(i===11?54:22)+height*u,-dx,-dy,dx,dy)
  }
  const points=Array.from({length:6},(_,j)=>pose(0,j))
  const tracks=Object.fromEntries(points.map((_,j)=>['point:'+j,keys(t=>pose(t,j))]))
  path('strand'+i,'Filament '+(i+1),points,{stroke:color,strokeWidth:width,opacity},tracks)
}
for(const [i,row] of [
  [-162,306,-46,2,ice,0.82],[-138,396,26,3,'#956dff',1],[-116,337,-28,7,'#7455df',0.8],
  [-83,282,34,13,'#a44bc6',0.7],[-42,398,-39,4,'#b27dfc',1],[5,321,16,14,'#e75d9e',0.8],
  [42,386,42,5,rose,1],[87,302,25,11,'#9d64e9',0.8],[117,380,-16,2.5,ice,1],
  [150,289,44,3,rose,0.94],[175,371,8,2,'#b49bff',1],[-60,340,12,4,peach,0.95],
  [23,270,-14,6,'#ff986f',1],[-144,243,21,2,cream,1],[127,233,-22,3,peach,1]
].entries()) strand(i,...row)

function bell(id,name,shape,style){
  const initial=shape(drift(0))
  const tracks=Object.fromEntries(initial.map((_,i)=>['point:'+i,keys(t=>shape(drift(t))[i])]))
  path(id,name,initial,style,tracks)
}
function shell(v){
  const w=189+22*v,h=157-18*v
  return [
    point(-w,25,0,32,2,-96),point(0,-h,-110,0,110,0),point(w,25,-2,-96,0,32),
    point(w*0.53,46,34,26,-30,31),point(0,54,34,26,-34,26),point(-w*0.53,46,30,31,-34,26)
  ]
}
bell('bell','Bell silhouette',shell,{closed:true,fill:'#f05e9d',stroke:'#ffb9ae',strokeWidth:4})
bell('mantle','Mantle',v=>{
  const w=186+22*v,h=154-18*v
  return [point(-w,23,25,-41,3,-98),point(0,-h,-108,0,108,0),point(w,23,-3,-98,-25,-41),point(0,-11,81,0,-81,0)]
},{closed:true,fill:'#ff8b98'})
bell('rim','Scalloped edge',v=>{
  const [left,,right,...edge]=shell(v)
  return [point(left[0],25,0,0,32,-43),point(0,-9,-81,0,81,0),point(right[0],25,-32,-43,0,32),...edge]
},{closed:true,fill:'#aa408a',stroke:'#ffb5b3',strokeWidth:3})
for(const [i,s] of [-0.78,-0.42,0,0.42,0.78].entries()){
  bell('vein'+i,'Radial canal '+(i+1),v=>{
    const w=183+22*v,h=148-18*v
    return [point(8*s,-h,0,0,110*s,8),point(w*s,-10+30*s*s,0,-87,0,0)]
  },{stroke:'#ffc19b',strokeWidth:2.8,opacity:0.88})
}
for(let i=0;i<15;i++){
  const u=i/14*2-1
  const x=t=>r((175+22*drift(t))*u),y=16+22*u*u
  add('bead'+i,'ellipse',{x:x(0)+744,y:259+y,width:10,height:12,fill:i%2?rose:peach,
    tracks:{x:keys(t=>r(body.x[t*16].value+x(t))),y:keys(t=>r(body.y[t*16].value+y))}})
}
bell('glint','Crescent',v=>[
  point(-118-15*v,-42,0,0,18,-43),point(-53,-107+15*v,-29,9,0,0)
],{stroke:cream,strokeWidth:11,opacity:0.9})

const mono={font:'mono',weight:700,spacing:2}
text('series',59,76,'DRIFT SERIES    /    06',16,ice,mono)
text('headline',50,313,'Pelagia',119,cream,{font:'serif',spacing:-5})
text('subtitle',58,373,'THE MAUVE STINGER',19,rose,{...mono,spacing:3})
add('line','rect',{x:236,y:610,width:352,height:1,fill:'#47678b'})
text('caption',59,651,'GENESIS  /  MOTION STUDIES',15,cream,mono)
// Keep the central glowing filament selected on open.
layers.push(...layers.splice(layers.findIndex(l=>l.id==='strand11'),1))
const doc=validate({genesis:1,title:'Pelagia',width:1080,height:720,frames:97,fps:24,background:ink,layers})
writeFileSync(new URL('pelagia.genesis.json',import.meta.url),JSON.stringify(doc).replaceAll('},{"id":','},\n{"id":')+'\n')

// A scoped alternate take pushes the peach filament into a wider curl.
const id='strand11'
const {base}=await brief(doc,id)
const ops=[12,18,24,30,36].map((frame,i)=>{
  const [x,y,dx,dy]=layers.at(-1).tracks['point:4'][frame/6].value
  const amount=[0.22,0.68,1,0.68,0.22][i]
  return {op:'key',id,property:'point:4',frame,
    value:point(x+108*amount,y-22*amount,dx+23*amount,dy,-dx-23*amount,-dy)}
})
const patch={base,ops}
await propose(doc,patch,id)
if(process.argv[1]===fileURLToPath(import.meta.url)) writeFileSync(new URL('current.proposal.json',import.meta.url),JSON.stringify(patch,null,2)+'\n')
