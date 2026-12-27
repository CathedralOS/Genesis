// Run samples/series.js first, or use the Field Notes files in the source ZIP.
import {existsSync,mkdirSync,writeFileSync} from 'node:fs'
import {validate} from '../src/document.js'
import {load} from '../src/local.js'
import {prepareTemplate} from '../src/template.js'
import {batchCsv} from '../src/table.js'

const path=existsSync('build/Field-Notes.genesis.json')?'build/':'samples/'
const master=validate(load(path+'Field-Notes.genesis.json'))
const prepared=await prepareTemplate(master,load(path+'Series.template.json'))
const series=load(path+'Series.variants.json')
const variants=[
  ...series.variants,
  {name:'Cime',values:{Title:'Cime',Subtitle:'Le soir tombe, le lac miroite',Issue:'Nº 04',Month:'09 / 26',Paper:'#ffd394',Cover:'Alpine'}},
  {name:'Jardín',values:{Title:'Jardín',Subtitle:'Peces bajo los nenúfares',Issue:'Nº 05',Month:'10 / 26',Paper:'#99e1e3',Cover:'Garden'}},
  {name:'Porta',values:{Title:'Porta',Subtitle:'Una soglia chiamata "mare"',Issue:'Nº 06',Month:'11 / 26',Paper:'#fcbfd7',Cover:'Ocean'}}
]
mkdirSync('build',{recursive:true})
const save=(file,data)=>writeFileSync('build/'+file,data)
save('Series.variants.csv',batchCsv(prepared,series))
save('Editions.variants.csv',batchCsv(prepared,{base:series.base,variants}))
save('Editions.variants.json',JSON.stringify({base:series.base,variants},null,2)+'\n')
