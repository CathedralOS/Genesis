// A table carries the same narrow values as a variants file. Reserved
// headers contain spaces, so they can never collide with template field keys.
import {maxReply,maxVariants,reviewBatch} from './template.js'

export const nameColumn='Variant name'
export const baseColumn='Genesis base'
export const maxColumns=66
const requireTable=(ok,message)=>{if(!ok) throw Error(message)}
const checkSize=text=>requireTable(typeof text==='string' && text.length<=maxReply &&
  new TextEncoder().encode(text).length<=maxReply,'Table exceeds 4 MiB')

// Accept commas or tabs, double-quoted cells and doubled literal quotes.
// A quoted newline is data. All newline conventions become LF in the editor.
export function parseTable(text,delimiter){
  checkSize(text)
  text=text.replace(/^\ufeff/,'').replace(/\r\n?/g,'\n')
  delimiter??=text.split('\n',1)[0].includes('\t')?'\t':','
  requireTable(delimiter===',' || delimiter==='\t','Use CSV or tab-separated text')
  let i=0
  const records=[]
  while(i<text.length){
    requireTable(records.length<=maxVariants,'Use a header and up to 32 variants')
    const record=[]
    for(;;){
      const where='Row '+(records.length+1)+', column '+(record.length+1)
      requireTable(record.length<maxColumns,'Use up to 66 columns')
      let value=''
      if(text[i]==='"'){
        i++
        for(;;){
          const end=text.indexOf('"',i)
          requireTable(end!==-1,where+' · Missing closing quote')
          value+=text.slice(i,end)
          requireTable(value.length<=1024,where+' · Cell is too long')
          i=end+1
          if(text[i]!=='"') break
          value+='"'
          i++
        }
        requireTable(i===text.length || text[i]==='\n' || text[i]===delimiter,where+' · Unexpected text after closing quote')
      }else{
        const start=i
        while(i<text.length && text[i]!==delimiter && text[i]!=='\n'){
          requireTable(text[i]!=='"',where+' · Quote the entire cell and double literal quotes')
          i++
        }
        value=text.slice(start,i)
      }
      requireTable(value.length<=1024 && !/[\x00-\x09\x0b-\x1f]/.test(value),where+' · Use plain text up to 1024 characters')
      record.push(value)
      if(i===text.length || text[i++]==='\n') break
    }
    requireTable(!records.length || record.length===records[0].length,
      'Row '+(records.length+1)+' · Expected '+records[0]?.length+' columns, got '+record.length)
    records.push(record)
  }
  requireTable(records.length,'The table is empty')
  return records
}

// Empty cells inherit the master. A single backslash explicitly clears a
// one-line string. Prefix literal backslashes and formula-like strings so
// an exported value is never intended as a spreadsheet instruction.
function formulaLike(text){
  return /^[\s\p{Cf}]*[=+@\-＝＋＠－]/u.test(text)
}
export function displayCell(value){
  if(value===undefined) return ''
  return (value==='' || value.startsWith('\\'))?'\\'+value:value
}
export function readCell(text){
  if(!text) return undefined
  return (text==='\\' || text.startsWith('\\\\'))?text.slice(1):text
}
export function tableHeaders(brief){
  return [nameColumn,...brief.fields.map(f=>f.key)]
}
export function tableRows(brief,variants){
  return variants.map(({name,values})=>[displayCell(name),...brief.fields.map(({key})=>
    displayCell(Object.hasOwn(values,key)?values[key]:undefined))])
}
export function rowsToBatch(brief,rows){
  return {base:brief.base,variants:rows.map(cells=>{
    requireTable(cells.length===brief.fields.length+1,'Check the column count')
    const values={}
    for(const [i,{key}] of brief.fields.entries()){
      const value=readCell(cells[i+1])
      if(value!==undefined) values[key]=value
    }
    return {name:readCell(cells[0])??'',values}
  })}
}

function unguard(value){
  return value.startsWith('\\') && formulaLike(value.slice(1))?value.slice(1):value
}
function quote(value){
  if(formulaLike(value)) value='\\'+value
  return '"'+value.replaceAll('"','""')+'"'
}
export function batchCsv(prepared,batch){
  reviewBatch(prepared,batch)
  const {brief}=prepared
  const data=[[...tableHeaders(brief),baseColumn],...tableRows(brief,batch.variants).map(row=>[...row,'g1:'+batch.base])]
  const text='\ufeff'+data.map(row=>row.map(quote).join(',')).join('\r\n')+'\r\n'
  checkSize(text)
  return text
}

// Only the manual table editor can stage external, unbound data. Stale
// revisions always fail, including a single bad row mixed into a new file.
export function importTable(brief,text,{manual=false}={}){
  const [header,...data]=parseTable(text)
  requireTable(data.length,'Add at least one variant below the header')
  const columns=tableHeaders(brief)
  const index=header.indexOf(baseColumn)
  const bound=index!==-1
  requireTable(bound || manual,'Missing Genesis base. Review external data in the Table editor.')
  requireTable(header.includes(nameColumn),'Include a Variant name column')
  requireTable(new Set(header).size===header.length,'Use each column only once')
  for(const key of header) requireTable(columns.includes(key) || key===baseColumn,'Unknown table column · '+key)
  const order=columns.map(key=>header.indexOf(key))
  const rows=data.map((cells,i)=>{
    requireTable(!bound || cells[index]==='g1:'+brief.base,'Stale variants in row '+(i+2)+'. Export a fresh table.')
    return order.map(j=>j===-1?'':bound?unguard(cells[j]):displayCell(cells[j] || undefined))
  })
  return {bound,rows}
}

export function parseBatch(brief,text){
  if(text.trimStart().startsWith('{')) return JSON.parse(text)
  return rowsToBatch(brief,importTable(brief,text).rows)
}

// Pasting a rectangular block is a draft edit. Check its complete extent
// before changing any cells, then keep the original rows intact for undo.
export function pasteCells(rows,r,c,text){
  const block=parseTable(text,'\t')
  const width=rows[0].length
  requireTable(r>=0 && r+block.length<=maxVariants && c>=0 && c+block[0].length<=width,
    'Paste must fit within the columns and 32 variants')
  const draft=rows.map(row=>row.slice())
  while(draft.length<r+block.length) draft.push(Array(width).fill(''))
  for(const [y,record] of block.entries()) for(const [x,cell] of record.entries())
    draft[r+y][c+x]=displayCell(cell || undefined)
  return draft
}
