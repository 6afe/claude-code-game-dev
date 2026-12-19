// Run one instance per match in a trusted server process. Transport supplies actor identity.
const TD = require("./logic.js")
module.exports = function session(owner, seed=1337) {
  if (typeof owner !== "string" || !owner) throw new Error("missing authenticated owner")
  const state = TD.createGame({seed})
  let version=0, tick=0, budget=6
  const snapshot=()=>structuredClone({state,version,tick})
  function submit(actor,req) {
    const deny=reason=>({ok:false,reason,version})
    if(actor!==owner)return deny("owner")
    if(budget<1)return deny("limited")
    budget--
    if(!req || typeof req!=="object" || Array.isArray(req) || req.version!==version)return deny("revision")
    const {op,type,col,row,id,mode}=req
    if(state.status==="victory" || state.status==="gameover")return deny("terminal")
    let result
    switch(op) {
      case "place":
        if(typeof type!=="string" || !Object.hasOwn(TD.CONFIG.towers,type))return deny("type")
        result=TD.placeTower(state,type,col,row)
        break
      case "upgrade":result=TD.upgradeTower(state,id);break
      case "sell":result=TD.sellTower(state,id);break
      case "target":result=TD.setTargeting(state,id,mode);break
      case "wave":result=TD.startWave(state);break
      default:return deny("action")
    }
    if (!result.ok)return deny(result.reason)
    version++
    return {ok:true,version}
  }
  function advance() {
    if(state.status==="gameover" || state.status==="victory")return
    tick++
    budget=Math.min(6,budget+0.125)
    TD.step(state,1/30)
  }
  return Object.freeze({submit,snapshot,advance})
}
