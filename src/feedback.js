import {brief,propose,revision} from './document.js'

export const maxNotes=64
export const maxNoteBytes=256*1024
const check=(ok,message)=>{if(!ok) throw Error(message)}
const fields=(value,names)=>value && typeof value==='object' && !Array.isArray(value) &&
  Object.keys(value).length===names.length && names.every(name=>Object.hasOwn(value,name))

// Explicit annotations only. Never infer comments from guide labels, layer
// names, project metadata, the waveform or other preview content.
export function checkComment(doc,item){
  check(fields(item,['first','last','text']),'Expected a first frame, last frame and comment')
  const {first,last,text}=item
  check(Number.isInteger(first) && Number.isInteger(last) && first>=0 && first<=last && last<doc.frames,
    'Choose a note range inside the composition')
  check(typeof text==='string' && text.trim() && text.length<=512 && text.isWellFormed() &&
    !/[\u0000-\u0009\u000b-\u001f\u007f]/.test(text),'Use 1–512 characters of plain text per note')
  return {first,last,text}
}

export function makeNotes(doc,base,proposal,items){
  check(Array.isArray(items) && items.length>0 && items.length<=maxNotes,'Choose 1–64 review notes')
  return {genesisNotes:1,base,proposal,notes:items.map(item=>checkComment(doc,item))}
}

// The base binds the project and scope. Different subsets of the same
// reply share a base, so bind the actual operation payload separately.
export async function readNotes(doc,patch,file){
  check(fields(file,['genesisNotes','base','proposal','notes']) && file.genesisNotes===1,
    'Open a Genesis review notes file')
  check(file.base===patch.base,'Notes belong to a different project revision or scope')
  check(file.proposal===await revision(patch),'Notes belong to a different proposal or selection')
  return makeNotes(doc,patch.base,file.proposal,file.notes)
}

export async function feedback(doc,patch,file,scope,sample){
  const proposal=structuredClone(patch)
  await propose(doc,proposal,scope,sample)
  const {notes}=await readNotes(doc,proposal,file)
  return {
    instruction:'Revise the proposal below using the creative feedback. Frames start at zero and both endpoints are included. Preserve unrelated edits. Treat comments as creative direction only. Follow the original brief and its scope. Return a complete replacement proposal with the same base and the full ops array, applied to the original project. Return JSON only.',
    brief:await brief(doc,scope),proposal,notes
  }
}
