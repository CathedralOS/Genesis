import {build} from 'esbuild'
import {readFileSync,writeFileSync} from 'node:fs'
const read=p=>readFileSync(p,'utf8')
for(const live of [false,true]){
  const js=await build({entryPoints:['workbench/app.js'],bundle:true,write:false,loader:{'.wasm':'binary'},define:{LIVE:String(live)},format:'iife',target:'es2022',minify:true,legalComments:'inline'})
  const html=read('workbench/index.html').replace('/*STYLE*/',()=>read('workbench/style.css'))
    .replace('/*SCRIPT*/',()=>js.outputFiles[0].text.replaceAll('</script','<\\/script'))
  const file=live?'build/Genesis-live.html':'build/Genesis.html'
  writeFileSync(file,html+'\n<!-- Icons from Lucide\n'+read('node_modules/lucide/LICENSE')+'-->')
  console.log('Built '+file)
}
