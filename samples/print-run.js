// Regenerate an editable motion template from the Phase Shift poster.
// Both still rendering and artwork import run through the native CLI.
import {execFileSync} from 'node:child_process'
import {writeFileSync} from 'node:fs'
import {edit} from '../src/document.js'

const project={
  genesis:1,title:'Print Run',width:960,height:720,frames:96,fps:24,background:'#18191b',layers:[]
}
const ink='#edecdd', signal='#d3fc60'
function label(id,x,y,text,fill=ink){
  project.layers.push({type:'text',id,x,y,text,size:16,font:'mono',fill,weight:700})
}
label('series',40,50,'GENESIS   /   PRINT RUN')
label('edition',822,50,'002   +   ',signal)
label('format',40,680,'04 : 03     OFFSET')
label('folio',806,680,'STUDY   02')
for(const x of [40,920]){
  const id='register'+x
  project.layers.push({type:'ellipse',id,x,y:360,width:10,height:10,fill:signal,locked:true})
}
function curve(a,b,lag){
  return [{frame:lag,value:a,ease:'smooth'},{frame:40+lag,value:b,ease:'smooth'},{frame:80+lag,value:a}]
}
function sheet(i){
  const angle=19-i*6
  return {x:480,y:360,width:528,height:396,tracks:{
    x:curve(480,360+48*i,i*2),
    y:curve(360,390-12*i,i*2),
    rotation:curve(2,angle,i*2)
  }}
}
for(const [i,fill] of ['#5258f6','#fc5e30','#adaaf9','#167664',signal].entries())
  project.layers.push({id:'paper'+i,name:'Paper '+(i+1),type:'rect',fill,...sheet(i)})
const cli=(input,...args)=>execFileSync(process.execPath,['src/cli.js',...args],{input,maxBuffer:8*1024*1024})
const png=cli(undefined,'png','samples/phase.genesis.json','22')
writeFileSync('build/print-run-art.png',png)
const placed=JSON.parse(cli(JSON.stringify(project),'import','-','build/print-run-art.png'))
const result=edit(placed,[{op:'set',id:'image1',values:{name:'Artwork',fit:'cover',...sheet(5)}}])
writeFileSync('build/Print-Run.genesis.json',JSON.stringify(result,null,2)+'\n')
