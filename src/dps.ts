import type { Character } from './data'

// KQM Theorycrafting Library: character talent tables, particle database and damage formula.
// https://library.keqingmains.com/characters
// https://library.keqingmains.com/resources/compendiums/elemental-skill-particles
export type Attack = 'N' | 'E' | 'Q'
type Hit = { delay: number; ratio: number; particles?: number; physical?: boolean }
type Profile = { cost: number; eCD: number; qCD: number; eLock: number; qLock: number; normal: number[][]; normalTime: number[]; e: number[]; q: number[]; eConst: number; qConst: number; source: string }
const source = 'https://library.keqingmains.com/characters/'
export const profiles: Record<number, Profile> = {
  10000015: {cost:60,eCD:6,qCD:15,eLock:.88,qLock:1.3,eConst:3,qConst:5,source:source+'cryo/kaeya',normal:[[53.8,58.1,62.5,68.8,73.1,78.1,85,91.9,98.8,106],[51.7,55.9,60.1,66.1,70.3,75.1,81.7,88.3,95,102],[65.3,70.6,75.9,83.5,88.8,94.9,103,112,120,129],[70.9,76.6,82.4,90.6,96.4,103,112,121,130,140],[88.2,95.4,103,113,120,128,140,151,162,174]],normalTime:[.45,.45,.78,.77,1.23],e:[191,206,220,239,253,268,287,306,325,344,363,382,406],q:[77.6,83.4,89.2,97,103,109,116,124,132,140,147,155,165]},
  10000023: {cost:80,eCD:12,qCD:20,eLock:.8,qLock:1.2,eConst:5,qConst:3,source:source+'pyro/xiangling',normal:[[42.1,45.5,48.9,53.8,57.2,61.1,66.5,71.9,77.3,83.1],[42.1,45.6,49,53.9,57.3,61.3,66.6,72,77.4,83.3],[52.2,56.4,60.6,66.6,71,75.8,82.4,89,95.8,103],[56.4,61.2,65.6,72,76.8,82,89.2,96.4,103.6,111.6],[71,76.8,82.6,90.9,96.6,103,112,121,131,140]],normalTime:[.4,.35,.55,.8,.85],e:[111,120,128,139,147,156,167,178,189,200,211,223,236],q:[112,120,129,140,148,157,168,179,190,202,213,224,238]},
  10000032: {cost:60,eCD:5,qCD:15,eLock:.85,qLock:1,eConst:3,qConst:5,source:source+'pyro/bennett',normal:[[44.5,48.2,51.8,57,60.6,64.8,70.4,76.1,81.8,88.1],[42.7,46.2,49.7,54.7,58.1,62.1,67.6,73.1,78.5,84.5],[54.6,59.1,63.5,69.9,74.3,79.4,86.4,93.3,100,108],[59.7,64.5,69.4,76.3,81.2,86.8,94.4,102,110,118],[71.9,77.7,83.6,92,97.8,105,114,123,132,142]],normalTime:[.45,.45,.65,.75,1],e:[138,148,158,172,182,193,206,220,234,248,261,275,292],q:[233,250,268,291,308,326,349,372,396,419,442,466,495]},
  10000037: {cost:60,eCD:10,qCD:15,eLock:.47,qLock:2.1,eConst:5,qConst:3,source:source+'cryo/ganyu',normal:[[346,372,397,432,458,484,518,553,588,622]],normalTime:[1.89],e:[132,142,152,165,175,185,198,211,224,238,251,264,281],q:[70,76,81,88,93,98,105,112,119,126,134,141,149]},
}
const xianglingSwings = [[72,77.4,82.8,90,95.4,101,108,115,122,130,137,144,153],[88,94.6,101,110,117,123,132,141,150,158,167,176,187],[110,118,126,137,145,153,164,175,186,197,208,219,233]]
const bennettBuff = [56,60,64,70,74,78,84,90,95,101,106,112,119]
export type SimulationOptions = { duration:number; enemyLevel:number; resistance:number; normalLevel:number; skillLevel:number; burstLevel:number; fullEnergy:boolean; useNormals:boolean }
export type CombatEvent = { time:number; action:Attack; damage:number; energy:number; cast:boolean }
export type DamageResult = { total:number; dps:number; damage:Record<Attack,number>; casts:Record<Attack,number>; events:CombatEvent[]; energy:number; cost:number; timeline:{time:number;damage:number;energy:number}[]; unsupportedWeapon:boolean; unsupportedSets:number[] }
const elementId:Record<string,number>={Pyro:40,Electro:41,Hydro:42,Dendro:43,Anemo:44,Geo:45,Cryo:46}
const clamp=(n:number,min:number,max:number)=>Math.min(max,Math.max(min,n))
const stat=(c:Character,id:number,part:'final'|'base'='final')=>{
  const p=Object.values(c.stats).flatMap(v=>v??[]).find(v=>v.property_type===id)
  const value=Number.parseFloat((p?.[part]??p?.value??'').replaceAll(',',''))
  return Number.isFinite(value)?value:undefined
}
export const canSimulate=(c:Character)=>Boolean(profiles[c.id]&&stat(c,2001)!==undefined&&stat(c,20)!==undefined&&stat(c,22)!==undefined&&stat(c,23)!==undefined)
export const normalizedSetId=(id:number)=>id>=2000000?Math.floor(id/10)-200000:id>=200000?id-200000:id
const setsSupported=new Set([10001,10002,10003,10004,10005,10006,10007,10008,10009,10010,10011,10012,10013,14001,14003,15001,15003,15006,15007,15008,15019,15020,15031,15032])
const weaponSupported=new Set([11101,11201,13101,13201,15101,15201,11301,15303,11401,11403,13407,15401,15403,15402,13415,11501])
export function simulate(c:Character, options:SimulationOptions):DamageResult {
  if(!canSimulate(c))throw Error('Character combat data unavailable')
  const p=profiles[c.id], con=c.actived_constellation_num, id=c.id, isGanyu=id===10000037, isBennett=id===10000032, isXiangling=id===10000023, isKaeya=id===10000015
  const level=(n:number,max:number)=>clamp(Math.round(n),1,max)-1
  const nl=level(options.normalLevel,10),el=level(options.skillLevel+(con>=p.eConst?3:0),13),ql=level(options.burstLevel+(con>=p.qConst?3:0),13)
  const duration=clamp(options.duration,1,180), er=(stat(c,23)??100)/100, atk=stat(c,2001)!, baseAtk=stat(c,2001,'base')??atk, cr=(stat(c,20)??5)/100, cd=(stat(c,22)??50)/100, elemental=(stat(c,elementId[c.element])??0)/100, physical=(stat(c,30)??0)/100, cdr=clamp((stat(c,80)??0)/100,0,.8)
  const sets=new Map<number,number>()
  for(const a of c.artifacts??[])if(a.set.id){const key=normalizedSetId(a.set.id);sets.set(key,(sets.get(key)??0)+1)}
  const set=(key:number,n:number)=> (sets.get(key)??0)>=n
  const weapon=c.weapon?.id??0,r=clamp(Math.round(c.weapon?.affix_level??1),1,5),fav=[11401,13407,15401].includes(weapon),sac=[11403,15403].includes(weapon)
  let energy=options.fullEnergy?p.cost:0, eReady=0,qReady=0,actionReady=0,normalIndex=0,burstUntil=-1,noblesse=-1,shimenawa=-1,witchUntil=-1,witchStacks=0,guobaRes=-1,ganyuCrit=-1,ganyuRes=-1,auraUntil=-1,martialUntil=-1,weaponReady=0, favProgress=0,sacProgress=0
  const events:CombatEvent[]=[],timeline:DamageResult['timeline']=[],damage:Record<Attack,number>={N:0,E:0,Q:0},casts:Record<Attack,number>={N:0,E:0,Q:0}
  const pending:{time:number;action:Attack;hit:Hit; snapshot?:{attack:number;bonus:number;crit:number}}[]=[]
  const addEnergy=(amount:number)=>{energy=Math.min(p.cost,energy+amount)}
  const record=(time:number,action:Attack,damage:number,cast:boolean)=>events.push({time,action,damage,energy,cast})
  const stats=(action:Attack,time:number,phys:boolean)=>{
    let attack=atk,bonus=phys?physical:elemental,crit=cr
    if(time<noblesse)attack+=baseAtk*.2
    if(isBennett&&time<burstUntil){attack+=baseAtk*(bennettBuff[ql]/100+(con>=1?.2:0));if(con>=6&&!phys)bonus+=.15}
    if(isGanyu&&time<burstUntil&&!phys&&c.level>=60)bonus+=.2
    if(isGanyu&&action==='N'&&time<ganyuCrit&&c.level>=20)crit+=.2
    if(isXiangling&&con>=6&&action!=='Q'&&!phys&&time<burstUntil)bonus+=.15
    if(action==='Q'&&set(15007,2))bonus+=.2
    if(action==='Q'&&set(15020,4))bonus+=Math.min(.75,er*.25)
    if(action==='E'&&set(10008,2))bonus+=.2
    if(action==='E'&&set(15032,2))bonus+=.2
    if(action==='E'&&set(15032,4))bonus+=.25
    if(action==='N'&&set(15031,2))bonus+=.15
    if(action==='N'&&set(10006,2))bonus+=.15
    if(action==='N'&&time<martialUntil)bonus+=.25
    if(action==='N'&&isGanyu&&set(10001,4))crit+=.3
    if(set(10002,4))bonus+=.3
    if(action==='N'&&set(15001,4)&&!isGanyu)bonus+=.35
    if(action==='N'&&set(15003,4)&&isGanyu)bonus+=.35
    if(action==='N'&&time<shimenawa)bonus+=.5
    if(!phys&&set(15006,4)&&c.element==='Pyro'&&time<witchUntil)bonus+=witchStacks*.075
    if(weapon===15402&&action!=='N')bonus+=.24+(r-1)*.06
    if(weapon===13415&&action==='Q'){bonus+=.16+(r-1)*.04;crit+=.06+(r-1)*.015}
    return {attack,bonus,crit}
  }
  const queue=(action:Attack,time:number,hits:Hit[],snapshot=false)=>{for(const hit of hits)pending.push({time:time+hit.delay,action,hit,snapshot:snapshot?stats(action,time,!!hit.physical):undefined})}
  const def=(c.level+100)/(c.level+options.enemyLevel+200)
  for(let frame=0;frame<Math.ceil(duration*60);frame++){
    const t=frame/60
    for(let i=0;i<pending.length;){
      const event=pending[i];if(event.time>t+1e-8){i++;continue}pending.splice(i,1)
      const {action,hit}=event, s=event.snapshot??stats(action,t,!!hit.physical)
      let res=options.resistance/100
      if(!hit.physical&&isXiangling&&t<guobaRes)res-=.15
      if(!hit.physical&&isGanyu&&t<ganyuRes)res-=.15
      const multiplier=res<0?1-res/2:res<.75?1-res:1/(4*res+1)
      let targetBonus=0,targetCrit=0
      if(t<auraUntil){
        if(c.element==='Cryo'&&set(14001,4))targetCrit+=.2
        if(c.element==='Pyro'&&set(14003,4))targetBonus+=.35
        if(isKaeya&&con>=1&&action==='N')targetCrit+=.15
        if(weapon===11301&&c.element==='Cryo')targetBonus+=.12+(r-1)*.03
      }
      if(!hit.physical)auraUntil=t+8
      const value=s.attack*hit.ratio/100*(1+s.bonus+targetBonus)*(1+clamp(s.crit+targetCrit,0,1)*cd)*def*multiplier
      damage[action]+=value
      if(hit.particles){addEnergy(hit.particles*3*er);if(sac&&action==='E'&&t>=weaponReady){sacProgress+=.4+(r-1)*.1;if(sacProgress>=1){sacProgress-=1;eReady=t;weaponReady=t+[30,26,22,19,16][r-1]}}}
      if(fav&&t>=weaponReady){favProgress+=clamp(s.crit+targetCrit,0,1)*(.6+(r-1)*.1);if(favProgress>=1){favProgress-=1;addEnergy(6*er);weaponReady=t+12-(r-1)*1.5}}
      if(isXiangling&&con>=1&&action==='E')guobaRes=t+6
      if(isGanyu&&action==='N'){if(con>=1){ganyuRes=t+6;addEnergy(2)}ganyuCrit=t+5}
      record(t,action,value,false)
    }
    if(t>=actionReady){
      if(t>=qReady&&energy+1e-7>=p.cost){
        energy=Math.max(0,energy-p.cost);casts.Q++;record(t,'Q',0,true);qReady=t+p.qCD*(1-cdr);actionReady=t+p.qLock;normalIndex=0
        if(isKaeya&&con>=6)addEnergy(15)
        if(set(15007,4))noblesse=t+12
        if(isBennett){queue('Q',t,[{delay:.45,ratio:p.q[ql]}],true);burstUntil=t+12}
        else if(isXiangling){const length=con>=4?14:10;queue('Q',t,xianglingSwings.map((v,i)=>({delay:.25+i*.3,ratio:v[ql]})));queue('Q',t,Array.from({length:Math.floor(length/1.2)},(_,i)=>({delay:1.2*(i+1),ratio:p.q[ql]})),true);burstUntil=t+length}
        else {const count=isGanyu?10:con>=6?17:13, length=isGanyu?15:8;queue('Q',t,Array.from({length:count},(_,i)=>({delay:.8+length*i/count,ratio:p.q[ql]})),true);burstUntil=t+length}
      }else if(t>=eReady){
        casts.E++;record(t,'E',0,true);normalIndex=0;actionReady=t+p.eLock
        const cooldown=isBennett&&c.level>=60&&t<burstUntil?2:isBennett&&c.level>=20?4:p.eCD
        eReady=t+cooldown*(1-cdr)
        if(set(10006,4))martialUntil=t+8
        if(set(15006,4)){witchStacks=t<witchUntil?Math.min(3,witchStacks+1):1;witchUntil=t+10}
        if(set(15019,4)&&energy>=15&&t>=shimenawa){energy-=15;shimenawa=t+10}
        const hits:Hit[]=isXiangling?Array.from({length:4},(_,i)=>({delay:1.5+i*1.5,ratio:p.e[el],particles:1})):isGanyu?[{delay:.23,ratio:p.e[el],particles:2},{delay:6.23,ratio:p.e[el],particles:2}]:[{delay:.45,ratio:p.e[el],particles:isBennett?2.25:8/3}]
        queue('E',t,hits,!isBennett)
      }else if(options.useNormals){
        const index=normalIndex++%p.normal.length;casts.N++;record(t,'N',0,true);const time=p.normalTime[index];actionReady=t+time
        queue('N',t,[{delay:time*.8,ratio:p.normal[index][nl],physical:!isGanyu&&!(isBennett&&con>=6&&t<burstUntil)}])
      }
    }
    if(frame%60===0)timeline.push({time:t,damage:damage.N+damage.E+damage.Q,energy})
  }
  const total=damage.N+damage.E+damage.Q;timeline.push({time:duration,damage:total,energy})
  return {total,dps:total/duration,damage,casts,events,energy,cost:p.cost,timeline,unsupportedWeapon:!weaponSupported.has(weapon),unsupportedSets:[...sets].filter(([key,count])=>count>=2&&!setsSupported.has(key)).map(([key])=>key)}
}
