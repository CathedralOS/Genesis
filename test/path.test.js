import {test} from 'node:test'
import assert from 'node:assert/strict'
import {atFrame,brief,edit,propose,validate} from '../src/document.js'
import {motion,load,raster} from '../src/local.js'
import {svg} from '../src/render.js'
import {pathData,strokeData,splitAfter} from '../src/path.js'
import {rangeGesture} from '../web/range.js'
import {blank} from './artwork.js'
import {spawnSync} from 'node:child_process'

const sample=motion()
const layer={id:'ink',type:'path',fill:'none',stroke:'#000000',strokeWidth:3,x:4,y:10,points:[[0,0],[20,0],[20,40]]}
const doc=validate({...blank,frames:300,layers:[layer]})
const set=values=>({op:'set',id:'ink',values})
const point=(index,value)=>({op:'point',id:'ink',index,value})
const update=values=>edit(doc,[set(values)])

test('path data uses local handles, straight edges, closing curves and partial cubics',()=>{
  const points=[[0,0,0,10,0,100],[100,0,0,100,0,0],[200,0]]
  assert.equal(pathData(points),'M0 0C0 100 100 100 100 0L200 0')
  assert.equal(pathData(points,true),'M0 0C0 100 100 100 100 0L200 0C200 0 0 10 0 0Z')
  assert.equal(strokeData(points,true,1),pathData(points,true))
  assert.equal(strokeData(points,true,0),'')
  const middle=strokeData(points.slice(0,2),false,0.5).split('C')[1].split(' ').map(Number)
  for(const [i,target] of [0,50,25,75,50,75].entries()) assert.ok(Math.abs(middle[i]-target)<1e-8)
  assert.equal(strokeData(layer.points,false,0.5),'M0 0L20 0L20 10')
  assert.equal(strokeData([[0,0],[0,0],[20,0]],false,0.5),'M0 0L10 0')
  const closing=strokeData([[0,0],[3,0],[3,4]],true,0.75).split('L').at(-1).split(' ').map(Number)
  assert.ok(Math.abs(closing[0]-1.8)<1e-9 && Math.abs(closing[1]-2.4)<1e-9)
  const mutable=[[0,0],[8,0]]
  assert.equal(strokeData(mutable,false,0.5),'M0 0L4 0')
  mutable[1][0]=10
  assert.equal(strokeData(mutable,false,0.5),'M0 0L5 0')
  assert.doesNotMatch(strokeData([[4,2],[4,2],[4,2]],true,0.45),/NaN|Infinity/)
})

test('subdivision preserves every point on the cubic and both neighboring handles',()=>{
  const a=[-5,16,-7,9,43,-24], b=[80,92,-31,-70,16,11]
  function evaluate(p,q,t){
    const u=1-t
    return [0,1].map(i=>u**3*p[i]+3*t*u*u*(p[i]+(p[i+4]??0))+3*u*t*t*(q[i]+(q[i+2]??0))+t**3*q[i])
  }
  const [l,m,r]=splitAfter([a,b],0,false)
  assert.deepEqual(l.slice(0,4),a.slice(0,4))
  assert.deepEqual(r.slice(-2),b.slice(-2))
  for(let i=0;i<=100;i++){
    const t=i/100
    const expected=evaluate(a,b,t)
    const actual=t<=0.5?evaluate(l,m,2*t):evaluate(m,r,t*2-1)
    assert.ok(expected.every((v,k)=>Math.abs(v-actual[k])<1e-10))
  }
  assert.deepEqual(splitAfter([b,[0,0],a],2,true),[r,[0,0],l,m])
  assert.deepEqual(splitAfter([[0,0],[20,40]],0,false),[[0,0],[10,20],[20,40]])
  assert.throws(()=>splitAfter([a,b],1,false))
})

test('path validation rejects unbounded and malformed geometry, invalid indexes and style injection',()=>{
  const many=Array.from({length:512},(_,i)=>[i,i])
  for(const points of [null,'M0 0L1 1',[],[[0,0]],[[0,0],[1]],[[0,0],[1,2,3,4]],
    [[0,0],[1,2,3,4,5,null]],[[0,0],[1,2,3,4,5,NaN]],[[0,0],[0,16385]],
    [[0,0],[0,'"/><script>']],many.concat([[0,0]])])
    assert.throws(()=>update({points}))
  for(const values of [{closed:1},{points:[[1,1],[2,2]],closed:true},{d:'M0 0'},
    {draw:1.3},{draw:300},{draw:-1},{drawEase:'curve'},{stroke:'currentColor'},{width:10}])
    assert.throws(()=>update(values))
  const layers=Array.from({length:17},(_,i)=>({...layer,id:'p'+i,points:many}))
  assert.throws(()=>validate({...doc,layers}),/8192 path points/)
  validate({...doc,layers:layers.slice(1)})
  const before=JSON.stringify(doc)
  for(const op of [point(-1,[1,1]),point(3,[2,3]),point(1.5,[1,3]),point(0,null),
    point(0,[2,3,4]),{...point(0,[0,0]),extra:1}])
    assert.throws(()=>edit(doc,[point(2,[4,5]),op]))
  assert.equal(JSON.stringify(doc),before)
  assert.throws(()=>edit({...doc,layers:[{...layer,locked:true}]},[point(1,[0,0])]),/locked/)
})

test('stroke timing uses the Omega sampler, trims respect duration and fill stays visible',async()=>{
  const timed=update({draw:20,drawEase:'ease-in',span:{first:255,last:295}})
  const progress=f=>atFrame(timed,f,sample)[0].drawProgress
  assert.equal(progress(254),0)
  assert.equal(progress(255),0)
  assert.ok(Math.abs(progress(265)-0.25)<0.0001)
  assert.equal(progress(275),1)
  assert.doesNotMatch(svg(timed,255,sample),/<path/)
  assert.match(svg(timed,275,sample),/d="M0 0L20 0L20 40"/)
  assert.doesNotMatch(svg(timed,296,sample),/<path/)
  const shifted=edit(timed,[{op:'shift',id:'ink',by:-250}])
  assert.equal(svg(timed,265,sample),svg(shifted,15,sample))
  for(const [edge,end] of [['first',275],['last',275]]){
    const result=rangeGesture(timed.layers[0],300,edge,0)(edge==='first'?99:-99)
    assert.equal(result.frame,end)
  }
  const filled=update({draw:20,fill:'#00ff00',closed:true})
  const image=await raster(svg(filled,0,sample))
  const at=4*(20*image.width+19)
  assert.deepEqual([...image.pixels.subarray(at,at+4)],[0,255,0,255])
})

test('detour changes two anchors in the scoped route and round-trips through the CLI',async()=>{
  const file='samples/high-pass.genesis.json',patchFile='samples/detour.proposal.json'
  const poster=validate(load(file)),patch=load(patchFile)
  const info=await brief(poster,'route')
  assert.equal(info.base,patch.base)
  assert.match(info.paths,/inDx/)
  assert.equal(info.document.layers.length,1)
  const before=structuredClone(poster)
  const result=await propose(poster,patch,'route')
  const expected=structuredClone(poster)
  for(const op of patch.ops) expected.layers.at(-1).points[op.index]=op.value
  assert.deepEqual(result,expected)
  assert.deepEqual(poster,before)
  await assert.rejects(propose(poster,{...patch,ops:[{...patch.ops[0],id:'range'}]},'route'),/Only set/)
  await assert.rejects(propose(poster,patch,'range'),/Stale/)
  const run=spawnSync(process.execPath,['src/cli.js','apply',file,patchFile,'route'])
  assert.equal(run.status,0,run.stderr.toString())
  assert.deepEqual(JSON.parse(run.stdout),result)
})
