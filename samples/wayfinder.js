// Reusable title graphic. All timing, paths and lettering remain editable.
// Run after samples/afterglow.js for the assembled landscape examples.
import {writeFileSync,mkdirSync} from 'node:fs'
import {brief,createGroup,edit,propose,validate} from '../src/document.js'
import {insert} from '../src/transfer.js'
import {load,motion} from '../src/local.js'

const sample=motion()
const layers=[]
const add=(id,type,x,y,fill,extra)=>layers.push({id,type,x,y,fill,...extra})
function keys(...values){
  return values.map(([frame,value,ease='smooth'])=>({frame,value,ease}))
}
const gradient=(line,...stops)=>({type:'linear',line,stops:stops.map(([at,color,opacity=1])=>({at,color,opacity}))})
const cream='#fff7e2',gold='#ffcb6c',ink='#09142b'
const span=(first,fadeIn=8,last=89,fadeOut=8)=>({first,last,fadeIn,fadeOut})
function stroke(id,points,color,width,extra={}){
  add(id,'path',0,0,'none',{points,stroke:color,strokeWidth:width,...extra})
}
// The outer shape grows from the badge to expose the title and graph.
const glass=gradient([68,664,762,741],[0,'#172441',.99],[.42,'#10192f',.94],[.81,'#19223c',.79],[1,'#384464',.59])
const trim=gradient([56,600,750,740],[0,cream,.66],[.58,'#ffffff',.12],[1,'#ffc675',.45])
const right=[[748,600],[772,624],[772,739]]
const tracks={}
right.forEach(([x,y],i)=>tracks['point:'+(i+1)]=keys([0,[x-560,y]],[20,[x,y],'hold'],[78,[x,y]],[94,[x-560,y]]))
add('panel','path',0,0,glass,{closed:true,stroke:trim,strokeWidth:1.5,points:[[55,600],...right,[55,739]],tracks})
const facet=gradient([0,-50,0,50],[0,'#fff4b3'],[.46,gold],[1,'#ff7748'])
add('badge','rect',125,669.5,facet,{width:94,height:94,radius:47,tracks:{
  scale:keys([0,.22],[13,1.06],[20,1],[80,1],[96,.22])}})
const icon=[[91,683],[110,655],[119,667],[132,644],[159,683]]
stroke('peaks',icon,ink,4,{draw:12,drawEase:'ease-out',span:span(6,2,91,8)})
stroke('trail',[[103,687],[117,687],[124,680],[139,680],[148,690]],ink,3,{draw:10,span:span(11,3)})
add('beacon','ellipse',148,645,ink,{width:10,height:10,span:span(9,7)})
stroke('divider',[[193,634],[193,705]],'#d0deef',1,{opacity:.35,span:span(11)})
add('series','text',218,648,gold,{text:'TRAIL JOURNAL   /   03',size:16,font:'mono',weight:700,spacing:2.6,
  entrance:{duration:9,rise:7},span:span(12,0,84,7)})
add('location','text',215,704,cream,{text:'Sunset Ridge',size:51,weight:700,spacing:-1.6,
  entrance:{duration:11,rise:12},span:span(14,0,83,9)})
const points=[[576,701],[591,692],[598,695],[616,681],[625,688],[632,683],[646,689],[674,663],[681,667],[693,653],[701,658],[709,647],[720,656],[729,653],[749,673]]
const chart=gradient([0,654,0,713],[0,gold,.49],[1,'#ff9568',0])
add('profile','path',0,0,chart,{points:[...points,[749,714],[576,714]],closed:true,span:span(28,9,79,7)})
for(let i=0;i<3;i++){
  const y=670+20*i
  stroke('guide'+i,[[576,y],[749,y]],cream,1,{opacity:.19,span:span(18,6,79,6)})
}
stroke('ascent',points,gold,2.4,{draw:19,drawEase:'smooth',span:span(19,2,80,6)})
add('peak','ellipse',709,647,cream,{width:8,height:8,span:span(32,4,79,4)})
add('pulse','ellipse',709,647,'none',{width:12,height:12,stroke:gold,strokeWidth:1,span:span(32,3,79,5),
  tracks:{scale:keys([32,.6],[54,2.5,'hold'],[55,.6],[78,2.5]),opacity:keys([32,1],[54,0,'hold'],[55,1],[78,0])}})
add('altitude','text',576,649,cream,{text:'2,840 M',font:'mono',size:19,weight:700,spacing:1.1,span:span(20,8,79,6)})
const border=gradient([0,0,220,0],[0,gold],[.55,'#ff8555'],[1,'#f73164'])
stroke('accent',[[56,600],[212,600]],border,4,{draw:15,span:span(1,2,91,8),tracks:{
  strokeLine:keys([0,[0,0,220,0]],[49,[64,0,326,0]],[96,[0,0,220,0]])}})
const base={genesis:1,title:'Wayfinder',width:1200,height:800,background:ink,transparent:true,fps:24,frames:97,layers}
const group=createGroup(base,'wayfinder',layers.map(l=>l.id),{pivot:[55,739],name:'Wayfinder · Lower third'})
const overlay=edit(group,[{op:'set',id:'wayfinder',values:{
  tracks:{y:keys([0,796,'ease-out'],[15,739],[81,739,'ease-in'],[96,796])},span:span(0,8,96,8)}}])
const scope=['series','location','altitude']
const {base:revision}=await brief(overlay,scope)
const translation={base:revision,ops:['DIARIO DE RUTA  /  03','Cresta del Sol','2840 M'].map((text,i)=>({op:'set',id:scope[i],values:{text}}))}
const translated=await propose(overlay,translation,scope)
const withTitle=(title,scene,graphic)=>({...insert(load('build/'+scene+'.genesis.json'),graphic,'wayfinder',sample).doc,title})
mkdirSync('build',{recursive:true})
function save(doc){
  validate(doc)
  writeFileSync('build/'+doc.title+'.genesis.json',JSON.stringify(doc).replaceAll('},{"id":','},\n{"id":')+'\n')
}
save(overlay)
save({...translated,title:'Wayfinder-ES'})
writeFileSync('build/Wayfinder-ES.proposal.json',JSON.stringify(translation,null,2)+'\n')
save(withTitle('Sunset-Ridge','Afterglow',overlay))
save(withTitle('Cresta-del-Sol','Blue-hour',translated))
