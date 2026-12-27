// Run after afterglow.js and wayfinder.js. Both language versions use
// identical IDs, so the same placement settings work for either one.
import {writeFileSync} from 'node:fs'
import {brief,propose} from '../src/document.js'
import {load} from '../src/local.js'
import {reframe} from '../src/reframe.js'

const plans={
  Story:{width:720,height:1280,dx:-80,zoom:145},
  Square:{width:1080,height:1080,dx:-68,zoom:120},
  Wide:{width:1280,height:720,dx:0,zoom:100}
}

const write=(name,value)=>writeFileSync('build/'+name+'.json',JSON.stringify(value,null,2)+'\n')
for(const [name,{width,height,dx,zoom}] of Object.entries(plans)){
  const plan={reframe:1,width,height,base:{mode:'fill',dx},overrides:[
    {id:'wayfinder',mode:'fit',anchor:'bottom-left',zoom,dx:name==='Wide'?20:0,dy:name==='Story'?-24:0}
  ]}
  write(name+'.reframe',plan)
  for(const [file,suffix] of [['Sunset-Ridge',''],['Cresta-del-Sol','-ES']]){
    const source=load('build/'+file+'.genesis.json')
    write(name+suffix+'.genesis',reframe(source,plan))
  }
}

// Bind this example reply to the vertical version after placement.
const vertical=load('build/Story.genesis.json')
const ids=['series','location','altitude']
const request=await brief(vertical,ids)
const copy=['CARNET DE ROUTE / 03','Crête du Soleil','2 840 M']
const reply={base:request.base,ops:ids.map((id,i)=>({op:'set',id,values:{text:copy[i]}}))}
write('Story.brief',request)
write('Story-FR.proposal',reply)
write('Story-FR.genesis',await propose(vertical,reply,ids))
