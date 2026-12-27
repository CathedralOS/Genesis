// Three live copies of Phase Shift. Use the same review routine as the UI
// so the motion-only panel always comes from a replayable selection.
import {mkdirSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {load} from '../src/local.js'
import {positionLayer,validate} from '../src/document.js'
import {reviewProposal} from '../src/review.js'

const read=name=>load(fileURLToPath(new URL('./'+name+'.json',import.meta.url)))
const original=validate(read('phase.genesis'))
const review=await reviewProposal(original,read('pulse.proposal'),'sun')
const motion=await review.select([2])

const ink='#17181c',paper='#f6f6f2',lime='#dbfc79',gray='#a3a4b1'
const layers=[]
const label=(id,x,y,text,size,fill,extra={})=>layers.push({id,type:'text',x,y,text,size,fill,...extra})
const box=(id,x,y,width,height,fill)=>layers.push({id,type:'rect',x,y,width,height,fill})
const mono={font:'mono',spacing:1}
label('heading',36,54,'Genesis',31,paper,{weight:700,spacing:-1})
label('section',182,51,'PROPOSAL REVIEW',16,gray,mono)
label('details',1524,51,'PHASE SHIFT    /    30 FPS',16,gray,{...mono,align:'right'})
const panels=[
  [original,'original','Original','Solar disc'],
  [review.full,'proposal','Proposal','New color and motion'],
  [motion.doc,'selection','Selection','Motion only']
]
for(const [i,[doc,id,title,note]] of panels.entries()){
  const x=36+i*504
  box(id+'Page',x+240,268,480,360,doc.background)
  for(const layer of doc.layers){
    const copy=positionLayer(layer,.4,[0,0],x,88)
    layers.push({...copy,id:id+'_'+layer.id})
  }
  label(id+'Number',x,502,'0'+(i+1),19,i===2?lime:gray,mono)
  label(id+'Title',x+47,503,title,25,i===2?lime:paper,{weight:700})
  label(id+'Note',x+47,533,note,18,gray)
}
const board=validate({genesis:1,title:'Genesis — Proposal review',width:1560,height:568,
  fps:original.fps,frames:original.frames,background:ink,layers})
mkdirSync('build',{recursive:true})
for(const [name,value] of [['Review.genesis',board],['Motion-only.genesis',motion.doc],['Motion-only.proposal',motion.patch]]){
  writeFileSync('build/'+name+'.json',JSON.stringify(value,null,2)+'\n')
}
