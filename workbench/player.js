import {engine,buffer} from '../studio/audio.js'
import {$,clamp,error,icon} from '../studio/ui.js'
import {duration,time} from './panels.js'
import {schedule} from './render.js'
import {sounds,level} from './sound.js'

export function player(s){
  const current=()=>s.p.nodes.get(s.id)
  let token=0,serial=0,rendering=false
  function stop(){
    token++
    s.play?.stop()
    s.play=null
    if($('[data-do=play]')) $('[data-do=play]').innerHTML=icon('Play')
  }
  function cursor(){
    const n=current(),pos=100*s.t/duration(s.p,n)
    if($('#seek')){
      $('#time').textContent=time(s.t)
      $('#seek').value=s.t
    }
    if($('#tracks')){
      const x=49+s.t*s.px
      $('#tracks .cursor').style.left=x+'px'
      if(s.play&&x>$('#tracks').scrollLeft+$('#tracks').clientWidth) $('#tracks').scrollLeft=x-80
    }
    if($('#wave')){
      $('#wave .cursor').style.left=pos+'%'
      const [a,b]=s.selection??[0,0],d=duration(s.p,n)
      $('#selection').hidden=!s.selection
      $('#selection').style.left=100*a/d+'%'
      $('#selection').style.width=100*(b-a)/d+'%'
      $('#interval').textContent=s.selection?time(a)+' — '+time(b)+'    /    '+time(b-a):n.op==='audio'?'Drag across the waveform to select a range.':'Click to seek.'
      const trim=$('[data-do=trim]')
      if(trim) trim.disabled=!s.selection
    }
  }
  async function seek(t){
    const n=current(),target=$('#picture')
    if(!target||!n) return
    s.t=clamp(t,0,duration(s.p,n))
    cursor()
    if(n.type==='audio') return
    const seq=++serial
    if(rendering) return
    rendering=true
    try{
      const img=await s.draw(n.id,Math.floor(s.t*s.p.fps+1e-6),n.strokes?8192:1600)
      if(target.isConnected){
        target.width=img.width;target.height=img.height
        target.getContext('2d').drawImage(img,0,0)
        if(s.zoom&&n.strokes) target.style.width=img.width*s.zoom+'px'
      }
    }catch(e){error(e)}finally{
      rendering=false
      if(seq!==serial&&$('#picture')) seek(s.t)
    }
  }
  async function play(){
    if(s.play) return stop()
    const n=current(),id=++token,ctx=engine()
    await ctx.resume()
    const [a,b]=s.selection??[0,duration(s.p,n)]
    if(s.t<a||s.t>=b-.001) s.t=a
    const t=s.t,handle=await schedule(ctx,s.p,n,t,b-t)
    if(id!==token) return handle.stop()
    s.play=handle
    $('[data-do=play]').innerHTML=icon('Pause')
    const tick=()=>{
      if(id!==token) return
      const now=t+ctx.currentTime-handle.start
      seek(Math.min(now,b))
      if(now<b) requestAnimationFrame(tick)
      else stop()
    }
    tick()
  }
  async function wave(target,n){
    const ctx=target.getContext('2d'),w=target.width,h=target.height,d=duration(s.p,n)
    const plan=sounds(s.p,n)
    ctx.fillStyle='#73dcbf'
    const peaks=new Float32Array(w)
    for(const seg of plan){
      const sound=await buffer(seg.file)
      if(!target.isConnected) return
      const data=sound.getChannelData(0),rate=sound.sampleRate
      const start=Math.round(seg.offset*rate),end=Math.min(data.length,start+Math.round(seg.length*rate))
      for(let i=start;i<end;i+=Math.max(1,Math.floor((end-start)/(w*120)))){
        const t=(i-start)/rate,x=Math.floor((seg.at+t)*w/d)
        peaks[x]=Math.max(peaks[x],Math.abs(data[i])*level(seg,t+seg.from))
      }
    }
    for(let x=0;x<w;x++){
      const v=Math.max(1,Math.min(1,peaks[x])*h*.94)
      ctx.fillRect(x,(h-v)/2,1,v)
    }
  }
  async function mini(target,n){
    if(n.type==='audio') return wave(target,n)
    const img=await s.draw(n.id,0,400)
    const {width:w,height:h}=target
    const k=(target.id==='preview'?Math.min:Math.max)(w/img.width,h/img.height)
    target.getContext('2d').drawImage(img,(w-img.width*k)/2,(h-img.height*k)/2,img.width*k,img.height*k)
  }
  function paint(){
    if($('#picture')){
      if(current().type==='audio') wave($('#picture'),current()).catch(error)
      seek(s.t)
    }
    if($('#preview')) mini($('#preview'),current()).catch(error)
    const observer=new IntersectionObserver(entries=>{
      for(const {target,isIntersecting} of entries) if(isIntersecting&&target.isConnected){
        observer.unobserve(target)
        mini(target,s.p.nodes.get(target.dataset.mini)).catch(error)
      }
    })
    s.observer?.disconnect();s.observer=observer
    for(const el of document.querySelectorAll('[data-mini]')) observer.observe(el)
  }
  return {paint,seek,stop,play,cursor}
}
