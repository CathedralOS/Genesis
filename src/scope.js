import {trackCues} from './captions.js'

// Shared CLI and stdio flags. Reject repeated flags as well as mixed modes.
const list={type:'string',multiple:true}
export const scopeOptions={captions:list,layer:list,mask:list,group:list,timing:list,layers:list,layout:list,palette:list,text:list}
export function readScope(values){
  const flags=Object.keys(scopeOptions).filter(name=>values[name]!==undefined)
  if(flags.length>1 || flags.length && values.all) throw Error('Choose one scope only')
  if(!flags.length) return
  const [flag]=flags
  const args=values[flag]
  if(args.length!==1) throw Error('Choose one scope only')
  if(flag==='captions') return {captions:args[0]}
  if(flag==='layer') return args[0]
  if(flag==='group' || flag==='mask') return {[flag]:args[0]}
  const ids=args[0].split(',')
  return flag==='text'?ids:{[flag]:ids}
}

// A local selection shortcut. Bind proposals to exactly the same revision
// and text ID list the browser uses. No extra information goes to a model.
export function resolveScope(doc,scope){
  return scope?.captions===undefined?scope:trackCues(doc,scope.captions).map(c=>c.id)
}
