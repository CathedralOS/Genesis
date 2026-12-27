// A moving cutout through to Pelagia. The entire portal is one mask on
// a group. Its sea, light shafts and jellyfish remain separate layers.
import {fileURLToPath} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {load} from '../src/local.js'
import {validate,createGroup,edit,brief,propose,positionLayer} from '../src/document.js'

const width=1200,height=840,layers=[]
const threshold=626,ivory='#fff0bf',gold='#ffbd76',navy='#101633'
let seed=7729
const rand=()=>((seed=seed*16807%2147483647)-1)/2147483646
const r=v=>Math.round(v*100)/100
const wave=t=>Math.sin(2*Math.PI*t)
const keys=(fn,n=12)=>Array.from({length:n+1},(_,i)=>{
  const value=fn((i%n)/n)
  return {frame:96*i/n,value:Array.isArray(value)?value.map(r):r(value)}
})
const gradient=(line,colors,type='linear')=>({type,line,stops:colors.map(([at,color,opacity=1])=>({at,color,opacity}))})
const vertical=(top,bottom,...colors)=>gradient([0,top,0,bottom],colors)
const add=(id,type,x,y,fill,more)=>layers.push({id,type,x:r(x),y:r(y),fill,...more})
const oval=(id,x,y,w,h,color,opts)=>add(id,'ellipse',x,y,color,{width:r(w),height:r(h),...opts})
const disc=(id,x,y,d,color,opts)=>oval(id,x,y,d,d,color,opts)
const box=(id,x,y,w,h,color,opts)=>add(id,'rect',x,y,color,{width:w,height:h,...opts})
const path=(id,fill,points,opts)=>add(id,'path',0,0,fill,{closed:true,points:points.map(p=>p.map(r)),...opts})
const stroke=(id,points,color,size,opts)=>path(id,'none',points,{stroke:color,strokeWidth:size,closed:false,...opts})
const halo=(id,x,y,d,color,alpha)=>disc(id,x,y,d,gradient([0,0,d/2,0],[[0,color,alpha],[1,color,0]],'radial'))
const spark=(id,x,y,a)=>path(id,ivory,[[0,-a],[.12*a,-.11*a],[.65*a,0],[.12*a,.11*a],[0,a],[-.12*a,.11*a],[-.65*a,0],[-.12*a,-.11*a]],{x,y,tracks:{scale:keys(t=>1+.2*wave(2*t+x*.01))}})
const circle=(cx,cy,a)=>{
  const h=a*.552285
  return [[cx,cy-a,-h,0,h,0],[cx+a,cy,0,-h,0,h],[cx,cy+a,h,0,-h,0],[cx-a,cy,0,h,0,-h]].map(p=>p.map(r))
}
box('night',600,420,1200,840,vertical(-420,220,[0,'#080d30'],[.43,'#372568'],[.72,'#99447a'],[.92,'#ff8b80'],[1,'#ffcd83']))
halo('aura',600,393,1000,'#ff725c',.66)
for(let i=0;i<45;i++){
  const x=r(rand()*1190+5),y=r(rand()*390+8)
  disc('star'+i,x,y,rand()*2.1+1,ivory,{tracks:{opacity:keys(t=>.54+.42*wave(t+i))}})
}
for(const [i,x,y,a] of [[0,80,230,11],[1,360,88,16],[2,1108,301,12],[3,866,186,9],[4,262,338,8],[5,951,83,7]]) spark('spark'+i,x,y,a)
halo('moonlight',211,189,365,'#ff9879',.32)
disc('moon',211,189,134,vertical(-67,64,[0,ivory],[1,gold]),{
  rotation:-24,mask:{points:circle(24,-12,62),invert:true}})
disc('lunarOrbit',211,189,179,'none',{stroke:gold,strokeWidth:1,opacity:.6})
disc('satellite',211,189,8,ivory,{tracks:{x:keys(t=>211+89.5*wave(t)),y:keys(t=>189-89.5*wave(t+.25))}})
for(let i=0;i<3;i++){
  const size=510+i*83
  disc('orbit'+i,600,365,size,'none',{stroke:gold,strokeWidth:i===1?2:1,opacity:i===1?.65:.39})
}
for(const s of [-1,1]){
  const side=s<0?'west':'east'
  const mirror=pts=>pts.map(([x,y])=>[600+s*x,y])
  const range=(id,points,color)=>path(side+id,color,mirror([...points,[605,609],[0,609]]))
  range('Ridge',[[0,524],[262,497],[321,408],[356,435],[402,364],[458,411],[471,397],[610,457]],vertical(350,607,[0,'#643471'],[1,'#e2647a']))
  range('Hill',[[0,543],[285,518],[402,466],[480,364],[497,380],[531,311],[561,335],[604,266]],vertical(285,610,[0,'#292256'],[1,'#a84670']))
  range('Cliffs',[[0,588],[298,561],[365,537],[465,428],[498,439],[603,369]],vertical(372,617,[0,'#151b44'],[1,'#472454']))
}
box('lake',600,721,1200,238,vertical(-119,119,[0,'#b94c72'],[.28,'#4f2c64'],[.77,'#1a1942'],[1,'#0a1131']))
for(let i=0;i<30;i++){
  const x=rand()*1200,y=608+rand()*196
  oval('ripple'+i,x,y,65+rand()*280,1+rand()*2,i%3?navy:'#ff9180',{opacity:.32,tracks:{x:keys(t=>x+30*wave(t+i))}})
}
const arch=(w,top,foot=threshold)=>[[-w,foot],[-w,top+w,0,0,0,-w*.552285],[0,top,-w*.552285,0,w*.552285,0],[w,top+w,0,-w*.552285,0,0],[w,foot]]
for(const [i,w,top,color] of [[0,263,76,navy],[1,257,82,gold],[2,255,84,'#412857'],[3,239,100,'#cf7b6c'],[4,236,103,'#151330']]){
  path('arch'+i,color,arch(w,top),{x:600})
}
const start=layers.length
box('depths',600,385,555,610,vertical(-305,310,[0,'#b0ffde'],[.22,'#39cece'],[.58,'#135a91'],[1,'#0d1140']))
halo('current',586,213,600,'#d5fff0',.4)
for(let i=0;i<9;i++){
  const x=520+i*26
  path('ray'+i,vertical(70,590,[0,'#f8ffeb',.34],[1,'#b4eefe',0]),
    [[x,50],[x+10,50],[x+12-i*26,615],[x-72-i*26,615]],
    {opacity:.63,tracks:{x:keys(t=>28*wave(t+i*.13))}})
}
for(let i=0;i<25;i++){
  const x=r(382+rand()*439),y=r(172+rand()*438)
  const size=rand()*7+2
  disc('bubble'+i,x,y,size,'none',{stroke:'#b2ffe9',strokeWidth:1.3,opacity:.62,tracks:{
    y:keys(t=>y+20*wave(t+i)),x:keys(t=>x+10*wave(t+i*.24))}})
}
const source=load(fileURLToPath(new URL('./pelagia.genesis.json',import.meta.url)))
const {pivot,ids}=load(fileURLToPath(new URL('./drift.proposal.json',import.meta.url))).ops[0]
for(const l of source.layers.filter(l=>ids.includes(l.id))){
  layers.push(positionLayer(l,.73,pivot,600-pivot[0],391-pivot[1]))
}
box('glass',600,385,555,610,gradient([0,0,272,0],[[0,'#03194b',0],[.64,'#091646',0],[1,'#06093b',.66]],'radial'))
const members=layers.slice(start).map(l=>l.id)
const plate=vertical(604,855,[0,'#ffbd81'],[.07,'#bb636f'],[.23,'#75416d'],[.58,'#47285a'],[1,'#20183e'])
path('stair',plate,[[360,626],[840,626],[1050,844],[150,844]])
let y=626
for(let i=0;i<11;i++){
  const h=8*1.18**i,w=240+(y-626)*.963
  path('step'+i,vertical(y,y+h,[0,'#121532'],[1,'#301c4b']),[[600-w,y],[600+w,y],[600+w,y+h*.68],[600-w,y+h*.68]])
  stroke('edge'+i,[[600-w,y],[600+w,y]],i===0?ivory:'#fd9686',1.5,{opacity:.7})
  y+=h
}
for(const s of [-1,1]){
  const x=600+s*248
  box('inlay'+(s+1),x,482,2,287,gold)
  disc('jewel'+(s+1),x,331,9,ivory)
  const u=600+s*306
  path('spire'+(s+1),navy,[[u-26,626],[u-16,411],[u,351],[u+16,411],[u+26,626]])
  path('lit'+(s+1),'#a24a69',[[u,351],[u-s*16,411],[u-s*26,626],[u,626]])
  stroke('fin'+(s+1),[[u,420],[u,624]],gold,2)
  halo('flare'+(s+1),u,329,110,'#ffb355',.6)
  spark('gem'+(s+1),u,329,24)
}
halo('crown',600,76,160,gold,.38)
spark('sigil',600,76,34)
const doc={genesis:1,title:'Vesper',width,height,fps:24,frames:97,background:navy,layers}
const framed=createGroup(doc,'gate',members,{pivot:[600,0],name:'Tidal portal'})
function reveal(t,pointed){
  const w=215+9*wave(t)
  const top=125+13*wave(t+.2)
  const shape=arch(w,top)
  if(pointed){
    shape[1]=[-w,361,0,0,0,-115]
    shape[2]=[0,top,-61,55,61,55]
    shape[3]=[w,361,0,-115,0,0]
  }
  return shape
}
const tracks=Object.fromEntries([0,1,2,3,4].map(i=>['mask:'+i,keys(t=>reveal(t,false)[i],8)]))
const final=edit(framed,[{op:'set',id:'gate',values:{mask:{points:reveal(0,false).map(p=>p.map(r))},tracks}}])
const scope={mask:'gate'},{base}=await brief(final,scope)
const ops=[]
for(const i of [1,2,3]) for(const k of keys(t=>reveal(t,true)[i],8)){
  ops.push({op:'key',id:'gate',property:'mask:'+i,...k})
}
const variant=await propose(final,{base,ops},scope)
mkdirSync('build',{recursive:true})
function save(name,data){
  writeFileSync('build/'+name,JSON.stringify(data).replaceAll('},{"id":','},\n{"id":')+'\n')
}
save('Vesper.genesis.json',validate(final))
save('Lancet.proposal.json',{base,ops})
save('Lancet.genesis.json',variant)
