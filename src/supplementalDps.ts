import type {Character} from './data'
import type {SimulationOptions} from './dps'
import type {EngineResult,SourceDamage} from './gcsim'
import data from './supplementalCombatData.json' with {type:'json'}

type SkillData={name:string;params:Record<string,number[]>}
type TalentData={weapon:string;combat:{combat1:SkillData;combat2:SkillData;combat3:SkillData};normalConst?:number;skillConst?:number;burstConst?:number}
const talents=data as unknown as Record<number,TalentData>
const statsIds:Record<string,number>={Pyro:40,Electro:41,Hydro:42,Dendro:43,Anemo:44,Geo:45,Cryo:46}
const stat=(c:Character,id:number,which:'base'|'final'='final')=>{
  const p=Object.values(c.stats).flatMap(x=>x??[]).find(x=>x.property_type===id)
  const value=Number.parseFloat((p?.[which]??p?.value??'').replaceAll(',',''))
  return Number.isFinite(value)?value:undefined
}
const bounded=(value:number,min:number,max:number)=>Math.max(min,Math.min(max,value))
const setId=(id:number)=>id>=2000000?Math.floor(id/10)-200000:id>=200000?id-200000:id
const normalHits:Record<number,number[][]>={10000100:[[1],[2,3],[4],[5]],10000117:[[1],[2],[3,3],[4]],10000118:[[1],[2],[3,3],[4]],10000122:[[1],[2],[3,3],[4]],10000129:[[1],[2],[3,3,3],[4],[5,6]],10000136:[[1],[2],[3]],10000137:[[1],[2],[3]],10000143:[[1],[2],[3,3],[4],[5],[6]],10000147:[[1],[2],[3,3],[4]],10000149:[[1],[2],[3,3],[4,4,4],[5]]}
// Cooldowns and energy cost parameter indices come directly from each character's talent table.
const cooldowns:Record<number,[number,number,number]>={10000100:[4,3,4],10000117:[3,4,5],10000118:[3,4,5],10000122:[12,6,7],10000129:[19,3,4],10000136:[7,4,5],10000137:[5,4,5],10000143:[14,3,4],10000147:[13,10,11],10000149:[23,18,19]}
// Values with published particle counts; the remaining characters expose a manual input.
const verifiedParticles:Record<number,number>={10000122:2.5,10000136:5,10000149:5}
export function supplementalParticles(c:Character){return verifiedParticles[c.id]}
export function canRunSupplemental(c:Character){return Boolean(talents[c.id]&&stat(c,2001)!==undefined&&stat(c,2002)!==undefined&&stat(c,20)!==undefined&&stat(c,22)!==undefined&&stat(c,23)!==undefined)}

export function simulateSupplemental(c:Character,options:SimulationOptions):EngineResult {
  if(!canRunSupplemental(c))throw new Error('Missing supplemental combat data')
  const id=c.id,profile=talents[id],con=c.actived_constellation_num,manekin=id===10000117||id===10000118
  const talentLevel=(base:number,constellation?:number)=>bounded(Math.round(base)+(constellation&&con>=constellation?3:0),1,15)-1
  const normalLevel=talentLevel(options.normalLevel,profile.normalConst),skillLevel=talentLevel(options.skillLevel,profile.skillConst),burstLevel=talentLevel(options.burstLevel,profile.burstConst)
  const at=(kind:SkillData,index:number,lvl:number)=>kind.params[`param${index}`]?.[lvl]??0
  const n=(index:number)=>at(profile.combat.combat1,index,normalLevel),e=(index:number)=>at(profile.combat.combat2,index,skillLevel),q=(index:number)=>at(profile.combat.combat3,index,burstLevel)
  const [eIndex,qIndex,costIndex]=cooldowns[id],cost=q(costIndex),duration=bounded(options.duration,1,180)
  const attack=stat(c,2001)!,baseAttack=stat(c,2001,'base')??attack,defense=stat(c,2002)!,baseDefense=stat(c,2002,'base')??defense,em=stat(c,28)??0
  const crit=bounded((stat(c,20)??5)/100,0,1),critDamage=(stat(c,22)??50)/100,er=(stat(c,23)??100)/100,elementBonus=(stat(c,statsIds[c.element])??0)/100,physicalBonus=(stat(c,30)??0)/100,cdr=bounded((stat(c,80)??0)/100,0,.8)
  const defenseMultiplier=(c.level+100)/(c.level+options.enemyLevel+200),resistance=options.resistance/100,resMultiplier=resistance<0?1-resistance/2:resistance<.75?1-resistance:1/(1+4*resistance)
  const counts=new Map<number,number>();for(const a of c.artifacts??[])if(a.set.id){const key=setId(a.set.id);counts.set(key,(counts.get(key)??0)+1)}
  const has=(key:number,count:number)=> (counts.get(key)??0)>=count
  const weapon=c.weapon?.id??0,refine=bounded(Math.round(c.weapon?.affix_level??1),1,5),fav=[11401,13407,15401,14401,12401].includes(weapon),sac=[11403,15403,12403,14403].includes(weapon)
  const noCombatWeapon=new Set([11101,11201,12101,12201,13101,13201,14101,14201,15101,15201,15303])
  // Final panel stats already include permanent weapon/2-piece effects. Apply only implemented conditional effects here.
  const supportedSets=new Set([10001,10002,10003,10004,10005,10006,10007,10008,10009,10010,10011,10012,10013,14001,14002,14003,14004,15001,15003,15005,15006,15007,15008,15014,15015,15016,15019,15020,15025,15031,15032,15037,15049,15050])
  const unsupportedSets=[...counts].filter(([key,count])=>count>=2&&!supportedSets.has(key)).map(([key])=>key)
  const partialSets=[...counts].filter(([key,count])=>count>=4&&[10001,10005,10010,10011,10013,14001,14002,14003,15005,15006,15008,15015,15016,15025,15031,15037].includes(key)).map(([key])=>key)
  const unsupportedWeapon=!(noCombatWeapon.has(weapon)||fav||sac||[15402,13415,15437,15517,12438].includes(weapon))
  let energy=options.fullEnergy?cost:0,actionReady=0,eReady=0,qReady=0,normalIndex=0,stanceUntil=-1,fieldUntil=-1,noblesse=-1,martial=-1,shimenawa=-1,weaponReady=0,weaponProgress=0,extraSkillReady=0,skillCharges=manekin||id===10000122?2:1,charges=skillCharges,chargeRecovery:number[]=[],normalCounter=0,joy=0,windEssence=0,windLevel=0,momentum=false,beacons=0,particleReady=0,flatEnergyProgress=0,silverUntil=-1,starsparks=0,nextSparkLoss=Infinity
  const castCounts={N:0,E:0,Q:0},sourceMap=new Map<string,SourceDamage>(),events:EngineResult['events']=[],timeline:EngineResult['timeline']=[],pending:{time:number;name:string;action:'N'|'E'|'Q';atk:number;def:number;em:number;physical:boolean;particles:number}[]=[]
  let total=0
  const particles=options.particlesPerSkill??verifiedParticles[id]??0
  const addEnergy=(value:number)=>{energy=bounded(energy+value,0,cost)}
  const schedule=(time:number,name:string,action:'N'|'E'|'Q',atk:number,def=0,mastery=0,physical=false,particleCount=0)=>pending.push({time,name,action,atk,def,em:mastery,physical,particles:particleCount})
  const cast=(t:number,action:'N'|'E'|'Q')=>{castCounts[action]++;if(has(15049,4)){if(starsparks===0)nextSparkLoss=t+3;starsparks=Math.min(2,starsparks+1)}if(action!=='N'){if(weapon===15517)silverUntil=t+6;events.push({time:t,action,energy})}}
  const eName=profile.combat.combat2.name,qName=profile.combat.combat3.name,nName=profile.combat.combat1.name
  const summonKachina=(t:number,count:number)=>{for(let k=0;k<count;k++)schedule(t+(k+1)*2,eName,'E',0,e(2)+(c.level>=60?.2:0),0,false,particles/count)}
  for(let frame=0;frame<Math.ceil(duration*60);frame++){
    const t=frame/60
    if(starsparks>0&&t>=nextSparkLoss){starsparks--;nextSparkLoss=t+3}
    while(chargeRecovery.length&&chargeRecovery[0]<=t){chargeRecovery.shift();charges=Math.min(skillCharges,charges+1)}
    for(let i=0;i<pending.length;){
      const hit=pending[i];if(hit.time>t+1e-9){i++;continue}pending.splice(i,1)
      let bonus=hit.physical?physicalBonus:elementBonus,atk=attack,def=defense,rate=crit,cd=critDamage
      if(t<noblesse)atk+=baseAttack*.2
      if(weapon===15517&&t<silverUntil)atk+=baseAttack*(.4+.12*(refine-1))
      if(!hit.physical&&c.element==='Cryo'&&has(15049,4)&&starsparks>0)rate+=.2
      if(hit.action!=='N'&&has(15050,4))bonus+=.25
      if(id===10000100&&con>=4&&t<fieldUntil)def+=baseDefense*.08
      if(hit.action==='N'&&has(15001,4)&&['Sword','Claymore','Polearm'].includes(profile.weapon))bonus+=.35
      if(hit.action==='N'&&has(10006,2))bonus+=.15
      if(hit.action==='N'&&t<martial)bonus+=.25
      if(hit.action==='N'&&has(15031,2))bonus+=.15
      if(hit.action==='N'&&t<shimenawa)bonus+=.5
      if(hit.action==='E'&&has(10008,2))bonus+=.2
      if(hit.action==='E'&&has(15032,2))bonus+=.2
      if(hit.action==='E'&&has(15032,4))bonus+=.25
      if(hit.action==='Q'&&has(15007,2))bonus+=.2
      if(hit.action==='Q'&&has(15020,4))bonus+=Math.min(.75,er*.25)
      if(has(10002,4))bonus+=.3
      if(weapon===15402&&hit.action!=='N')bonus+=.24+(refine-1)*.06
      if(weapon===13415&&hit.action==='Q'){bonus+=.16+(refine-1)*.04;rate+=.06+(refine-1)*.015}
      if(id===10000136&&con>=1&&t<stanceUntil)cd+=.4
      const dmg=(atk*hit.atk+def*hit.def+em*hit.em)*(1+bonus)*(1+bounded(rate,0,1)*cd)*defenseMultiplier*resMultiplier
      total+=dmg;const src=sourceMap.get(hit.name)??{name:hit.name,damage:0,hits:0,attackTag:{N:1,E:4,Q:6}[hit.action]};src.damage+=dmg;src.hits++;sourceMap.set(hit.name,src)
      if(hit.particles>0)addEnergy(hit.particles*3*er)
      if(id===10000143&&t<stanceUntil&&t>=particleReady){addEnergy(3*er);particleReady=t+2.5}
      if(fav&&t>=weaponReady){weaponProgress+=bounded(rate,0,1)*(.6+.1*(refine-1));if(weaponProgress>=1){weaponProgress-=1;addEnergy(6*er);weaponReady=t+[12,10.5,9,7.5,6][refine-1]}}
      if(sac&&hit.action==='E'&&t>=weaponReady){weaponProgress+=.4+.1*(refine-1);if(weaponProgress>=1){weaponProgress-=1;charges=Math.min(skillCharges,charges+1);eReady=t;weaponReady=t+[30,26,22,19,16][refine-1]}}
      if(hit.action==='N'&&t>=particleReady&&id!==10000143){flatEnergyProgress+=.1;if(flatEnergyProgress>=1){flatEnergyProgress-=1;addEnergy(1);particleReady=t+1}}
    }
    if(t>=actionReady){
      const needsBlessing=id===10000149&&stanceUntil<=t
      if(t>=qReady&&cost>0&&energy+1e-8>=cost&&!needsBlessing){
        cast(t,'Q');addEnergy(-cost);qReady=t+q(qIndex)*(1-cdr);actionReady=t+1.35;normalIndex=0
        if(has(15007,4))noblesse=t+12
        switch(id){
          case 10000100:schedule(t+.75,qName,'Q',0,q(1));fieldUntil=t+q(2);if(con>=2)summonKachina(t,2);break
          case 10000122:schedule(t+.7,qName,'Q',q(1),0,q(2));schedule(t+1.1,qName,'Q',q(3),0,q(4));break
          case 10000129:for(let i=0;i<6;i++)schedule(t+.3+i*.15,qName,'Q',q(1));break
          case 10000136:schedule(t+.8,qName,'Q',q(1),0,q(2));beacons+=Math.round(q(3));break
          case 10000137:schedule(t+.6,qName,'Q',q(1));schedule(t+1.2,qName,'Q',q(2));break
          case 10000143:schedule(t+.7,qName,'Q',q(1));windEssence++;break
          case 10000147:[q(1),q(3),q(3),q(3),q(4)].forEach((ratio,i)=>schedule(t+.25+i*.25,qName,'Q',ratio));break
          case 10000149:schedule(t+.7,qName,'Q',q(1));fieldUntil=t+q(16);break
          default:schedule(t+.6,qName,'Q',q(1));break
        }
      }else if(charges>0&&t>=eReady){
        cast(t,'E');charges--;chargeRecovery.push(Math.max(t,chargeRecovery.at(-1)??t)+e(eIndex)*(1-cdr));eReady=t+.85;actionReady=t+.85;normalIndex=0;normalCounter=0
        if(has(10006,4))martial=t+8
        if(has(15019,4)&&energy>=15&&t>=shimenawa){addEnergy(-15);shimenawa=t+10}
        switch(id){
          case 10000100:summonKachina(t,6);break
          case 10000122:schedule(t+.4,eName,'E',e(1),0,e(2),false,particles);stanceUntil=t+e(4);break
          case 10000129:stanceUntil=t+e(12);joy=0;extraSkillReady=t+1;break
          case 10000136:schedule(t+.4,eName,'E',e(1),0,0,false,particles);stanceUntil=t+e(6);for(let i=1;i<=Math.floor(e(6)/1.5);i++)schedule(t+i*1.5,eName+' · Core','E',e(3));break
          case 10000137:schedule(t+.4,eName,'E',e(1),0,0,false,particles);momentum=true;break
          case 10000143:schedule(t+.4,eName,'E',e(1),0,0,false,particles);stanceUntil=t+e(12);windEssence=2;windLevel=0;extraSkillReady=t+1;break
          case 10000147:schedule(t+.4,eName,'E',e(1),0,0,false,particles);stanceUntil=t+e(11);break
          case 10000149:schedule(t+.4,eName,'E',e(1),0,0,false,particles);stanceUntil=t+e(21);for(let i=1;i<=Math.floor(e(21)/2);i++){schedule(t+i*2,eName+' · Crown','E',e(3));schedule(t+i*2+.08,eName+' · Crown','E',e(3))}break
          default:schedule(t+.4,eName,'E',e(1),0,0,false,particles);stanceUntil=t+e(2);break
        }
      }else if(options.useNormals){
        const active=t<stanceUntil,combo=normalHits[id],index=normalIndex++%combo.length
        const physical=profile.weapon!=='Catalyst'&&!(active&&(manekin||id===10000129||id===10000143||id===10000147))
        if(id===10000129&&active&&joy>=3&&t>=extraSkillReady&&normalCounter<3){cast(t,'E');for(let j=0;j<4;j++)schedule(t+.2+j*.16,eName+' · Etched','E',e(17),0,0,false,particles/4);joy=0;normalCounter++;extraSkillReady=t+1;actionReady=t+.95}
        else if(id===10000143&&active&&windEssence>=2&&t>=extraSkillReady){cast(t,'E');windEssence-=2;windLevel=Math.min(3,windLevel+1);if(windLevel===1)schedule(t+.3,eName+' · Windborne','E',e(2));if(windLevel===2){schedule(t+.3,eName+' · Windborne','E',e(3));schedule(t+.6,eName+' · Spirit Blade','E',e(4))}if(windLevel===3){for(let j=0;j<4;j++)schedule(t+.2+j*.16,eName+' · Spirit Blade','E',e(6));schedule(t+.9,eName+' · Final','E',e(8))}extraSkillReady=t+1.2;actionReady=t+1.1}
        else if(id===10000137&&momentum){cast(t,'N');schedule(t+.65,nName+' · Mortar','N',n(5));momentum=false;actionReady=t+.85;if(con>=1)addEnergy(6)}
        else {cast(t,'N');const time=profile.weapon==='Claymore'?.85:.6;for(const [j,param] of combo[index].entries()){const ratio=id===10000129&&active?e(param):id===10000147&&active?e(7+index):n(param);schedule(t+.25+j*.08,nName,'N',ratio,0,0,physical)}if(id===10000129&&active)joy++;if(id===10000143&&active){windEssence++;schedule(t+.4,eName+' · Wind Pinion','E',e(10))}actionReady=t+time}
      }
    }
    if(frame%60===0)timeline.push({time:t,damage:total,energy})
  }
  timeline.push({time:duration,damage:total,energy})
  return {total,dps:total/duration,duration,iterations:1,castCounts,sources:[...sourceMap.values()].sort((a,b)=>b.damage-a.damage),timeline,events,energy,cost,unsupportedWeapon,unsupportedSets,partialSets,engine:'fallback'}
}
