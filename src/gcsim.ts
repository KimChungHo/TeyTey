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
  return `if .mavuika.skill.ready && !.mavuika.nightsoul.state { mavuika skill[hold=1]; } else if .mavuika.burst.ready { mavuika burst; } else if .mavuika.nightsoul.state { ${charge} }`
}

// A party turn consists of an opening, a character's active damage window or
// attack sequence, and any remaining setup actions before the next swap.
const normalAttackWindows:Record<string,string>={
  noelle:'noelle-burst',
  skirk:'seven-phase-flash', varka:'sturm-und-drang', alyosha:'alyosha-burst',
}

function partyActions(key:string,useNormals:boolean){
  const action=(name:string)=>`${key} ${name};`
  const ready=(name:string)=>`.${key}.${name}.ready`
  const cast=(name:string,params='',after='')=>`if ${ready(name)} { ${action(name+params)} ${after} }`
  const E=cast('skill'),Q=cast('burst')
  const N=action('attack'),C=action('charge')
  const attack=useNormals?`if ${ready('attack')} { ${N} } else { sleep(12); }`:'sleep(12);'
  const normals=(count:number)=>N.repeat(count)
  const combo=(count:number)=>`${normals(count)} if .stam >= 50 && ${ready('charge')} { ${C} }`
  const attacks=(sequence:string)=>useNormals?sequence:''
  const window=(condition:string,body=attack)=>`while ${condition} { ${body} }`
  const status=(name:string)=>`.${key}.status.${name} > 0`
  const nightsoul=`.${key}.nightsoul.state`
  const active=(name:string,body=attack)=>attacks(window(status(name),body))
  const repeat=(count:number,body:string)=>`for let i = 0; i < ${count}; i = i + 1 { ${body} }`

  switch(key){
    case 'mavuika':
      return `${mavuikaRotation(useNormals)} ${window(nightsoul,mavuikaRotation(useNormals))}`
    case 'kinich':
      return `${E} ${Q} ${attacks(window(nightsoul,`if .kinich.nightsoul.duration > 60 && .kinich.nightsoul.points >= 20 && ${ready('skill')} { ${action('skill')} } else { ${attack} }`))}`
    case 'chasca':
      return `${Q} ${E} ${attacks(window(nightsoul,action('aim')))}`
    case 'mualani':
      return `${E} ${attacks(window(nightsoul,`if .mualani.momentum >= 3 { ${N} } else { ${action('walk')} }`))} ${Q}`
    case 'ifa':
      return `${Q} ${E} ${attacks(window(nightsoul))}`
    case 'xilonen':
      return `${cast('skill','',attacks(normals(2)))} ${Q}`
    case 'iansan':
      return `${cast('skill','',attacks(N))} ${Q}`
    case 'kachina':
      return `if !${nightsoul} { ${E} } ${Q}`
    case 'wanderer':
      return `if ${ready('skill')} { ${action('skill')} ${window('.wanderer.skydweller-points > 0')} if ${ready('burst')} { ${action('burst')} } else { ${cast('low_plunge')} } } else { ${Q} }`
    case 'hutao':
      return `${E} ${attacks(window(`${status('paramita')} && (!${ready('burst')} || .hutao.status.paramita > 60)`,combo(1)))} ${Q}`
    case 'clorinde':
      return `${Q} ${E} ${attacks(window(status('clorinde-night-watch'),`if .clorinde.bolratio >= 1 && ${ready('skill')} { ${action('skill')} } else { ${attack} }`))}`
    case 'cyno':
      return `${E} ${Q} ${attacks(window(status('cyno-q'),`if ${ready('skill')} { ${action('skill')} } else { ${attack} }`))}`
    case 'raidenshogun':
      return `${E} ${Q} ${active('raidenburst',combo(3))}`
    case 'razor':
      return `${E} ${Q} ${attacks(window(status('razor-q'),`if ${ready('skill')} { ${action('skill')} } else { ${attack} }`))}`
    case 'kaveh':
      return `${E} ${Q} ${attacks(window(status('kaveh-q'),`if ${ready('skill')} { ${action('skill')} } else { ${attack} }`))}`
    case 'xiao':
      return `${E} ${E} ${Q} ${active('xiaoburst',action('jump')+action('high_plunge'))}`
    case 'gaming': {
      const plunge=cast('skill','',action('low_plunge'))
      return `${plunge} ${Q} ${window(status('gaming-q'),`if ${ready('skill')} { ${action('skill')} ${action('low_plunge')} } else { ${attack} }`)}`
    }
    case 'varesa': {
      const plunge=cast('skill','',attacks(action('charge')+action('high_plunge')))
      return `${plunge} ${Q} ${plunge} ${Q}`
    }
    case 'neuvillette':
      return `${E} ${Q} ${attacks(`if .neuvillette.droplets >= 3 { ${window('.neuvillette.droplets >= 3',C)} } else { ${C} }`)}`
    case 'alhaitham':
      return `${cast('burst','',attacks(normals(2)))} ${E} ${attacks(window('.alhaitham.mirrors > 0'))}`
    case 'arlecchino':
      return `${Q} ${cast('skill','',attacks(C))} ${attacks(`for let i = 0; i < 24 && .arlecchino.bolratio >= 0.3; i = i + 1 { ${N} }`)}`
    case 'aratakiitto':
      return `${Q} ${E} ${active('itto-q',`${normals(4)} ${repeat(3,`if ${ready('charge')} && .stam >= 50 { ${C} }`)} ${E}`)}`
    case 'eula':
      return `${E} ${cast('burst','',attacks(`${normals(4)} ${cast('skill','[hold=1]')} ${window('.status.eula-q > 0')}`))}`
    case 'dehya':
      return `${E} ${Q} ${window(status('dehya-burst'),'sleep(12);')}`
    case 'freminet':
      return `${Q} ${E} ${attacks(window(status('freminet-stalking'),`${normals(4)} ${E}`))}`
    case 'flins':
      return `${E} ${Q} ${attacks(window(status('manifest-flame'),`if ${ready('burst')} { ${action('burst')} } else { ${attack} }`))}`
    case 'zibai':
      return `${E} ${Q} ${attacks(window(status('zibai-skill'),`if .zibai.radiance >= 70 && ${ready('skill')} { ${action('skill')} } else { ${attack} }`))}`
    case 'diluc':
      return `${Q} ${cast('skill','',attacks(normals(2)))} ${cast('skill','',attacks(normals(2)))} ${E}`
    case 'tartaglia':
      return `${Q} ${E} ${attacks(`if ${status('tartagliamelee')} { ${repeat(4,combo(3))} }`)}`
    case 'keqing':
      return `${E} ${Q} ${E} ${attacks(repeat(3,combo(1)))}`
    case 'kamisatoayaka':
      return `${action('dash')} ${E} ${Q} ${attacks(repeat(2,combo(2)))}`
    case 'navia':
      return `${Q} ${cast('skill','',attacks(normals(3)))} ${cast('skill','',attacks(normals(3)))}`
    case 'tighnari':
      return `${cast('skill','',attacks(action('aim[hold=2]').repeat(3)))} ${Q}`
    case 'lyney':
      return `${attacks(action('aim[hold=2]').repeat(2))} ${Q} ${E}`
    case 'ganyu':
      return `${E} ${Q} ${attacks(action('aim').repeat(3))}`
    case 'kamisatoayato':
      return `${Q} ${E} ${active('soukaikanka')}`
    case 'yoimiya':
      return `${E} ${active('yoimiyaskill')} ${Q}`
    case 'wriothesley':
      return `${E} ${active('wriothesley-e',combo(3))} ${Q}`
    case 'yanfei':
      return `${E} ${Q} ${attacks(`if ${status('yanfei-q')} { ${window(status('yanfei-q'),combo(3))} } else { ${repeat(2,combo(3))} }`)}`
    case 'sangonomiyakokomi':
      return `${E} ${cast('burst','',attacks(window('.status.kokomiburst > 0')))}`
    case 'klee':
      return `${E} if ${ready('burst')} { ${action('burst')} ${attacks(window('.status.kleeq > 0',combo(2)))} } else { ${attacks(repeat(2,combo(2)))} }`
    case 'sethos':
      return `${E} if ${ready('burst')} { ${action('burst')} ${active('sethos-burst')} } else { ${attacks(action('aim[hold=2]').repeat(2))} }`
    case 'sandrone':
      return `${E} ${Q} ${attacks(C)}`
    case 'shikanoinheizou':
      return `${attacks(combo(2))} ${Q} ${E}`
    case 'ningguang':
      return `${E} ${Q} ${attacks(repeat(2,combo(2)))} ${E}`
    case 'nilou':
      return `${E} ${cast('skill')} ${cast('skill')} ${cast('skill')} ${Q}`
    case 'durin':
      return `${E} ${E} ${Q}`
    case 'yaemiko':
      return `${E} ${E} ${E} ${cast('burst','',E.repeat(3))}`
    case 'fischl':
      return `if !(${status('oz-active')}) { if ${ready('skill')} { ${action('skill')} } else { ${Q} } }`
    case 'kujousara':
      return `${cast('skill','',attacks(action('aim')))} ${Q}`
    case 'faruzan':
      return `${E} ${attacks(action('aim'))} ${Q}`
    case 'kaedeharakazuha':
      return `${cast('skill','',action('high_plunge'))} ${Q}`
    case 'xianyun':
      return `${cast('skill','',action('high_plunge'))} ${Q}`
    case 'zhongli':
      return `${cast('skill','[hold=1]')} ${Q}`
    case 'diona':
      return `${cast('skill','[hold=1]')} ${Q}`
    case 'yunjin':
      return `${cast('skill','[hold=1]')} ${Q}`
    case 'anastasya':
      return `${E} ${Q}`
    case 'yumemizukimizuki':
      return `${Q} ${E} ${window(status('dreamdrifter-state'),'sleep(12);')}`
    case 'yaoyao':
      return `${E} ${cast('burst','',`sleep(12); ${window(status('yaoyaoburst'),attack)}`)}`
  }

  const normalWindow=normalAttackWindows[key]
  if(normalWindow)return `${E} ${Q} ${active(normalWindow)}`
  // Off-field damage dealers, healers and buffers finish after casting their
  // available abilities. A normal attack fills a turn with neither available.
  return `if ${ready('skill')} || ${ready('burst')} { ${E} ${Q} } else { ${useNormals?attack:'sleep(12);'} }`
}
// The rotating Flamestrider hitbox misses targets at the center if they are too small.
function targetConfig(options:Pick<SimulationOptions,'enemyLevel'|'resistance'>,hasMavuika:boolean){
  return `target lvl=${Math.round(options.enemyLevel)} resist=${options.resistance/100}${hasMavuika?' radius=2':''};`
}
export function buildCombatConfig(character:Character,options:SimulationOptions,iterations=ITERATIONS){
  const {key,lines}=characterConfig(character,options,options.fullEnergy)
  return [`options duration=${Math.round(options.duration)} iteration=${iterations};`, targetConfig(options,key==='mavuika'),...lines,`active ${key};`,`while 1 { ${autoActions(key,options.useNormals)} }`].join('\n')
}

export type PartyMemberOptions={character:Character;talents:TalentLevels}
export type PartySimulationOptions=Pick<SimulationOptions,'duration'|'enemyLevel'|'resistance'|'fullEnergy'|'useNormals'>
export const MAX_PARTY_SIZE=4
export function buildPartyCombatConfig(members:readonly PartyMemberOptions[],options:PartySimulationOptions,iterations=ITERATIONS){
  if(members.length<2||members.length>MAX_PARTY_SIZE)throw new Error('Party simulation requires 2 to 4 characters.')
  const configs=members.map(member=>characterConfig(member.character,member.talents,options.fullEnergy))
  if(new Set(configs.map(c=>c.key)).size!==members.length)throw new Error('Party characters must be unique.')
  const lines=[`options duration=${Math.round(options.duration)} iteration=${iterations} swap_delay=12;`, targetConfig(options,configs.some(c=>c.key==='mavuika')),...configs.flatMap(c=>c.lines),`active ${configs[0].key};`,'while 1 {','  let cycleStart = f();']
  configs.forEach(({key})=>{
    const turn=`if !.${key}.onfield { ${key} swap; } ${partyActions(key,options.useNormals)}`
    lines.push(key==='anastasya'?`  if !.anastasya.sealed { ${turn} }`:`  ${turn}`)
  })
  lines.push('  if f() == cycleStart { sleep(12); }')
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
