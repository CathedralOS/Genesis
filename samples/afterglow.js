// Generate an editable alpine loop and a palette-only variation.
// All randomness is seeded, including the silhouettes along the shore.
import {mkdirSync,writeFileSync} from 'node:fs'
import {brief,propose,validate} from '../src/document.js'

const layers=[]
const doc={genesis:1,title:'Afterglow',width:1200,height:800,fps:24,frames:97,background:'#10172d',layers}
let seed=4235
const rand=()=>((seed=seed*16807%2147483647)-1)/2147483646
const r=n=>Math.round(n*100)/100
const wave=t=>Math.sin(Math.PI*2*t)
const keys=(fn,n=16)=>Array.from({length:n+1},(_,i)=>{
  const value=fn((i%n)/n)
  return {frame:i*96/n,value:Array.isArray(value)?value.map(r):r(value)}
})
const add=(id,type,x,y,fill,extra)=>layers.push({id,type,x,y,fill,...extra})
const path=(id,fill,points,extra)=>add(id,'path',0,0,fill,{closed:true,points:points.map(p=>p.map(r)),...extra})
const oval=(id,x,y,width,height,fill,extra)=>add(id,'ellipse',r(x),r(y),fill,{width:r(width),height:r(height),...extra})
const grad=(line,colors,type='linear')=>({type,line,stops:colors.map(([at,color,opacity=1])=>({at,color,opacity}))})
const ink='#0a1530',cream='#fff8ce'
const sky=grad([0,-250,0,220],[[0,'#14143c'],[.3,'#593d88'],[.56,'#da597e'],[.75,'#ff8459'],[1,'#ffcf78']])
add('sky','rect',600,250,sky,{width:1200,height:500,tracks:{fillLine:keys(t=>[0,-250+wave(t)*38,0,220])}})
for(let i=0;i<40;i++){
  const x=20+rand()*1160,y=18+rand()*180,w=rand()*1.9+.7
  oval('star'+i,x,y,w,w,cream,{tracks:{opacity:keys(t=>.55+.41*wave(t*2+i))}})
}
for(const [i,x,y,w] of [[0,324,103,10],[1,919,134,7],[2,760,48,5],[3,99,68,4]]){
  path('spark'+i,cream,[[0,-w],[1,-1],[w*.76,0],[1,1],[0,w],[-1,1],[-w*.76,0],[-1,-1]],
    {x,y,tracks:{scale:keys(t=>1+.37*wave(t*2+i))}})
}
const light=grad([0,0,0,445],[[0,'#fff1a0',1],[.42,'#ff9745',.62],[1,'#ff6748',0]],'radial')
oval('glow',650,346,1000,1000,light,{tracks:{fillLine:keys(t=>[0,-19*wave(t),438+30*wave(t),0])}})
oval('sun',650,330,308,308,grad([0,-154,0,154],[[0,'#fffcdc'],[.46,'#fff593'],[1,'#ffa149']]),
  {tracks:{y:keys(t=>330-19*wave(t))}})
for(const [i,x,y,w,h] of [
  [0,213,212,570,19],[1,112,227,408,4],[2,341,236,378,3],[3,801,277,501,11],
  [4,878,292,315,4],[5,683,305,198,3],[6,1107,177,542,13],[7,1019,191,271,3]
]){
  const color=grad([-w/2,0,w/2,0],[[0,'#ff9973',0],[.44,'#ff9474',.86],[1,'#ffbe7b',0]])
  path('vapor'+i,color,[[-w/2,0],[-w*.18,-2],[-w*.09,-h*.6],[0,-h],[w*.09,-4],[w*.5,0],[0,2]],
    {x,y,tracks:{x:keys(t=>x+55*wave(t+i*.07))}})
}
// Traverse each skyline from left to right. The valley focuses the
// reflection between warm, distant peaks and cool, near slopes.
const horizon=490
const ridge=(id,colors,points)=>path(id,grad([0,240,0,horizon],colors),[...points,[1200,horizon],[0,horizon]])
ridge('snowline',[[0,'#c55471'],[.72,'#fb9264'],[1,'#ffd27c']],
  [[0,322],[320,302],[395,333],[445,307],[474,316],[504,295],[539,337],[560,332],[597,384],[610,377],
   [629,393],[675,371],[689,379],[732,337],[754,341],[794,300],[834,332],[860,307],[1200,341]])
ridge('alps',[[0,'#5d397a'],[.64,'#b9517a'],[1,'#ff9a65']],
  [[0,235],[52,271],[143,244],[202,298],[240,292],[299,234],[315,237],[333,211],[384,286],
   [395,281],[419,316],[461,336],[509,392],[544,371],[592,411],[624,423],[712,411],[775,372],
   [824,352],[890,249],[903,267],[919,245],[929,249],[1000,158],[1039,206],[1050,202],[1136,294],[1200,240]])
const ice=grad([0,175,0,375],[[0,'#ffe3a1'],[.55,'#ff9471'],[1,'#fd806f',.06]])
path('westFace',ice,[[333,211],[384,286],[395,281],[419,316],[461,336],[509,392],[406,342],[374,301],[382,324],[356,293],[370,299],[348,266],[343,243],[319,253]])
path('eastFace',ice,[[1000,158],[991,223],[976,241],[964,278],[960,254],[919,318],[933,274],[880,340],[914,270],[919,245],[929,249]])
path('iceField',ice,[[890,249],[862,321],[850,322],[817,375],[790,366],[824,352]])
ridge('foothills',[[0,'#262355'],[.62,'#602f6d'],[1,'#e2676b']],
  [[0,241],[65,305],[152,332],[229,319],[305,374],[419,403],[457,433],[520,429],[601,458],
   [694,442],[775,440],[838,392],[891,378],[944,334],[1012,317],[1092,257],[1147,277],[1200,252]])
ridge('shore',[[0,'#171845'],[.65,'#402658'],[1,'#894163']],
  [[0,305],[97,345],[135,374],[239,397],[331,439],[430,451],[509,482],[650,491],[721,475],
   [809,464],[890,425],[1007,393],[1132,311],[1200,292]])
const lake=grad([0,-155,0,155],[[0,'#ffb26a'],[.11,'#f06f66'],[.42,'#a03c72'],[.74,'#442760'],[1,'#19193d']])
add('lake','rect',600,645,lake,{width:1200,height:310,tracks:{fillLine:keys(t=>[0,-155,0,155+42*wave(t)])}})
const shimmer=grad([0,-175,0,175],[[0,'#fffca7',.92],[.7,'#ff734a',.3],[1,'#ff4795',0]])
function reflection(side){
  const edge=[]
  for(let j=0;j<=84;j++){
    const d=j/84,y=-175+350*d,w=side*(27+96*d+(1+d)*(12*wave(d*6)+17*wave(d*17)))
    edge.push([w,y],[w+side*(22+46*wave(j*.37+side)),y+1],[w*.9,y+2])
  }
  return side<0?edge.reverse():edge
}
path('shimmer',shimmer,[...reflection(-1),...reflection(1)],{x:650,y:665,
  tracks:{fillLine:keys(t=>[-30*wave(t),-175,0,120+80*wave(t)])}})
for(let i=0;i<71;i++){
  const u=(i/71)**1.6,h=1+u*4
  const x=650+(rand()-.5)*(110+420*u),y=492+u*306,w=21+rand()*(70+130*u)
  const flash=i%4!==0
  oval('ripple'+i,x,y,w,h,flash?cream:'#a5326a',{tracks:{
    opacity:keys(t=>(.58+.4*wave(2*t+i*1.71))*(flash?1-u*.65:.45)),
    x:keys(t=>x+(8+u*32)*wave(2*t+i*.93)),
    scale:keys(t=>.75+.35*wave(2*t+i*1.71))}})
}
for(let i=0;i<20;i++){
  const x=140+rand()*910,y=506+rand()*238
  oval('wave'+i,x,y,60+rand()*190,1+rand()*3,i%3?ink:'#ffbb91',{opacity:.24,
    tracks:{x:keys(t=>x+18*wave(t+i))}})
}
function woods(id,points,fill,height){
  const line=[]
  for(let i=1;i<points.length;i++){
    const [x,y]=points[i-1],[u,v]=points[i]
    const n=Math.ceil((u-x)/5)
    for(let j=0;j<n;j++){
      const f=j/n,a=x+(u-x)*f,b=y+(v-y)*f
      line.push([a,b],[a+2,b-height*rand()*(1.25-.9*a/520)])
    }
  }
  path(id,fill,[...line,points.at(-1),[0,points.at(-1)[1]]])
}
woods('island',[[0,380],[123,407],[207,454],[351,475],[438,498],[523,503]],'#261f48',47)
woods('islet',[[0,444],[170,478],[221,497],[358,513],[410,526]],'#141c3c',38)
function fir(id,x,y,h,fill){
  const points=[]
  for(const side of [-1,1]){
    const branches=[[side*h*.012,0]]
    for(let j=11;j>=0;j--){
      const k=j/12,w=h*(.03+.15*k)*(.63+rand()*.43)*side,base=h*(-.93+.79*k)
      branches.push([w*.31,base+h*.072],[w,base+h*.103],[w*.65,base+h*.045],[w*.82,base+h*.05],[w*.34,base-h*.004])
    }
    branches.push([0,-h])
    points.push(...side<0?branches:branches.slice(0,-1).reverse())
  }
  path(id,fill,points,{x,y})
}
path('cape','#241e46',[[1200,364],[961,467],[837,498],[728,506],[986,515],[1200,517]])
for(let i=0;i<23;i++) fir('pine'+i,817+i*18,502-i*3,20+i*(2+rand()*3),'#241e46')
path('rock',ink,[[1200,515],[1085,544],[996,628],[861,665],[788,708],[677,742],[435,801],[1200,801]])
path('bank',ink,[[0,553],[142,611],[274,626],[357,684],[492,702],[594,767],[738,801],[0,801]])
for(const [i,x,y,h] of [[0,32,630,405],[1,76,656,326],[2,155,659,259],[3,210,665,355],[4,268,688,219],
  [5,323,693,139],[6,362,704,158],[7,432,721,109],[8,473,732,67],[9,1171,590,398],[10,1094,647,340],
  [11,1038,682,207],[12,964,687,292],[13,904,702,198],[14,843,728,122],[15,787,750,84],[16,730,763,91]]){
  fir('fir'+i,x,y,h,ink)
}
for(const [i,x,y,w] of [[0,499,179,17],[1,449,153,11],[2,462,208,13],[3,394,191,8],[4,528,142,8]]){
  const wing=(t,s)=>[s*w,-w*(.37+.29*wave(3*t+i*.14)),s<0?0:-w*.55,-1,s<0?w*.55:0,-1]
  path('swift'+i,ink,[wing(0,-1),[0,0],wing(0,1),[0,4,2,-2,-2,-2]],{x,y,
    tracks:{x:keys(t=>x+55*wave(t)),y:keys(t=>y+21*wave(t*2+i*.05)), 'point:0':keys(t=>wing(t,-1),32),'point:2':keys(t=>wing(t,1),32)}})
}
mkdirSync('build',{recursive:true})
function save(name,value){
  writeFileSync('build/'+name,JSON.stringify(value).replaceAll('},{"id":','},\n{"id":')+'\n')
}
save('Afterglow.genesis.json',validate(doc))
const colors={
  sky:['#091335','#233682','#357dc6','#51d9dc','#e1ffb5'],glow:['#9bfffa','#61ffe6','#026899'],
  sun:['#ffffff','#d4ffff','#72d7ef'],snowline:['#22689c','#6bd6df','#adfff7'],
  alps:['#242768','#4163a3','#57dfce'],westFace:['#a7f8ee','#67cbd4','#2276ba'],
  eastFace:['#a7f8ee','#67cbd4','#2276ba'],iceField:['#a7f8ee','#67cbd4','#2276ba'],
  foothills:['#131e44','#293469','#46adbb'],shore:['#101841','#1e2958','#2f617f'],
  lake:['#8cf1ec','#33b9cf','#0e77a6','#1d376f','#131d4b'],shimmer:['#cffff5','#3edaff','#318aed']
}
for(let i=0;i<8;i++) colors['vapor'+i]=['#8fe1ff','#56a2d9','#87d8f7']
const scope={palette:Object.keys(colors)}
const {base}=await brief(doc,scope)
const ops=Object.entries(colors).map(([id,list])=>({op:'set',id,values:Object.fromEntries(list.map((value,i)=>['fill:'+i,value]))}))
save('Blue-hour.proposal.json',{base,ops})
save('Blue-hour.genesis.json',await propose(doc,{base,ops},scope))
