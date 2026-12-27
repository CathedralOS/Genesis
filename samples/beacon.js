// Four illustrated lines read against an initially even edit. Run after ferry.js.
import {writeFileSync} from 'node:fs'
import {brief,createGroup,propose,validate} from '../src/document.js'
import {load,motion} from '../src/local.js'
import {phrases,setGuides,matchGuides} from '../src/guides.js'
import {timings} from '../src/pace.js'

const sample=motion(),layers=[]
const source=load('build/Ferry.genesis.json')
const paper='#faf2dc',ink='#101f36',amber='#ffd37c',red='#ee5739',blue='#30597a'
const sky=(top,bottom,h)=>({type:'linear',line:[0,-h/2,0,h/2],stops:[{at:0,color:top},{at:1,color:bottom}]})
const cuts=[0,24,78,132,186,240]
let first,last,part
const track=(a,b)=>[{frame:first,value:a},{frame:last,value:b}]
function add(name,type,x,y,fill,rest){
  layers.push({id:part+'-'+name,type,x,y,fill,span:{first,last},...rest})
}
function rect(name,x,y,width,height,color,opts){add(name,'rect',x,y,color,{width,height,...opts})}
function dot(name,x,y,r,color,opts){add(name,'ellipse',x,y,color,{width:2*r,height:2*r,...opts})}
function poly(name,points,fill,opts){add(name,'path',0,0,fill,{closed:true,points,...opts})}
function line(name,x,y,width,height,fill,opts){rect(name,x,y,width,height,fill,opts)}
function label(name,text,x,y,size,color,opts){add(name,'text',x,y,color,{text,size,font:'mono',weight:700,...opts})}
function star(name,x,y,r){
  poly(name,[[0,-r],[.18*r,-.18*r],[r,0],[.18*r,.18*r],[0,r],[-.18*r,.18*r],[-r,0],[-.18*r,-.18*r]],paper,
    {x,y,tracks:{scale:track(.65,1.2)}})
}
function land(n,points,color){poly('bank'+n,[...points,[975,550],[362,550]],color)}
function cottage(n,x,y,s,when){
  poly('house'+n,[[-55,0],[-55,-70],[0,-112],[55,-70],[55,0]],ink,{x,y,scale:s})
  rect('flue'+n,x+s*30,y-83*s,12*s,36*s,ink)
  rect('glass'+n,x,y-43*s,40*s,36*s,blue)
  const t=first+when
  rect('lamp'+n,x,y-43*s,40*s,36*s,amber,{tracks:{opacity:[{frame:t,value:0},{frame:t+3,value:1}]}})
  rect('bar'+n,x,y-43*s,3*s,38*s,ink)
  rect('lintel'+n,x,y-46*s,42*s,3*s,ink)
}
function ripples(n,y,c){
  for(let i=0;i<n;i++){
    const x=715+((i*73)%115)-57
    rect('water'+i,x,y+11*i,70+(i*43)%119,2+i*.25,c,{opacity:1-i/n*.76,
      tracks:{x:track(x-18,x+17),scale:track(i%2?.6:1.3,i%2?1.3:.6)}})
  }
}
function ferry(){
  const drift={x:track(-95,76),y:track(5,0)}
  const boat=(name,points,fill)=>poly(name,points,fill,{tracks:drift})
  boat('mast',[[702,294],[706,294],[706,208],[702,208]],ink)
  boat('flag',[[706,211],[752,222],[706,227]],red)
  boat('deck',[[578,302],[612,265],[789,265],[817,302]],ink)
  boat('bridge',[[653,268],[665,241],[733,241],[746,268]],ink)
  boat('cabin',[[664,260],[670,248],[727,248],[733,260]],amber)
  for(let i=0;i<8;i++){
    const x=619+22*i
    boat('pane'+i,[[x,275],[x+15,275],[x+15,290],[x,290]],paper)
  }
  boat('prow',[[552,300],[857,300],[821,335],[574,335]],ink)
  boat('trim',[[560,310],[847,310],[842,315],[564,315]],red)
}
function plate(n){
  part='plate'+n
  first=cuts[n]
  last=cuts[n+1]-1
  if(n===0){
    rect('cover',480,270,960,540,ink)
    dot('disc',480,245,76,red,{tracks:{scale:track(.7,1)}})
    for(let i=0;i<5;i++) line('tide'+i,480,251+14*i,200,2+2*i,ink)
    label('edition','NIGHT CROSSING',480,380,20,paper,{align:'center',spacing:5})
    return
  }
  const colors=[null,[red,'#ffc87d'],['#784678','#ff8952'],['#244376','#b9718b'],['#10203c','#34557b']][n]
  rect('sky',690,270,550,540,sky(...colors,540))
  if(n<3){
    dot('sun',710,200,115,paper,{tracks:{y:track(170+40*(n-1),205+40*(n-1))}})
    land(0,[[362,202],[476,163],[570,231],[591,219],[674,288],[784,226],[807,238],[928,112],[975,131]],n===1?'#e86d44':'#9b4860')
    land(1,[[362,176],[512,224],[610,272],[734,305],[883,243],[975,195]],n===1?'#c54332':'#5b365f')
    rect('lake',691,435,550,210,sky(n===1?'#214c60':'#243358',ink,210))
    ripples(16,340,n===1?amber:'#fe946e')
  }
  if(n===1) ferry()
  if(n===2){
    land(2,[[362,373],[502,393],[648,454],[790,472],[975,434]],ink)
    cottage(0,526,430,.77,10)
    cottage(1,628,467,1,18)
    cottage(2,874,483,1.2,25)
  }
  if(n>=3){
    const stars=[[522,113,12],[610,190,7],[795,78,10],[912,160,7],[670,68,6],[838,203,14],[550,265,9]]
    for(const [i,p] of stars.entries()) star('star'+i,...p)
    dot('moon',726,135,41,paper,{tracks:{y:track(141,126)}})
    land(3,[[362,226],[519,290],[627,259],[745,357],[821,292],[897,318],[975,259]],'#284463')
    land(4,[[362,395],[545,388],[659,420],[728,397],[823,359],[975,384]],ink)
  }
  if(n===3){
    cottage(0,539,408,1.08,2)
    cottage(1,705,419,1.19,10)
    cottage(2,872,389,1.12,18)
  }
  if(n===4){
    cottage(0,704,472,2.31,2)
    for(let i=0;i<4;i++){
      const x=496+i*18,y=461+i*9
      poly('pines'+i,[[-51,0],[0,-210],[51,0]],ink,{x:i>1?x+377:x,y,scale:[1.25,.84,1.17,.74][i]})
    }
    dot('halo',704,373,114,{type:'radial',line:[0,0,110,0],stops:[{at:0,color:amber,opacity:.46},{at:1,color:amber,opacity:0}]},
      {tracks:{scale:track(.8,1.28)}})
  }
  rect('page',219,270,438,540,paper)
  line('rule',217,63,345,1.5,ink)
  label('issue','NIGHT CROSSING',44,49,13,ink,{spacing:2})
  label('folio','0'+n+' / 04',390,49,13,ink,{align:'right',spacing:1})
  const [text,y,size]=[null,['The last ferry\nhas gone.',251,58],['Across the lake,\nthe porch lights\ncome on.',218,51],['One by\none.',248,77],['Yours is\nstill on.',248,73]][n]
  label('verse',text,40,y,size,ink,{weight:400,font:'serif',spacing:-1.5,lineHeight:1.03,entrance:{duration:6,stagger:2,rise:12}})
  for(let i=0;i<4;i++) dot('index'+i,51+22*i,480,i===n-1?7:4,i===n-1?red:ink)
  line('horizon',270,480,238,1,ink)
  dot('sunset',161,480,6,red,{tracks:{x:track(154,389)}})
}
for(let n=0;n<=4;n++) plate(n)
const fresh={genesis:1,title:'Night Crossing',width:960,height:540,fps:24,frames:240,background:ink,layers,audio:source.audio}
const doc=createGroup(validate(fresh),'story',layers.map(l=>l.id),{pivot:[480,270],name:'Night Crossing'})
const frames=phrases(doc,sample)
const labels=['Departure','Across the lake','Three lights','Close-up']
if(frames.length!==labels.length) throw Error('Expected four spoken lines in the sample')
const marked=setGuides(doc,frames.map((frame,i)=>({frame,label:labels[i],share:true})))
const only={timing:['story']}
const info=await brief(marked,only)
const markers=matchGuides(marked,timings(marked).cuts)
const proposal={base:info.base,ops:[{op:'pace',markers}]}
const synced=await propose(marked,proposal,only,sample)
for(const [name,data] of Object.entries({'Crossing.genesis':doc,'Marked.genesis':marked,'Crossing.brief':info,
  'Crossing.proposal':proposal,'Crossing.guides':marked.guides,'Night-Crossing.genesis':synced})){
  writeFileSync('build/'+name+'.json',JSON.stringify(data,null,2)+'\n')
}
