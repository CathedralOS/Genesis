// Rebuild the reusable fish and the pond from one 24 fps drawing.
// The 30 fps scene uses the same insertion path as the browser and CLI.
import {mkdirSync,writeFileSync} from 'node:fs'
import {createGroup,validate,edit,brief,propose} from '../src/document.js'
import {insert} from '../src/transfer.js'
import {motion} from '../src/local.js'

const sample=motion()
mkdirSync('build',{recursive:true})
function save(doc){
  validate(doc)
  writeFileSync('build/'+doc.title+'.genesis.json',JSON.stringify(doc).replaceAll('},{"id":','},\n{"id":')+'\n')
}
const tau=Math.PI*2
const {sin,cos}=Math
const round=v=>Math.round(v*100)/100
const ivory='#fff3d4',red='#ff502d',orange='#ff9d48',deep='#142337',water='#083f50'
const layers=[]
const add=(id,type,values)=>layers.push({id,type,...values})
const keys=(count,f)=>Array.from({length:count+1},(_,i)=>({frame:i*96/count,value:f(i/count)}))
const fish={genesis:1,title:'Koi',width:600,height:380,frames:97,fps:24,background:water,layers}
const origin={x:324,y:190}

// Integrate the heading along the spine at constant arc length. Each
// cross section stays normal to the spine. Offset the handles by the
// differential of the same map to keep the painted patches attached.
function heading(x,t){
  const u=Math.max(0,75-x)/320
  return 1.12*u*sin(tau*(2*t-u*.6))
}
function bend([x,y,...handles],t){
  if(x>=75) return [x,y,...handles]
  let px=75,py=0
  const step=(x-75)/48
  for(let j=0;j<48;j++){
    const angle=heading(75+(j+.5)*step,t)
    px+=step*cos(angle)
    py+=step*sin(angle)
  }
  const a=heading(x,t),c=cos(a),s=sin(a)
  const k=1-y*(heading(x+0.01,t)-heading(x-0.01,t))/0.02
  const point=[px-y*s,py+y*c]
  for(let j=0;j<handles.length;j+=2){
    const dx=handles[j]*k,dy=handles[j+1]
    point.push(c*dx-s*dy,s*dx+c*dy)
  }
  return point.map(round)
}
function shape(id,fill,points,extra={}){
  const tracks={}
  for(const [i,p] of points.entries()) if(p[0]<75) tracks['point:'+i]=keys(16,t=>bend(p,t))
  add(id,'path',{...origin,points:points.map(p=>bend(p,0)),fill,closed:fill!=='none',...extra,tracks})
}
function mirror(points,side){
  return points.map(p=>p.map((n,i)=>i%2?n*side:n))
}
const line=(id,color,width,points)=>shape(id,'none',points,{stroke:color,strokeWidth:width})
for(const [tag,s] of [['Left',-1],['Right',1]]){
  const flip=points=>mirror(points,s)
  shape('tail'+tag,ivory,flip([[-118,4,-27,-4,-52,2],[-249,73,26,6,3,-29],[-204,5,-25,21,23,-19],[-145,-4]]))
  shape('tailTip'+tag,red,flip([[-243,66,16,-2,1,-9],[-211,24,-15,10,-9,16],[-219,54,-3,-7,-8,6]]))
  line('tailRay'+tag,orange,2.5,flip([[-147,2,0,0,-47,3],[-228,52,18,-28,0,0]]))
  shape('fin'+tag,'#ffdeb1',flip([[95,23,-23,2,-5,35],[4,106,54,-1,8,-36],[39,32,-20,18,17,-9]]))
  line('ray'+tag,orange,3,flip([[80,30,0,0,-8,38],[23,89,30,-12,0,0]]))
  shape('ventral'+tag,orange,flip([[-19,19,-14,-7,-18,26],[-96,52,28,8,19,-25],[-65,16,-14,5,18,-2]]))
}
shape('body',ivory,[[-165,0,56,12,56,-12],[43,-56,-78,0,89,0],[189,0,0,-28,0,28],[43,56,89,0,-78,0]])
shape('saddle',red,[[-110,-9,3,12,24,-7],[-46,-29,-25,0,30,3],[-31,-5,-4,-20,-2,19],[-7,36,-1,-32,-41,-14],[-80,17,21,6,-19,-3]])
shape('crest',red,[[13,-50,6,9,36,-10],[109,-43,-26,-9,-12,21],[88,6,9,-21,-12,18],[35,30,19,7,-35,-14],[37,-9,-15,14,7,-15]])
shape('crown',red,[[111,-4,0,14,0,-36],[163,-10,-2,-23,5,33],[132,19,18,0,-15,0]])
shape('coal',deep,[[-79,0,0,-13,6,16],[-29,17,-12,1,6,-34],[-45,-9,10,1,-14,9]])
shape('island',deep,[[53,-39,-10,6,4,-13],[82,-46,-12,-6,3,15],[69,-16,9,1,-12,0]])
shape('ink',deep,[[0,-1,0,25,1,-11],[19,-12,-5,-4,17,14],[17,9,4,-1,-11,3]])
line('spine','#ffcc86',3,[[-120,0,0,0,45,0],[84,0,-53,0,0,0]])
for(const [tag,s] of [['L',-1],['R',1]]){
  line('gill'+tag,'#ea9a60',2,mirror([[102,7,0,0,-4,12],[119,39,-3,-1,0,0]],s))
  line('whisker'+tag,ivory,2.5,mirror([[179,7,0,0,27,9],[193,38,5,-6,0,0]],s))
  add('eye'+tag,'ellipse',{x:origin.x+154,y:origin.y+27*s,width:15,height:12,fill:deep,stroke:orange,strokeWidth:2})
  add('spark'+tag,'ellipse',{x:origin.x+156,y:origin.y+26*s,width:4,height:4,fill:ivory})
}
for(let i=0;i<3;i++){
  const x=23+15*i
  line('scale'+i,ivory,2,[[x,-19,0,0,-8,4],[x,-5,-8,-4,0,0]])
}
const koi=createGroup(fish,'koi',layers.map(l=>l.id),{pivot:[origin.x,origin.y],name:'Koi'})
save(koi)

const pond={...fish,title:'Stillwater',width:1200,height:800,frames:121,fps:30,layers:[]}
const put=(id,type,values)=>pond.layers.push({id,type,...values})
const disc=(id,x,y,d,fill,extra={})=>put(id,'ellipse',{x,y,width:d,height:d,fill,...extra})
for(const [i,x,y,r] of [[1,273,221,340],[2,946,610,287],[3,128,770,228],[4,1110,80,200]]){
  disc('pool'+i,x,y,r*2,'#10566a',{opacity:.48})
  for(let j=0;j<4;j++) disc('pool'+i+'ring'+j,x,y,2*(r+j*14),'none',{stroke:'#6ed8cb',strokeWidth:1.5,opacity:.26})
}
for(let i=0;i<37;i++){
  const x=20+(i*313)%1157,y=11+(i*179)%776
  disc('bubble'+i,x,y,2+2*(i%5),i%4?'#88e4cb':'none',{stroke:'#9ce6cc',strokeWidth:1.5,opacity:.55,
    tracks:{y:[0,30,60,90,120].map(frame=>({frame,value:round(y+13*sin(tau*frame/120+i)),ease:'smooth'}))}})
}
let scene=pond
for(const [i,x,y,scale,angle] of [[0,501,223,1.18,-18],[1,735,550,1.12,158],[2,278,619,.69,23],[3,984,197,.6,21]]){
  // Offset each loop by an integer number of authored poses. Keep the
  // last pose equal to the first even after converting to 30 fps.
  const variant=structuredClone(koi)
  for(const layer of variant.layers){
    for(const track of Object.values(layer.tracks??{})){
      const values=track.map(k=>k.value)
      track.forEach((k,j)=>k.value=values[(j+i*3)%16])
    }
    if(i===2 && layer.fill===red) layer.fill='#ff7654'
    if(i===3 && layer.id==='saddle') layer.fill=deep
  }
  const part=insert(scene,variant,'koi',sample,{x,y,scale})
  const rad=angle*Math.PI/180
  const curve=f=>Array.from({length:13},(_,k)=>({frame:k*10,value:round(f(k*tau/12+i*1.9))}))
  const tracks={
    x:curve(a=>x+46*cos(rad)*sin(a)-18*sin(rad)*cos(a)),
    y:curve(a=>y+46*sin(rad)*sin(a)+18*cos(rad)*cos(a)),
    rotation:curve(a=>angle+8*sin(a)+4*sin(2*a))
  }
  scene=edit(part.doc,[{op:'set',id:part.id,values:{name:'Koi 0'+(i+1),rotation:angle,tracks}}])
}
const cover=[]
for(const [i,x,y,r,rotation] of [[1,84,68,137,108],[2,200,33,76,12],[3,13,228,92,68],[4,1155,715,177,243],[5,965,806,109,331],[6,1210,474,99,184]]){
  const origin={x,y,scale:r/100,rotation}
  cover.push({id:'shade'+i,type:'ellipse',x:x+7,y:y+13,width:r*2,height:r*2,fill:'#02212f',opacity:.36})
  const points=[[0,0],[96,-28,0,0,-12,-46],[0,-100,47,0,-55,0],[-100,0,0,-55,0,55],[0,100,-55,0,47,0],[96,28,-12,46,0,0]]
  cover.push({id:'pad'+i,type:'path',...origin,closed:true,points,fill:i%2?'#48ac87':'#98cc78'})
  for(let j=1;j<8;j++){
    const a=j*tau/8
    cover.push({id:'rib'+i+'_'+j,type:'path',...origin,points:[[0,0],[round(85*cos(a)),round(85*sin(a))]],stroke:'#165d59',strokeWidth:1.2,opacity:.45,fill:'none'})
  }
}
for(const [i,x,y,s] of [[1,157,129,1],[2,1058,674,1.2]]){
  for(const [j,width,height,fill,rotation] of [[0,131,28,'#ff9784',0],[1,100,28,'#ffe2cb',18],[2,67,23,ivory,0]]){
    cover.push({id:'petals'+i+'_'+j,type:'ellipse',x,y,scale:s,width,height,copies:5,turn:36,rotation,fill})
  }
  cover.push({id:'pollen'+i,type:'ellipse',x,y,width:22,height:22,scale:s,fill:'#ffac19'})
}
save({...pond,title:'Pond',layers:[...pond.layers,...cover]})
scene=validate({...scene,layers:[...scene.layers,...cover]})
save(scene)
const scope={palette:['tailTipLeft_2','tailTipRight_2','saddle_2','crest_2','crown_2']}
const {base}=await brief(scene,scope)
const proposal={base,ops:scope.palette.map(id=>({op:'set',id,values:{fill:'#ffbb23'}}))}
save({...await propose(scene,proposal,scope),title:'Marigold'})
writeFileSync('build/Marigold.proposal.json',JSON.stringify(proposal,null,2)+'\n')
