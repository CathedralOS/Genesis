import {cropWindow,cropDefaults} from '../src/crop.js'
import {DiamondPlus} from 'lucide'

export function cropPanel(box,layer,view,info,url,{field,button,el,start,preview,apply,key}){
  const wrap=el('div',null,'wide crop-source')
  const image=el('img'),region=el('div')
  image.alt=''
  image.draggable=false
  image.src=url
  wrap.style.aspectRatio=info.width+'/'+info.height
  wrap.style.maxWidth=Math.max(1,180*info.width/info.height)+'px'
  wrap.title='Drag to frame the image'
  wrap.append(image,region)
  box.append(wrap)
  function outline(pose){
    const {x,y,w,h}=cropWindow(pose,info)
    Object.assign(region.style,{left:x*100+'%',top:y*100+'%',width:w*100+'%',height:h*100+'%'})
  }
  outline(view)
  const label=(k,name)=>name+(layer.tracks?.[k]?' ◆':'')
  field(box,label('cropX','Crop X %'),view.cropX,cropX=>apply({cropX}),{step:1})
  field(box,label('cropY','Crop Y %'),view.cropY,cropY=>apply({cropY}),{step:1})
  field(box,label('cropZoom','Zoom ×'),view.cropZoom,cropZoom=>apply({cropZoom}),{step:.05})
  const reset=button('Center at 1× at this frame',null,()=>apply(cropDefaults))
  reset.textContent='Reset'
  reset.className='crop-reset'
  const add=button('Key all three crop properties',DiamondPlus,key)
  add.append('Key crop')
  add.id='key-crop'
  box.append(reset,add,el('small','Drag the frame above. Zoom from 1× to 10×.','wide'))
  const [xInput,yInput]=box.querySelectorAll('input')
  let drag
  wrap.onpointerdown=e=>{
    if(box.disabled || e.button!==0 || drag) return
    if(!start()) return
    const {w,h}=cropWindow(view,info)
    const {width,height}=wrap.getBoundingClientRect()
    if(w===1 && h===1) return
    wrap.setPointerCapture(e.pointerId)
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,dx:width*(1-w),dy:height*(1-h)}
  }
  wrap.onpointermove=e=>{
    if(drag?.id!==e.pointerId) return
    const pan=(value,distance,room)=>!distance || room<.01?value:Math.max(0,Math.min(100,Math.round(100*(value+100*distance/room))/100))
    const cropX=pan(view.cropX,e.clientX-drag.x,drag.dx),cropY=pan(view.cropY,e.clientY-drag.y,drag.dy)
    xInput.value=cropX
    yInput.value=cropY
    const next={}
    if(cropX!==view.cropX) next.cropX=cropX
    if(cropY!==view.cropY) next.cropY=cropY
    drag.next=Object.keys(next).length?next:null
    outline({...view,...next})
    preview(drag.next)
  }
  wrap.onpointerup=e=>{
    if(drag?.id!==e.pointerId) return
    const {next}=drag
    drag=null
    if(next) apply(next)
  }
  wrap.onlostpointercapture=e=>{
    if(drag?.id!==e.pointerId) return
    drag=null
    xInput.value=view.cropX
    yInput.value=view.cropY
    outline(view)
    preview()
  }
}
