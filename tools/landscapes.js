// Original, deterministic matte paintings for the Afterlight workspace.
import {raster,prism} from '../src/local.js'
import {execFileSync} from 'node:child_process'
import {writeFileSync,existsSync,mkdirSync} from 'node:fs'
mkdirSync('build/atlas',{recursive:true})
const palettes=[
 '151634 673880 e96a80 ffad65 fff3b0 271833 0e0c22',
 '071830 225089 69c8cc fde9bf ffffea 153557 060e22',
 '29102c 822447 e73534 ff7335 ffda78 49102c 160c1b',
 '080e30 343b89 8874cb eabefa d7edff 241843 0b0b26',
 '181833 703e56 d39867 ffd694 fff5d9 4a2838 16101e',
 '041d2b 096369 35a898 bfeeab f8ffdb 0a3948 060f20',
 '28143b b14171 ff8a68 ffd698 fffdd6 57214a 180f28',
 '080c26 133261 245b9b 629eda fffdd9 0e1c40 05081b'
]
export async function landscape(i,filename){
  let state=(i+1)*5557
  const R=()=>((state=Math.imul(1664525,state)+1013904223>>>0)/4294967296)
  const rnd=n=>Math.floor(R()*n),pick=list=>list[rnd(list.length)]
  const [dark,sky,mid,sunset,light,shadow,night]=palettes[i%8].split(' ').map(c=>'#'+c)
  const w=1600,h=900
  const [x,y,r]=({0:[866,338,246],18:[1310,535,644],19:[605,282,94],21:[500,245,142],22:[1140,408,90],23:[834,588,376]})[i]||[440+rnd(760),205+rnd(245),70+rnd(237)]
  let svg='<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900">'
  function gradient(id,colors,radial=false){
    const tag=radial?'radialGradient':'linearGradient'
    svg+='<'+tag+' id="'+id+'" '+(radial?'':'x1="0" y1="0" x2="0" y2="1"')+'>'+
      colors.map((c,j)=>'<stop offset="'+j/(colors.length-1)+'" stop-color="'+c+'"/>').join('')+'</'+tag+'>'
    return 'url(#'+id+')'
  }
  const path=(d,c,o=1)=>svg+='<path fill="'+c+'" opacity="'+o+'" d="M'+d+'Z"/>'
  const circle=(x,y,r,c,o=1)=>svg+='<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+c+'" opacity="'+o+'"/>'
  const line=(x,y,dx,dy,c,width=1,o=1)=>svg+='<path stroke="'+c+'" stroke-width="'+width+'" opacity="'+o+'" d="M'+x+' '+y+'l'+dx+' '+dy+'"/>'
  path('0 0H1600V900H0',gradient('atmosphere',[dark,sky,mid,sunset,light,mid,shadow]))
  for(let n=0;n<2400;n++){
    const a=rnd(w),b=rnd(470),s=R()**6*1.6+.23
    circle(a,b,s,light,R()*(1-b/480))
    if(s>1.79){line(a-5,b,10,0,light,.8,.65);line(a,b-6,0,12,light,.8,.65)}
  }
  for(let n=0;n<4;n++){
    const a=rnd(w),b=rnd(290)
    path(a+' '+b+'l'+(80+rnd(100))+' -40L'+(a+2)+' '+(b+2),light,.65)
  }
  for(let n=50;n>0;n--) circle(x,y,r+n*6,sunset,.006+(51-n)**2*.000016)
  circle(x,y,r+3,light)
  circle(x,y,r,gradient('planet',i%3===2?[light,light,sunset]:[dark,dark,sky,mid,sunset]))
  for(let n=0;n<850;n++){
    const dy=rnd(r*2)-r,l=Math.sqrt(r*r-dy*dy)
    const a=x-l+R()*l*2
    line(a,y+dy,Math.min(x+l-a,2+rnd(170)),0,light,R()*1.8,.015+R()*.058)
  }
  if(i%3!==2){
    circle(x-r*1.42,y-r*.36,r*.116,light)
    circle(x-r*1.45,y-r*.4,r*.107,sky,.92)
  }
  for(let j=0;j<43;j++){
    const a=rnd(2100)-420,b=rnd(390)+130,size=R()**2*480+35
    for(let k=0;k<18;k++){
      const px=a+R()*size,py=b+R()*size*.05,len=R()*size*.74
      path(px+' '+py+'l'+len+' '+(-len*.025)+'l-'+len*.67+' '+(len*.016+R()*3),pick([light,sunset,mid]),R()*.44)
    }
  }
  // A succession of eroded ridges with individually lit rock faces.
  for(let j=0;j<9;j++){
    const near=j>=6,base=505+j*35,peaks=[]
    for(let k=0;k<10;k++){
      const a=rnd(w),s=Math.min(1,Math.abs(a-x)/550)
      const ht=(30+rnd(170))*(.15+s)*(near?1.2:.8)
      peaks.push([a,ht,50+rnd(220),(i+j)%3===0?6:1])
    }
    if(j===5) peaks.push([125,400,155,5],[1450,324,133,6])
    if(j===7) peaks.push([1640,336,216,1],[40,263,220,1])
    const drift=Array.from({length:10},()=>R()*100)
    const points=[]
    for(let a=0;a<=w;a++){
      let height=0
      for(const [center,top,width,power] of peaks)
        height=Math.max(height,top*(1-(Math.abs(center-a)/width)**power))
      let rough=0
      for(let z=0;z<9;z++) rough+=Math.sin(a/(2**z)+drift[z])*(1+z*.55)
      const b=base-height+rough*(.5+height/200)+rnd(4)
      points.push(Math.round(b))
    }
    const tone=[mid,sky,sky,shadow,shadow,shadow,night,night,night][j]
    let d='0 900'
    points.forEach((b,a)=>{d+='L'+a+' '+b})
    const fade=gradient('ridge'+j,[tone,tone,j<4?sunset:j<7?mid:night])
    path(d+'V900',fade,j<4?.36+j*.08:.9)
    for(let a=3;a<w-3;a+=1+rnd(4)){
      const dir=a<x?1:-1,b=points[a],height=base-b
      if(points[a+dir*3]<b+2 || height<9) continue
      const l=R()*height*.77
      path(a+' '+b+'l'+dir*(2+rnd(7))+' 5l'+dir*l*.18+' '+l,near?mid:sunset,R()*.29)
    }
  }
  if(i%2===0){
    for(let k=0;k<6;k++){
      const a=rnd(2)?160+rnd(420):1140+rnd(300),b=620+rnd(80),l=45+rnd(134)
      path(a+' '+b+'l7 -'+l+'l5 0l7 '+l,shadow,.94)
      line(a+9,b-l,0,-24,night,2)
      circle(a+9,b-l-24,2.4,light)
      for(let n=0;n<8;n++) line(a+10,b-rnd(l-10),3,0,sunset,2,R())
    }
  }
  const px=i===0?731:510+rnd(560),py=716
  let ridge='0 900'
  for(let a=0;a<=1600;a+=3){
    const b=py+Math.min(145,Math.abs(px-a)*.24)+rnd(10)+Math.sin(a/49)*5
    ridge+='L'+a+' '+b
    if(rnd(3)===0)path(a+' '+b+'l'+(5+rnd(30))+' -'+rnd(17)+'l32 22',night)
  }
  path(ridge+'V900',night)
  for(let k=0;k<460;k++){
    const a=rnd(w),b=py+Math.abs(px-a)*.24+25+rnd(105)
    path(a+' '+b+'l'+(4+rnd(65))+' -'+rnd(9)+'l-9 4',mid,R()*.46)
  }
  if(i===18){
    // Boost plume and a small sail against the limb of the planet.
    path('710 265L36 570L705 271',light,.7)
    path('736 249L693 267L714 271L705 278',night)
    path('736 249L709 263L698 247L703 267',light)
    circle(702,266,4,light)
    for(let n=0;n<80;n++) circle(701-rnd(24),267+rnd(8),R()*2,light,R())
  }
  if(i===19){
    for(const [a,b,scale] of [[180,720,1.32],[315,655,.57],[1260,690,.92],[1440,695,1.48]]){
      svg+='<g transform="translate('+a+' '+b+') scale('+scale+')">'
      path('-100 100L-25 -410L23 -430L80 100',night)
      path('-25 -410L0 -394L-42 73L-100 100',shadow)
      line(23,-430,46,470,mid,2)
      for(let n=0;n<36;n++) line(rnd(36),-380+rnd(340),0,8,sunset,1.2,R())
      svg+='</g>'
    }
  }
  if(i===21){
    path('0 900V699H1600V900',gradient('water',[sky,shadow,night]))
    for(let j=0;j<900;j++){
      const a=rnd(w),b=rnd(206)
      line(a,700+b,rnd(13)+b/3,0,Math.abs(a-500)<70+rnd(120)?light:mid,1+R()*2,R()*.55)
    }
    path('0 624 Q790 721 1600 624 L1600 643 Q790 740 0 643',night)
    for(let j=0;j<15;j++){
      const a=j*117,b=625+46*Math.sin(a*Math.PI/1600)
      line(a,b,0,200,night,11)
      circle(a,b-2,2,light)
    }
  }
  if(i===22){
    for(const [a,b,k] of [[620,740,1.34],[325,720,.7],[807,690,.48],[924,650,.28]]){
      svg+='<g transform="translate('+a+' '+b+') scale('+k+')">'
      path('-37 20L-7 -218H7L37 20L25 20L0 -158L-25 20',night)
      for(let j=1;j<9;j++){
        line(-3*j,-180+j*19,j*6,19,night,3)
        line(3*j,-180+j*19,-j*6,19,night,3)
      }
      path('-54 -160h106v12h-106',night)
      path('-22 -145v-86h44v86',night)
      path('-119 -357Q-98 -182 45 -217L131 -238Z',night)
      line(-119,-357,250,119,light,2)
      line(-45,-319,106,-67,night,3);line(61,-386,13,115,night,3)
      line(0,-287,61,-99,night,2)
      circle(61,-386,6,night)
      line(61,-386,6,-12,night,2)
      circle(67,-398,2.5,'#ff5125')
      circle(67,-398,8,'#ff5125',.3)
      svg+='</g>'
    }
  }
  if(i===23){
    for(let j=0;j<95;j++){
      const a=rnd(1600),b=850-rnd(128)-Math.max(0,200-Math.abs(a-815)*.65),size=12+rnd(52)
      path(a+' 900V'+b+'h'+size+'V900',pick([dark,night,shadow]))
      line(a+size/2,b,0,-rnd(37),dark,2)
      for(let n=0;n<35;n++) line(a+rnd(size-4),b+5+rnd(180),3,0,pick([mid,light,sunset]),2,R())
    }
  }
  if(i%4!==3&&i!==18&&i!==21&&i!==22){
    svg+='<g transform="translate('+px+' '+(py+6)+') scale('+(i===0?1.25:.73+R())+')">'
    circle(1,-84,9,night)
    path('-9 -81L-14 -71L-20 -44L-16 -40L-10 -57L-12 -25L-8 -24L-12 0L-6 0L1 -25L6 -1L13 1L10 -36L14 -66L8 -79',night)
    path('-8 -77L-25 -52L-40 -25L-30 -29L-15 -20L0 -34L7 -77',shadow)
    path('-9 -80C-31 -71 -32 -91 -51 -77S-95 -79 -115 -65C-86 -75 -76 -52 -47 -68S-34 -59 -11 -65L-37 -29L-10 -39L5 -72L12 -76L8 -81', '#ed3c32')
    path('1 -93L8 -91L11 -82L7 -87L5 -90',light)
    line(12,-70,5,24,sunset,2)
    svg+='</g>'
  }
  const image=await raster(svg+'</svg>')
  const bytes=image.pixels
  for(let k=0;k<bytes.length;k+=4){
    const u=k/4%w/w-.5,v=Math.floor(k/4/w)/h-.5
    const grain=(R()+R()-1)*12
    for(let channel=k;channel<k+3;channel++)
      bytes[channel]=Math.min(255,Math.max(0,bytes[channel]*(1-.53*(u*u+v*v))+grain))
  }
  const png=existsSync('build/png/omega-program')?prism({width:w,height:h,pixels:bytes}):image.asPng()
  const jpg=execFileSync('ffmpeg',['-loglevel','error','-i','pipe:0','-frames:v','1','-q:v','3','-f','mjpeg','pipe:1'],{input:png,maxBuffer:5e6})
  writeFileSync('build/atlas/'+filename+'.jpg',jpg)
}
for(let i=Number(process.argv[2]||0);i<24;i++) await landscape(i,'a'+(i+1))
