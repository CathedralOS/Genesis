import {createElement, Type, Eraser, ChevronDown, ChevronRight, ChevronLeft, GitBranch, GitFork, Plus, FolderOpen, Clapperboard, Layers, Workflow, Film, Trash2, RotateCcw, Undo2, Redo2, Download, Play, Pause, SkipBack, SkipForward, Maximize, Columns2, Check, Link2, Scissors, X, TriangleAlert, Upload, Clock3, Pin, ArrowRight, ArrowLeft, FileText, Ellipsis, Save, Images, FolderPlus, Keyboard, Search, Folder, Library, CircleCheck, Image, AudioLines, Grid2X2, List, LayoutGrid, Square, SlidersHorizontal, Copy, FileImage, ArrowUpRight, CornerDownRight, PanelRight, PanelLeft, PenLine, ArrowDownToLine, Expand, ChevronsLeftRight, Volume2, FolderInput, GripVertical, ZoomIn, ZoomOut, Archive, ArchiveRestore, Move, CirclePlay, PlusCircle, Box, Info, Inbox, HardDrive, ArrowUpDown, Circle, CircleX, MoveRight, Scan, Brush, Eye, Settings2, ExternalLink} from 'lucide'
const shapes={Type,Eraser,ChevronDown,ChevronRight,ChevronLeft,GitBranch,GitFork,Plus,FolderOpen,Clapperboard,Layers,Workflow,Film,Trash2,RotateCcw,Undo2,Redo2,Download,Play,Pause,SkipBack,SkipForward,Maximize,Columns2,Check,Link2,Scissors,X,TriangleAlert,Upload,Clock3,Pin,ArrowRight,ArrowLeft,FileText,Ellipsis,Save,Images,FolderPlus,Keyboard,Search,Folder,Library,CircleCheck,Image,AudioLines,Grid2X2,List,LayoutGrid,Square,SlidersHorizontal,Copy,FileImage,ArrowUpRight,CornerDownRight,PanelRight,PanelLeft,PenLine,ArrowDownToLine,Expand,ChevronsLeftRight,Volume2,FolderInput,GripVertical,ZoomIn,ZoomOut,Archive,ArchiveRestore,Move,CirclePlay,PlusCircle,Box,Info,Inbox,HardDrive,ArrowUpDown,Circle,CircleX,MoveRight,Scan,Brush,Eye,Settings2,ExternalLink}
export const $=s=>document.querySelector(s)
export const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
export function icon(name,size=16){
  const [tag,attrs,paths]=shapes[name]
  return createElement([tag,{...attrs,width:size,height:size,'stroke-width':1.75,'aria-hidden':'true'},paths]).outerHTML
}
export const btn=(action,shape,label='',cls='',title=label,disabled=false)=>'<button type="button" data-do="'+esc(action)+'" class="'+cls+'" title="'+esc(title)+'" aria-label="'+esc(title)+'" '+(disabled?'disabled':'')+'>'+(shape?icon(shape):'')+(label?'<span>'+esc(label)+'</span>':'')+'</button>'
export const key=prefix=>prefix+Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('')
export const usd=cents=>'$'+(cents/100).toFixed(2)
export const pad=n=>String(n).padStart(2,'0')
export const clamp=(n,min,max)=>Math.max(min,Math.min(max,n))
export const dialog=$('#dialog')
let timer
export function notify(message){
  clearTimeout(timer)
  $('#toast').textContent=message
  $('#toast').hidden=false
  timer=setTimeout(()=>$('#toast').hidden=true,3300)
}
export function error(e){
  if(e.name==='AbortError') return
  if(dialog.open){
    $('#issue').textContent=e.message||e
    $('#issue').hidden=false
  }else notify(e.message||e)
}
export function modal(title,body,ok='',action,cls=''){
  dialog.className=cls
  dialog.innerHTML='<form><div class="modal-head"><strong>'+esc(title)+'</strong>'+btn('close','X','','','Close')+'</div><div id="issue" class="warn" hidden></div><article>'+body+'</article>'+
    (ok?'<footer>'+btn('close',null,'Cancel','outline')+'<button id="submit" type="submit" class="primary">'+esc(ok)+'</button></footer>':'')+'</form>'
  $('dialog form').onsubmit=async e=>{
    e.preventDefault()
    if(!action||$('#submit').disabled) return
    const submit=$('#submit')
    submit.disabled=true
    try{await action()}catch(e){error(e)}finally{submit.disabled=false}
  }
  if(!dialog.open) dialog.showModal()
}
export function download(name,data){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(data instanceof Blob?data:new Blob([data],{type:'text/plain;charset=utf-8'}))
  a.download=name
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
export const input=(label,id,value,type='text',attrs='')=>'<label>'+esc(label)+'<input required id="'+id+'" type="'+type+'" value="'+esc(value)+'" '+attrs+'></label>'
export const select=(label,id,values,pick)=>'<label>'+esc(label)+'<select id="'+id+'">'+values.map(([k,v])=>'<option value="'+esc(k)+'" '+(k===pick?'selected':'')+'>'+esc(v)+'</option>').join('')+'</select></label>'
export const fmt=s=>Math.floor(s/60)+':'+pad(Math.floor(s%60))
