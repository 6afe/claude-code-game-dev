import assert from "node:assert/strict"
import test from "node:test"
import session from "./session.cjs"
import {createRequire} from "node:module"
const td=createRequire(import.meta.url)("./logic.js")
const cmd={op:"place",type:"arrow",col:7,row:3,version:0}
test("trusted session, no client price, no stale action or snapshot writes",()=>{
  const s=session("u")
  assert(!s.submit("x",cmd).ok)
  assert(!s.submit("u",{...cmd,type:"constructor"}).ok)
  assert(s.submit("u",{...cmd,cost:-1}).ok)
  const a=s.snapshot()
  assert.equal(a.state.gold,td.CONFIG.startGold-td.CONFIG.towers.arrow.cost)
  a.state.gold=9999
  assert(!s.submit("u",cmd).ok)
  assert.notEqual(s.snapshot().state.gold,9999)
  for(let i=0;i<6;i++)s.submit("u",null)
  assert.equal(s.submit("u",{op:"wave",version:1}).reason,"limited")
  for(let i=0;i<8;i++)s.advance()
  assert(s.submit("u",{op:"wave",version:1}).ok)
})
function run(seed,delta=0,attempts=8) {
  const s=td.createGame({seed})
  const rng=td.mulberry32(seed)
  let refund=0
  for(let w=0;w<14 && s.status==="build";w++) {
    for(let i=0;i<attempts;i++) {
      let col=1+Math.floor(rng()*14)
      td.placeTower(s, "arrow", col, rng()<.5?3:5)
    }
    if(w===2 && s.towers.length)refund+=td.sellTower(s,s.towers[0].id).refund
    assert(td.startWave(s).ok)
    let ticks=0
    while(s.status==="wave" && ticks++<9000)td.step(s,1/30)
    assert(ticks<9000)
    assert(s.gold>=0 && Number.isFinite(s.gold))
    assert.equal(s.gold+delta,td.CONFIG.startGold+s.goldEarned-s.goldSpent+refund,"ledger drift")
  }
  return [s.wave,s.lives,s.kills,s.gold,s.leaks]
}
test("64 seeds, replay determinism, bounded waves and gold conservation",()=>{
  const runs=Array.from({length:64},(_,i)=>run(i+1))
  for(let i=0;i<64;i++)assert.deepEqual(runs[i],run(i+1))
  assert.throws(()=>run(7,1),/ledger drift/)
  for (const attempts of [2,3,4]) {
    const sample=Array.from({length:64},(_,i)=>run(i+1,0,attempts))
    const sorted=sample.map(r=>r[0]).sort((a,b)=>a-b)
    console.log(JSON.stringify({attempts,quartiles:[sorted[16],sorted[32],sorted[48]],alive:sample.filter(r=>r[1]>0).length}))
  }
  const cautious=Array.from({length:64},(_,i)=>run(i+1,0,1))
  assert(cautious.some(r=>r[1]<=0),"weak strategy no longer fails")
  assert(runs.filter(r=>r[1]>0).length>=32,"viable strategy collapsed")
  const waveStats=cautious.map(r=>r[0]).sort((a,b)=>a-b)
  console.log(JSON.stringify({cautious:[waveStats[3],waveStats[31],waveStats[60]],alive:cautious.filter(r=>r[1]>0).length}))
  const waves=runs.map(r=>r[0]).sort((a,b)=>a-b)
  console.log(JSON.stringify({seeds:64,waves:[waves[3],waves[31],waves[60]],alive:runs.filter(r=>r[1]>0).length}))
})
test("no invalid timestep or inherited tower key",()=>{
  const s=td.createGame()
  assert.equal(td.placeTower(s,"constructor",1,1).ok,false)
  assert.throws(()=>td.step(s,NaN))
  assert.throws(()=>td.step(s,-.01))
  assert.equal(s.time,0)
})
