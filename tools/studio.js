import {build} from 'esbuild'
import {readFileSync,writeFileSync} from 'node:fs'
const read=p=>readFileSync(p,'utf8')
import './atlas.js'
const dir='build/atlas/'
const sample=read(dir+'afterlight.genesis')
const media=sample.split('\n').filter(line=>line.startsWith('media ')).map(line=>line.split(' ')[3]).map(f=>f+' '+readFileSync(dir+f).toString('base64')).join('\n')
for(const live of [false,true]){
  const js=await build({entryPoints:['studio/app.js'],bundle:true,write:false,loader:{'.wasm':'binary'},define:{LIVE:String(live)},format:'iife',target:'es2022',minify:true,legalComments:'inline'})
  const html=read('studio/index.html').replace('/*STYLE*/',()=>read('studio/style.css'))
    .replace('/*SAMPLE*/',()=>live?'':sample+'\n'+media)
    .replace('/*SCRIPT*/',()=>js.outputFiles[0].text.replaceAll('</script','<\\/script'))
  const file=live?'build/Library-live.html':'build/Library.html'
  writeFileSync(file,html+'\n<!-- Icons from Lucide\n'+read('node_modules/lucide/LICENSE')+'-->')
  console.log('Built '+file)
}
