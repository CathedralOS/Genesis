// A short, editable title sequence timed to the third line of Ferry.wav.
// The three window cues follow the recording at 24 fps.
import {readFileSync,writeFileSync} from 'node:fs'
import {motion,normalizeWave} from '../src/local.js'
import {validate} from '../src/document.js'
import {passages} from '../src/guides.js'
import {placeAudio,selectedWave,renderWave} from '../src/audio.js'

const layers=[],fps=24,frames=84
const film={genesis:1,title:'One by one',width:960,height:600,fps,frames,background:'#091633',layers}
let seed=2247
const rand=()=>((seed=seed*16807%2147483647)-1)/2147483646
const r=n=>Math.round(n*100)/100
const keys=(fn,count=12)=>Array.from({length:count+1},(_,i)=>({
  frame:Math.round(i*(frames-1)/count),value:r(fn(i/count)),ease:'smooth'
}))
const sin=t=>Math.sin(t*Math.PI*2)
const add=(type,id,x,y,fill,extra)=>layers.push({id,type,x:r(x),y:r(y),fill,...extra})
const rect=(id,x,y,w,h,color,opts)=>add('rect',id,x,y,color,{width:r(w),height:r(h),...opts})
const oval=(id,x,y,w,h,color,opts)=>add('ellipse',id,x,y,color,{width:r(w),height:r(h),...opts})
const path=(id,color,points,opts)=>add('path',id,0,0,color,{points:points.map(p=>p.map(r)),closed:true,...opts})
const grad=(line,data,type='linear')=>({type,line,stops:data.map(([at,color,opacity=1])=>({at,color,opacity}))})
const halo=(id,x,y,d,tint,strength,opts)=>oval(id,x,y,d,d,
  grad([0,0,d/2,0],[[0,tint,strength],[.45,tint,strength*.32],[1,tint,0]],'radial'),opts)
const ink='#08152c',moon='#fff3cb'
rect('sky',480,202,960,404,grad([0,-202,0,156],[[0,'#081333'],[.43,'#224686'],[.76,'#838ed5'],[1,'#faa89c']]))
for(let i=0;i<50;i++){
  const x=rand()*960,y=rand()*214,d=.8+rand()*2.1
  if(x>307 && x<653 && y>45 && y<143) continue
  const twinkle={tracks:{opacity:keys(t=>.58+.39*sin(t*2+x),8)}}
  if(i%8===0) path('star'+i,moon,[[0,-6],[.95,-1],[4,0],[.95,1],[0,6],[-.95,1],[-4,0],[-.95,-1]],{x:r(x),y:r(y),...twinkle})
  else oval('star'+i,x,y,d,d,moon,twinkle)
}
halo('lunarMist',735,152,368,'#fff6d0',.43)
oval('moon',735,152,91,91,grad([0,-45,0,44],[[0,'#ffffef'],[1,'#ffe2bb']]))
for(const [i,x,y,w] of [[0,684,168,143],[1,773,179,196],[2,180,121,198],[3,264,133,96]]){
  path('mist'+i,grad([-w/2,0,w/2,0],[[0,'#ffe1d4',0],[.52,'#ffe1d4',.66],[1,'#ffe1d4',0]]),
    [[-w/2,0],[-27,-2],[-2,-5],[15,-3],[w/2,0]],{x,y,tracks:{x:keys(t=>x+62*t,2)}})
}
path('distant',grad([0,125,0,335],[[0,'#655da7'],[1,'#ed96a8']]),[
 [0,206],[120,133],[169,175],[179,171],[233,222],[289,196],[349,247],[394,236],[436,255],
 [518,188],[537,201],[562,183],[655,241],[723,228],[846,167],[960,200],[960,389],[0,389]])
path('snow','#beb1d6',[[518,188],[537,201],[562,183],[629,225],[593,209],[601,219],[562,196],[552,214],[542,208],[522,228],[535,204],[518,197],[499,219],[476,222]])
path('westSnow','#ad9ed0',[[62,168],[120,133],[169,175],[179,171],[233,222],[178,184],[171,194],[150,168],[152,181],[118,141],[113,157],[108,151],[80,172]])
path('pinesFar',grad([0,138,0,364],[[0,'#333d83'],[1,'#75649e']]),[
 [0,151],[88,225],[152,207],[262,265],[321,240],[459,289],[591,270],[708,295],[870,156],[886,160],[959,83],[960,392],[0,392]])
path('foothill','#203465',[[0,191],[126,245],[232,274],[351,310],[523,328],[730,296],[960,182],[960,406],[0,406]])
function pine(id,x,y,h,color){
  const points=[[0,-h]]
  for(const side of [1,-1]){
    const p=[]
    for(let j=1;j<8;j++){
      const w=h*(.034+.019*j)*side,k=h*(-.92+.11*j)
      p.push([w*(.8+rand()*.44),k],[w*.46,k-h*.023],[w*.8,k+h*.043])
    }
    if(side>0) points.push(...p,[h*.026,0],[-h*.026,0])
    else points.push(...p.reverse())
  }
  path(id,color,points,{x:r(x),y:r(y)})
}
for(let i=0;i<36;i++){
  const x=i*28+rand()*10
  pine('forest'+i,x,400,75+rand()*67+Math.abs(480-x)*.22,'#11254b')
}
path('island',ink,[[0,329],[232,359],[369,366],[562,345],[685,361],[907,330],[960,357],[960,410],[0,410]])
rect('lake',480,497,960,206,grad([0,-103,0,103],[[0,'#394e87'],[.45,'#1e3467'],[1,'#0c1b3b']]))
path('shore',ink,[[0,378],[960,369],[960,399],[731,406],[590,401],[436,409],[295,402],[160,406],[0,395]])
for(let i=0;i<26;i++){
  const x=rand()*960,y=410+rand()*180
  rect('wake'+i,x,y,rand()*99+11,1+rand()*1.7,'#8093de',{opacity:.23,tracks:{x:keys(t=>x+12*sin(t+i),6)}})
}
const strikes=[27,35,42]
film.guides=strikes.map((frame,i)=>({frame,label:['One','by','one.'][i]}))
function cabin(i,x,y,w){
  const id='lodge'+i,first=strikes[i],span={first,fadeIn:2}
  const wood=grad([0,-55,0,0],[[0,'#344171'],[1,'#142242']])
  const house=(suffix,fill,pts,opts)=>path(id+suffix,fill,pts,{x,y,scale:w,...opts})
  house('wall',wood,[[-58,0],[-58,-44],[-15,-85],[27,-45],[27,0]])
  house('side','#111d3e',[[27,0],[27,-45],[77,-56],[77,-4]])
  house('roof','#0a1731',[[-72,-38],[-15,-96],[38,-45],[31,-40],[-15,-83],[-66,-34]])
  house('tiles','#4d568f',[[-15,-96],[43,-99],[88,-52],[38,-45]])
  house('rim','#9f92bb',[[-15,-96],[43,-99],[88,-52],[42,-95],[-11,-93],[-69,-37]])
  house('chimney','#132348',[[42,-77],[42,-106],[53,-106],[53,-67]])
  house('foundation','#0c1932',[[-67,-1],[81,-8],[81,4],[-67,5]])
  const cx=x-15*w,cy=y-31*w
  rect(id+'dark',cx,cy,39*w,37*w,'#091429')
  halo(id+'aura',cx,cy,198*w,'#ff9337',.6,{span})
  rect(id+'light',cx,cy,34*w,33*w,grad([0,-15,0,15],[[0,'#fff7bc'],[1,'#ffad44']]),{span})
  rect(id+'bar',cx,cy,2.8*w,34*w,'#472c3b')
  rect(id+'sill',cx,cy-3*w,36*w,2.8*w,'#472c3b')
  rect(id+'attic',cx,cy-30*w,9*w,9*w,'#ffc162',{span})
  house('spill','#ffa441',[[-32,-1],[2,-2],[23,10],[-56,11]],{span,opacity:.35})
  for(let k=0;k<10;k++){
    const tx=cx+rand()*24-12,ty=411+k*7+k*k*.86
    rect(id+'glint'+k,tx,ty,18+rand()*43+k*1.5,1.7+rand()*2.9,k<4?'#ffce76':'#ff9960',
      {span,radius:2,tracks:{x:keys(t=>tx+11*sin(t*1.5+k),10),opacity:keys(t=>(.72+.21*sin(3*t+k))*(1-.064*k),12)}})
  }
}
cabin(0,258,377,.88)
cabin(1,487,370,1.25)
cabin(2,701,381,.97)
for(const [i,x,h] of [[0,63,265],[1,122,183],[2,171,131],[3,372,137],[4,344,94],[5,598,125],[6,621,80],[7,846,197],[8,891,296],[9,912,170]]) pine('cedar'+i,x,395,h,ink)
path('near',ink,[[0,473],[55,506],[135,533],[213,582],[325,600],[0,600]])
path('nearRight',ink,[[960,459],[904,519],[852,540],[747,593],[674,600],[960,600]])
for(const [i,x,y,h] of [[0,0,564,378],[1,76,564,190],[2,107,604,147],[3,870,608,203],[4,954,560,338]]) pine('nearTree'+i,x,y,h,ink)
for(const [i,x,text] of [[0,379,'One'],[1,481,'by'],[2,573,'one.']])
  add('text','word'+i,x,115,moon,{size:58,align:'center',font:'serif',text,span:{first:strikes[i],fadeIn:3},entrance:{duration:5,rise:6}})
const sample=motion()
const wav=normalizeWave(readFileSync('build/Ferry.wav')).toString('base64')
const master=validate(placeAudio(film,wav,{offset:24}))
const trim=passages(wav,sample)[2]
if(!trim) throw Error('Generate Ferry.wav first')
const result=validate(placeAudio(master,undefined,{trim}))
const save=(name,value)=>writeFileSync('build/'+name+'.genesis.json',JSON.stringify(value,null,2)+'\n')
save('Window-Lights',master)
save('One-by-One',result)
writeFileSync('build/One-by-One-selection.wav',selectedWave(result.audio))
writeFileSync('build/One-by-One.wav',renderWave(result,sample))
console.log(layers.length,'layers',trim)
