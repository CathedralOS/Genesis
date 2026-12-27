import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync, readdirSync} from 'node:fs'
import {sampler,rateMode,sequenceMode,lineMode,phraseMode} from '../src/motion.js'

// Temporary source check for the subset used by Genesis until Omega #29279
// ships. Deliberately keep dispatch simple here (no aggregate construction
// or indirect calls). The compiler remains responsible for name resolution.
function checkDispatch(source){
  const tokens=source.match(/\/\/[^\n]*|"(?:[^"\\]|\\.)*"|\w+|->|::|./g)
    .filter(t=>!t.startsWith('//') && t.trim())
  const enclosing=[],end=new Map()
  for(const [i,t] of tokens.entries()){
    if('([{'.includes(t)) enclosing.push(i)
    if(')]}'.includes(t)) end.set(enclosing.pop(),i)
  }
  function checkExpression(from,to,exit,pattern=false){
    if(exit && tokens[from]==='{' && tokens[from+1]==='}' && from+2===to) return
    for(let i=from;i<to;i++){
      const t=tokens[i]
      if(pattern && t==='{' && end.get(i)===i+2 && /^\w+$/.test(tokens[i+1])) continue
      if(['match','transition','{',';'].includes(t)) throw Error('local work inside transition')
      if(i>from && t==='(' && /[\w)\]]$/.test(tokens[i-1])){
        const callee=tokens.slice(from,i).join(' ')
        if(!exit || end.get(i)!==to-1 || !/^(?:blocks \? )?(?:\| \w+ \| :: )?\w+$/.test(callee))
          throw Error('intermediate call inside transition')
      }
    }
  }
  for(let i=0;i<tokens.length;i++){
    const t=tokens[i]
    if(t==='{') enclosing.push(i)
    if(t==='}') enclosing.pop()
    if(t==='match'){
      let after=end.get(tokens.indexOf('{',i+1))+1
      let before=i-1
      while(['(', '{'].includes(tokens[before]) && end.get(before)===after){
        if(tokens[before]==='(' && /\w/.test(tokens[before-1])) break
        before--
        after++
      }
      if(after===end.get(enclosing[0]) || after===end.get(enclosing[0])+1)
        throw Error('match must rejoin before completion')
    }
    if(t!=='transition') continue
    const brace=tokens.indexOf('{',i+1)
    if(enclosing.length!==1 || end.get(brace)!==end.get(enclosing[0])-1)
      throw Error('transition must be the final machine statement')
    checkExpression(i+1,brace,false)
    let start=brace+1
    while(start<end.get(brace)){
      const arrow=tokens.indexOf('->',start)
      if(arrow<start || arrow>=end.get(brace)) throw Error('expected transition arm')
      checkExpression(start,arrow,false,brace>i+1)
      let next=arrow+1
      while(next<end.get(brace) && tokens[next]!==',') next=(end.get(next)??next)+1
      checkExpression(arrow+1,next,true)
      start=next+1
    }
  }
}

test('Genesis Omega sources keep local work out of terminal dispatch',()=>{
  for(const dir of ['native','motion','wave','tools']){
    for(const file of readdirSync(dir,{recursive:true}).filter(f=>f.endsWith('.omg'))){
      const path=dir+'/'+file
      assert.doesNotThrow(()=>checkDispatch(readFileSync(path,'utf8')),path)
    }
  }
})

test('dispatch check distinguishes local matches, terminal calls and hidden work',()=>{
  const body=text=>checkDispatch('machine m() { '+text+' }')
  body('let n: u64 = match ok { true -> { let y = f(); y }, false -> 0 }; transition n { 1 -> blocks? write(x, n + 1), _ -> {} }')
  for(const text of [
    'match ok { true -> 1, false -> 2 }',
    '({ (match n { _ -> 0 }) })',
    'transition ok { true -> 1, false -> 2 } work();',
    'let n = match ok { true -> { transition { _ -> 1 } }, false -> 2 }; n',
    'transition ready() { _ -> 0 }',
    'transition { false && read() -> 0, _ -> 1 }',
    'transition { _ -> f(g()) }',
    'transition { _ -> f(data[k()]) }',
    'transition { _ -> f() + 1 }',
    'transition { _ -> Pair { x: f() } }',
    'transition { _ -> { write(); 0 } }',
    'transition { _ -> match n { _ -> 0 } }'
  ]) assert.throws(()=>body(text),undefined,text)
})

test('motion guards skip invalid arithmetic and keep one output per request over long tail cycles',()=>{
  const sample=sampler(readFileSync('build/animation/genesis_motion.wasm'))
  const batch=[[1,1,1,1],[2,1,1,3],[5,0,7,rateMode],[3,5,0,sequenceMode,3,0],
    [2,3,4,sequenceMode,0,2],[4,0,0,lineMode,0,0],
    [3,2,4,phraseMode,1],[3,2,4,phraseMode],[3,2,4,phraseMode]]
  const out=sample(Array.from({length:65536},(_,i)=>batch[i%batch.length]))
  const expected=[0,1,0,0,0,1,0,0,1]
  for(let i=0;i<65536;i++) assert.equal(out[i],expected[i%expected.length])
})
