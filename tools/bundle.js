import {build} from 'esbuild'
import {readFileSync, writeFileSync} from 'node:fs'
const js=await build({entryPoints:['web/app.js'],bundle:true,write:false,loader:{'.wasm':'binary'},format:'iife',target:'es2022',minify:true,legalComments:'inline'})
const read=path=>readFileSync(path,'utf8')
const license=read('node_modules/lucide/LICENSE')
const html=read('web/index.html').replace('/*STYLE*/',()=>read('web/style.css'))
  .replace('/*SCRIPT*/',()=>js.outputFiles[0].text.replaceAll('</script','<\\/script'))
writeFileSync('build/Layers.html',html+'\n<!-- Icons from Lucide\n'+license+'-->')
console.log('Built standalone build/Layers.html')
