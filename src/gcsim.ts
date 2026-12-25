import type {Character, Property} from './data'
import catalog from './gcsimCatalog.json' with { type: 'json' }
import type {SimulationOptions} from './dps'
import type {TalentLevels} from './talents'

export const ENGINE_COMMIT = 'f562f01bdb2e4caadcf0ce70faf0a0a03aa79a3b'
export const ITERATIONS = 32
export const artifactSetId = (id:number) => id >= 2000000 ? Math.floor(id/10)-200000 : id >= 200000 ? id-200000 : id
const elements:Record<string,string> = {Anemo:'Wind',Cryo:'Ice',Dendro:'Grass',Electro:'Electric',Geo:'Rock',Hydro:'Water',Pyro:'Fire'}
const characterCatalog = catalog.character
const weapons = new Map(catalog.weapon.map(w=>[w.id,w.key]))
const sets = new Map(catalog.artifact.map(s=>[s.id,s.key]))
export const getCombatCharacter = (character:Character)=>characterCatalog.find(c=>c.id===character.id&&c.element===elements[character.element]) ?? (character.id!==10000005&&character.id!==10000007?characterCatalog.find(c=>c.id===character.id):undefined)
export function getCharacterSimulationNote(id:number):[string,string,string]|undefined {
  if(id===10000149)return ['자애 형태(E 짧게 누르기) 기준. 공격 타이밍, 봉인 단축 및 일부 돌파·별 반응 효과는 근사 또는 미구현입니다.','Love form (tap E). Attack timing, seal reduction and some constellation and Stellar effects are approximate or unimplemented.','慈愛形態（E短押し）。攻撃タイミング・封印短縮・一部の命ノ星座と星反応効果は近似または未実装です。']
  if(id===10000100)return ['독립 팽이 기준. 공격 타이밍과 원소 입자 생성 확률은 근사합니다.','Independent Turbo Twirly mode. Attack timing and particle generation probability are estimates.','独立コマモード。攻撃タイミングと粒子生成確率は近似です。']
}

// HoYoLAB reports artifact main/substats as flat values or display percentages.
// Pass the original pieces to gcsim so base stats, weapon and set passives are calculated once.
const statKeys:Record<number,string> = {2:'hp',3:'hp%',5:'atk',6:'atk%',8:'def',9:'def%',20:'cr',22:'cd',23:'er',26:'heal',28:'em',30:'phys%',40:'pyro%',41:'electro%',42:'hydro%',43:'dendro%',44:'anemo%',45:'geo%',46:'cryo%'}
const numberValue=(p:Property|null|undefined)=>{
  const input=(p?.value??p?.final??'').replaceAll(',','')
  const value=Number.parseFloat(input)
  return Number.isFinite(value)?value/(input.includes('%')?100:1):undefined
}
const maxLevels=[20,40,50,60,70,80,90]
function getLevelCap(level:number,promote?:number) {
  if(level>90)return 100
  if(promote!==undefined&&maxLevels[promote]>=level)return maxLevels[promote]
  // At an ascension boundary HoYoLAB does not provide character ascension yet.
  return maxLevels.find(cap=>cap>level)??90
}
function setCounts(character:Character){
  const counts=new Map<number,number>()
  for(const artifact of character.artifacts??[])if(artifact.set.id){const id=artifactSetId(artifact.set.id);counts.set(id,(counts.get(id)??0)+1)}
  return counts
}
const passiveOnlySets=new Set([10004,10009,10010,10011,10013,15009,15010,15011,15012,15013,15049,15050])
export function getEquipmentCoverage(character:Character){
  return {unsupportedWeapon:!character.weapon||!weapons.has(character.weapon.id),unsupportedSets:[...setCounts(character)].filter(([id,count])=>count>=2&&!sets.has(id)&&!passiveOnlySets.has(id)).map(([id])=>id),partialSets:[...setCounts(character)].filter(([id,count])=>id===10013&&count>=2||id===10010&&count>=4||id===10011&&count>=4||[15049,15050].includes(id)&&count>=4).map(([id])=>id)}
}
export function canRunEngine(character:Character){
  return Boolean(getCombatCharacter(character)&&character.weapon&&weapons.has(character.weapon.id)&&character.artifacts!==null&&character.artifacts.every(a=>a.main&&numberValue(a.main)!==undefined&&a.subs!==null&&a.subs.every(p=>numberValue(p)!==undefined)))
}
const actionFor=(key:string)=>{
  // Ganyu and Neuvillette use their charged attack as the primary filler.
  // Other characters default to normal attacks so the auto-rotation never stalls on stamina.
  if(key==='ganyu')return 'aim'
  if(key==='neuvillette')return 'charge'
  return 'attack'
}
function characterConfig(character:Character,talents:TalentLevels,fullEnergy:boolean){
  const profile=getCombatCharacter(character),weapon=character.weapon
  if(!profile||!weapon||!canRunEngine(character))throw new Error('Missing character, weapon or artifact data for gcsim.')
  const key=profile.key, weaponKey=weapons.get(weapon.id)!
  const level=Math.min(100,Math.max(1,Math.round(character.level))),weaponLevel=Math.min(90,Math.max(1,Math.round(weapon.level)))
  const talent=(n:number)=>Math.min(10,Math.max(1,Math.round(n)))
  const lines=[`${key} char lvl=${level}/${getLevelCap(level)} cons=${Math.min(6,Math.max(0,Math.round(character.actived_constellation_num)))} talent=${talent(talents.normalLevel)},${talent(talents.skillLevel)},${talent(talents.burstLevel)}${fullEnergy?'':' +params=[start_energy=0]'};`,`${key} add weapon="${weaponKey}" refine=${Math.min(5,Math.max(1,Math.round(weapon.affix_level)))} lvl=${weaponLevel}/${getLevelCap(weaponLevel,weapon.promote_level)};`]
  const stats=new Map<string,number>()
  const addStat=(name:string,value:number)=>stats.set(name,(stats.get(name)??0)+value)
  for(const artifact of character.artifacts??[])for(const property of [artifact.main,...(artifact.subs??[])]){
    if(!property)continue
    const name=statKeys[property.property_type],value=numberValue(property)
    if(name&&value!==undefined)addStat(name,value)
  }
  for(const [id,count] of setCounts(character)){
    const setKey=sets.get(id)
    if(setKey&&count>=2)lines.push(`${key} add set="${setKey}" count=${count>=4?4:2};`)
    // Unimplemented low-rarity sets with relevant permanent stats.
    else if(id===10010&&count>=2)addStat('hp',1000)
    else if(id===10011&&count>=2)addStat('def',100)
    else if(id===15049&&count>=2)addStat('atk%',.18)
    else if(id===15050&&count>=2)addStat('er',.2)
  }
  if(stats.size)lines.push(`${key} add stats ${[...stats].map(([name,value])=>`${name}=${Number(value.toFixed(6))}`).join(' ')};`)
  return {key,cost:profile.cost??0,lines}
}
function autoActions(key:string,useNormals:boolean){
  const filler=useNormals?`if .${key}.${actionFor(key)}.ready { ${key} ${actionFor(key)}; } else { sleep(12); }`:'sleep(12);'
  if(key==='mavuika')return `${mavuikaRotation(useNormals)} else { ${filler} }`
  if(key==='kachina'||key==='anastasya'){
    const skillCondition=key==='kachina'?'.kachina.skill.ready && !.kachina.nightsoul.state':'.anastasya.skill.ready'
    return `if ${skillCondition} { ${key} skill; } else if .${key}.burst.ready { ${key} burst; } else { ${filler} }`
  }
  const skillCondition=key==='kinich'?`.${key}.skill.ready && (!.${key}.nightsoul.state || .${key}.nightsoul.points >= 20)`:`.${key}.skill.ready`
  return `if .${key}.burst.ready { ${key} burst; } else if ${skillCondition} { ${key} skill; } else { ${filler} }`
}
function mavuikaRotation(useNormals:boolean){
  const charge=useNormals?'if .mavuika.charge.ready { mavuika charge[hold=45]; } else { sleep(12); }':'sleep(12);'
  return `if .mavuika.skill.ready && !.mavuika.nightsoul.state { mavuika skill[hold=1]; } else if .mavuika.fightingspirit >= 200 && .mavuika.burst.ready { mavuika burst; } else if .mavuika.nightsoul.state { ${charge} }`
}
// The rotating Flamestrider hitbox misses targets at the center if they are too small.
function targetConfig(options:Pick<SimulationOptions,'enemyLevel'|'resistance'>,hasMavuika:boolean){
  return `target lvl=${Math.round(options.enemyLevel)} resist=${options.resistance/100}${hasMavuika?' radius=2':''};`
}
export function buildCombatConfig(character:Character,options:SimulationOptions,iterations=ITERATIONS){
  const {key,lines}=characterConfig(character,options,options.fullEnergy)
  return [`options duration=${Math.round(options.duration)} iteration=${iterations};`, targetConfig(options,key==='mavuika'),...lines,`active ${key};`,`while 1 { ${autoActions(key,options.useNormals)} }`].join('\n')
}

export type PartyMemberOptions={character:Character;talents:TalentLevels;fieldTime?:number}
export type PartySimulationOptions=Pick<SimulationOptions,'duration'|'enemyLevel'|'resistance'|'fullEnergy'|'useNormals'>
export const MAX_PARTY_SIZE=4
export const DEFAULT_FIELD_TIME=4
export function buildPartyCombatConfig(members:readonly PartyMemberOptions[],options:PartySimulationOptions,iterations=ITERATIONS){
  if(members.length<2||members.length>MAX_PARTY_SIZE)throw new Error('Party simulation requires 2 to 4 characters.')
  const configs=members.map(member=>characterConfig(member.character,member.talents,options.fullEnergy))
  if(new Set(configs.map(c=>c.key)).size!==members.length)throw new Error('Party characters must be unique.')
  const lines=[`options duration=${Math.round(options.duration)} iteration=${iterations} swap_delay=12;`, targetConfig(options,configs.some(c=>c.key==='mavuika')),...configs.flatMap(c=>c.lines),`active ${configs[0].key};`,'while 1 {']
  configs.forEach(({key},index)=>{
    if(key==='anastasya')lines.push('  while .anastasya.sealed { sleep(12); }')
    lines.push(`  if !.${key}.onfield { ${key} swap; }`)
    if(key==='mavuika'){
      lines.push(`  ${mavuikaRotation(options.useNormals)}`,`  while .mavuika.nightsoul.state { ${mavuikaRotation(options.useNormals)} }`)
      return
    }
    const fieldTime=members[index].fieldTime??DEFAULT_FIELD_TIME
    if(!Number.isFinite(fieldTime)||fieldTime<1||fieldTime>20)throw new Error('Field time must be between 1 and 20 seconds.')
    lines.push(`  let end${index} = f() + ${Math.round(fieldTime*60)};`,`  while f() < end${index} { ${autoActions(key,options.useNormals)} }`)
  })
  return [...lines,'}'].join('\n')
}

export type SourceDamage={name:string;damage:number;hits:number}
export type EngineResult={total:number;dps:number;duration:number;iterations:number;castCounts:{N:number;E:number;Q:number};sources:SourceDamage[];timeline:{time:number;damage:number;energy:number}[];events:{time:number;action:'E'|'Q';energy:number}[];energy:number;cost:number;unsupportedSets:number[];partialSets:number[];unsupportedWeapon:boolean;engine:'gcsim'|'fallback'}
export type EngineProgress={completed:number;total:number}
export type PartyMemberResult={key:string;damage:number;dps:number;fieldTime:number;castCounts:EngineResult['castCounts'];sources:SourceDamage[];reactions:{name:string;count:number}[]}
export type PartyResult={total:number;dps:number;duration:number;iterations:number;members:PartyMemberResult[];timeline:{time:number;damage:number}[];events:{time:number;key:string;action:'swap'|'E'|'Q';energy:number;cost:number}[];reactions:{name:string;count:number}[]}
type EngineRequest={config:string;iterations:number;fullEnergy:boolean;duration:number} & ({mode:'single';cost:number}|{mode:'party';members:{key:string;cost:number}[]})
function runWorker<T>(request:EngineRequest,onProgress?:(progress:EngineProgress)=>void,signal?:AbortSignal):Promise<T>{
  return new Promise((resolve,reject)=>{
    if(signal?.aborted){reject(new DOMException('Aborted','AbortError'));return}
    const worker = new Worker(new URL(`${import.meta.env.BASE_URL}gcsim/worker.js`,document.baseURI))
    const stop=()=>{worker.terminate();signal?.removeEventListener('abort',abort)}
    const abort=()=>{stop();reject(new DOMException('Aborted','AbortError'))}
    signal?.addEventListener('abort',abort,{once:true})
    worker.onerror=event=>{stop();reject(new Error(event.message||'gcsim worker failed'))}
    worker.onmessage=({data})=>{
      if(data.type==='progress')onProgress?.({completed:data.completed,total:request.iterations})
      else if(data.type==='error'){stop();reject(new Error(data.message))}
      else if(data.type==='result'){stop();resolve(data.result)}
    }
    worker.postMessage(request)
  })
}
export async function runEngine(character:Character, options:SimulationOptions,onProgress?:(progress:EngineProgress)=>void, signal?:AbortSignal):Promise<EngineResult>{
  const config=buildCombatConfig(character,options)
  const result=await runWorker<Omit<EngineResult,'engine'|'unsupportedWeapon'|'unsupportedSets'|'partialSets'>>({mode:'single',config,iterations:ITERATIONS,cost:getCombatCharacter(character)?.cost??0,fullEnergy:options.fullEnergy,duration:Math.round(options.duration)},onProgress,signal)
  return {...result,...getEquipmentCoverage(character),engine:'gcsim'}
}
export function runPartyEngine(members:readonly PartyMemberOptions[],options:PartySimulationOptions,onProgress?:(progress:EngineProgress)=>void,signal?:AbortSignal):Promise<PartyResult>{
  const config=buildPartyCombatConfig(members,options)
  const profiles=members.map(({character})=>getCombatCharacter(character)!)
  return runWorker<PartyResult>({mode:'party',config,iterations:ITERATIONS,members:profiles.map(({key,cost})=>({key,cost:cost??0})),fullEnergy:options.fullEnergy,duration:Math.round(options.duration)},onProgress,signal)
}
