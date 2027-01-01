// SPDX-License-Identifier: AGPL-3.0-or-later
import type {Character, Property} from './data'
import catalog from './gcsimCatalog.json' with { type: 'json' }
import type {SimulationOptions} from './dps'
import type {TalentLevels} from './talents'
import type {LocalizedText} from './localization'
import {specialActionLabels,getSpecialActions,buildSpecialAction,isSpecialAction,createActionContext,type SpecialActionId} from './characterSpecialActions'
import {burstReady,particleAction,particleState,waitForSkillParticles} from './gcsimEnergy'

export const ENGINE_COMMIT = 'f562f01bdb2e4caadcf0ce70faf0a0a03aa79a3b'
export const ITERATIONS = 32
export const ANASTASYA_ID = 10000149
export const MAVUIKA_ID = 10000106
export type CombatRole = 'main'|'sub'|'support'
export type AnastasyaRole = CombatRole
export const artifactSetId = (id:number) => id >= 2000000 ? Math.floor(id/10)-200000 : id >= 200000 ? id-200000 : id
const elements:Record<string,string> = {Anemo:'Wind',Cryo:'Ice',Dendro:'Grass',Electro:'Electric',Geo:'Rock',Hydro:'Water',Pyro:'Fire'}
const characterCatalog = catalog.character
const weapons = new Map(catalog.weapon.map(w=>[w.id,w.key]))
const sets = new Map(catalog.artifact.map(s=>[s.id,s.key]))
export const getCombatCharacter = (character:Character)=>characterCatalog.find(c=>c.id===character.id&&c.element===elements[character.element]) ?? (character.id!==10000005&&character.id!==10000007?characterCatalog.find(c=>c.id===character.id):undefined)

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
    return `if ${skillCondition} { ${key} skill; } else if ${burstReady(key)} { ${key} burst; } else { ${filler} }`
  }
  const skillCondition=key==='kinich'?`.${key}.skill.ready && (!.${key}.nightsoul.state || .${key}.nightsoul.points >= 20)`:`.${key}.skill.ready`
  return `if ${burstReady(key)} { ${key} burst; } else if ${skillCondition} { ${key} skill; } else { ${filler} }`
}
function mavuikaRotation(useNormals:boolean){
  const {stateCast}=createActionContext('mavuika',()=>'',1)
  const charge=useNormals?`if .mavuika.charge.ready { ${stateCast('.mavuika.nightsoul.state','charge','[hold=45]')} } else { sleep(12); }`:'sleep(12);'
  return `if .mavuika.skill.ready && !.mavuika.nightsoul.state { mavuika skill[hold=1]; } else if .mavuika.burst.ready { mavuika burst; } else if .mavuika.nightsoul.state { ${charge} }`
}

// A party turn consists of an opening, a character's active damage window or
// attack sequence, and any remaining setup actions before the next swap.
const normalAttackWindows:Record<string,string>={
  noelle:'noelle-burst',
  skirk:'seven-phase-flash', varka:'sturm-und-drang', alyosha:'alyosha-burst',
}

// Roles describe how a kit contributes to the party. Constellation-dependent
// roles unlock separately, so a character can still have other roles at C0.
const defaultMainRoles=new Set([
  'mavuika','raidenshogun','ganyu','kamisatoayato','sangonomiyakokomi','dehya',
  'navia','kamisatoayaka','keqing','skirk','ningguang','shikanoinheizou',
  'tartaglia','yoimiya','yumemizukimizuki','sandrone','alyosha','klee','yanfei',
])
const defaultSubRoles=new Set([
  'anastasya','fischl','yaemiko','nahida','sucrose','mona','lisa','kaeya','rosaria',
  'chongyun','beidou','jean','bennett','candace','zhongli','qiqi','aloy','amber',
  'venti','columbina','xingqiu','xinyan','kachina','xilonen','nilou','xianyun',
  'chiori','yelan','furina','kaedeharakazuha','lynette','dori','lauma',
  'aetherpyro','luminepyro','aethercryo','luminecryo','emilie','lanyan',
])
const mainRoles=new Set([
  ...defaultMainRoles,...defaultSubRoles,
  'alhaitham','aratakiitto','arlecchino','chasca','clorinde','cyno','diluc','eula',
  'flins','freminet','gaming','hutao','ifa','kaveh','kinich','lyney','mualani',
  'neuvillette','noelle','razor','sethos','tighnari','varesa','varka','wanderer','wriothesley','xiao','zibai',
])
const subRoles=new Set([
  ...defaultMainRoles,...defaultSubRoles,
  'aetheranemo','aetherdendro','aethergeo','aetherhydro','albedo','charlotte','citlali',
  'collei','durin','escoffier','faruzan','illuga','ineffa','kirara','kujousara','kukishinobu',
  'layla','linnea','lumineanemo','luminedendro','luminegeo','luminehydro','odette','ororon',
  'prune','sigewinne','thoma','vodyanitsa','xiangling','yaoyao',
])
// Yanfei's C4 alternative is shield support, and Xilonen's short rotation
// is a support rotation rather than an off-field damage sequence.
subRoles.delete('yanfei')
subRoles.delete('xilonen')
const supportRoles=new Set([
  'aetheranemo','aethercryo','aetherdendro','aetherelectro','aethergeo','aetherpyro',
  'lumineanemo','luminecryo','luminedendro','lumineelectro','luminegeo','luminepyro',
  'aino','albedo','aloy','alyosha','amber','anastasya','baizhu','barbara','beidou','bennett',
  'candace','charlotte','chevreuse','citlali','collei','columbina','dahlia','dehya','diona','dori',
  'durin','escoffier','faruzan','fischl','furina','ganyu','gorou','iansan','ifa','illuga','ineffa',
  'jahoda','jean','kachina','kaedeharakazuha','kamisatoayaka','kamisatoayato','kirara','klee','kujousara',
  'kukishinobu','lanyan','lauma','layla','linnea','lisa','lynette','mavuika','mika','mona','nahida',
  'nicole','nilou','ningguang','noelle','odette','ororon','prune','qiqi','raidenshogun','rosaria',
  'sangonomiyakokomi','sayu','shenhe','shikanoinheizou','sigewinne','sucrose','thoma','venti','vodyanitsa','xianyun',
  'xilonen','xingqiu','xinyan','yanfei','yaoyao','yelan','yoimiya','yumemizukimizuki','yunjin','zhongli',
  'chongyun','sandrone',
])
const preferredSupportRoles=new Set([
  'aetheranemo','aetherdendro','aetherelectro','lumineanemo','luminedendro','lumineelectro',
  'aino','alyosha','baizhu','barbara','bennett','candace','charlotte','chevreuse','citlali','dahlia',
  'diona','dori','durin','faruzan','gorou','iansan','illuga','jahoda','jean','kaedeharakazuha','kirara',
  'kujousara','kukishinobu','lanyan','lauma','layla','lynette','mika','mona','nicole','nilou','prune',
  'qiqi','sayu','shenhe','sigewinne','sucrose','thoma','vodyanitsa','xianyun','xilonen','yaoyao','yunjin','zhongli',
])
const minimumRoleConstellation:Record<string,Partial<Record<CombatRole,number>>>={
  yelan:{main:6},furina:{main:6},kaedeharakazuha:{main:6},lynette:{main:6},dori:{main:6},
  lauma:{main:6},emilie:{main:6},aetherpyro:{main:6,support:1},luminepyro:{main:6,support:1},
  klee:{sub:4,support:2},yanfei:{support:4},kamisatoayaka:{support:4},amber:{support:6},aethergeo:{support:1},luminegeo:{support:1},
  faruzan:{sub:6},illuga:{sub:2},kirara:{sub:4},
}
function defaultRoleForKey(key:string):CombatRole {
  if(preferredSupportRoles.has(key))return 'support'
  if(defaultMainRoles.has(key)||mainRoles.has(key)&&!subRoles.has(key))return 'main'
  if(subRoles.has(key))return 'sub'
  return supportRoles.has(key)?'support':'main'
}
export function getPartyRoles(character:Character):CombatRole[] {
  const key=getCombatCharacter(character)?.key
  if(!key)return []
  const constellation=character.actived_constellation_num??0
  const roles:CombatRole[]=[]
  for(const [role,keys] of [['main',mainRoles],['sub',subRoles],['support',supportRoles]] as const){
    if(keys.has(key)&&constellation>=(minimumRoleConstellation[key]?.[role]??0))roles.push(role)
  }
  return roles
}
export function getPartyDefaultRole(character:Character):CombatRole|undefined {
  const key=getCombatCharacter(character)?.key
  if(!key)return undefined
  const roles=getPartyRoles(character),preferred=defaultRoleForKey(key)
  return roles.includes(preferred)?preferred:roles[0]
}

function anastasyaDoomRotation(partyKeys:readonly string[],useNormals:boolean){
  const {stateCast,stateAttack}=createActionContext('anastasya',()=>'',1)
  const honor='.anastasya.honor'
  const doom='.anastasya.doom'
  const pending=[doom,...partyKeys.filter(key=>key!=='anastasya').map(key=>`.anastasya.sealed.${key}`)].join(' || ')
  const condition=`${honor} && (${pending})`
  return `while ${condition} { if ${doom} { ${stateCast(doom,'skill','[hold=0]')} } else { ${useNormals?stateAttack(`${condition} && !${doom}`):'sleep(12);'} } }`
}

function partyRotation(key:string,useNormals:boolean,combatRole:CombatRole=defaultRoleForKey(key),partyKeys:readonly string[]=[]){
  const skillThenBurst:LocalizedText=['E → Q','E → Q','E → Q']
  const burstThenSkill:LocalizedText=['Q → E','Q → E','Q → E']
  const rotation=(actions:string,description:LocalizedText,skillOnly=description)=>({actions,description:useNormals?description:skillOnly})
  const burst=(after='')=>`${waitForSkillParticles(key)} if ${burstReady(key)} { ${particleAction(key,'burst')} ${after} }`
  const {act:action,ready,cast,normals,combo,status,repeat,stateAttack,stateCast,nightsoul}=createActionContext(key,burst,1)
  const E=cast('skill'),Q=burst()
  const N=action('attack'),C=cast('charge')
  const attack=useNormals?`if ${ready('attack')} { ${N} } else { sleep(12); }`:'sleep(12);'
  const attacks=(sequence:string)=>useNormals?sequence:''
  const window=(condition:string,body=useNormals?stateAttack(condition):'sleep(12);')=>`while ${condition} { ${body} }`
  const active=(name:string,body?:string)=>attacks(window(status(name),body))
  const special=(id:SpecialActionId)=>buildSpecialAction(id,key,burst)

  if(key==='anastasya'){
    if(combatRole!=='main')return rotation(cast('skill','[hold=0]'),['E 터치 → 교대','Tap E → swap','E短押し → 交代'])
    const honor='.anastasya.honor'
    return rotation(
      cast('skill','[hold=1]',`${attacks(normals(9))} ${burst(anastasyaDoomRotation(partyKeys,useNormals))} else { ${window(honor)} }`),
      ['E 홀드 → 평타 9회 → 사용 가능 시 Q → 동료 봉인 해제까지 평타, 특수 E 모두 사용 후 교대 (Q 불가 시 명예 형태 종료까지 평타)','Hold E → 9 normals → Q when ready → normals until allies unseal, use all special E casts → swap (normals until Honor ends if Q is unavailable)','E長押し → 通常攻撃9回 → 使用可能時にQ → 味方の封印解除まで通常攻撃、特殊Eを全て使用して交代（Q不可なら名誉形態終了まで通常攻撃）'],
      ['E 홀드 → 사용 가능 시 Q → 동료 봉인 해제까지 대기, 특수 E 모두 사용 후 교대 (Q 불가 시 명예 형태 종료까지 대기)','Hold E → Q when ready → wait until allies unseal, use all special E casts → swap (wait until Honor ends if Q is unavailable)','E長押し → 使用可能時にQ → 味方の封印解除まで待機、特殊Eを全て使用して交代（Q不可なら名誉形態終了まで待機）'],
    )
  }

  if(combatRole==='support')switch(key){
    case 'mavuika':
      return rotation(`${E} ${Q}`,['E 짧게 누르기 → 사용 가능 시 Q로 피해 보너스 제공 → 교대','Tap E → Q when ready for DMG Bonus → swap','E短押し → 使用可能時にQでダメージバフ → 交代'])
    case 'raidenshogun':
      return rotation(
        `${E} ${Q} ${active('raidenburst')}`,
        ['E → Q → Q 종료까지 평타로 파티 에너지 회복 → 교대','E → Q → normals during burst to restore party energy → swap','E → Q → 爆発中の通常攻撃で味方の元素エネルギー回復 → 交代'],
        ['E → Q → 교대','E → Q → swap','E → Q → 交代'],
      )
    case 'durin':
      return rotation(`${E} ${E} ${Q}`,['E → E로 백색 형태 선택 → Q로 내성 감소 → 교대','E → E to select White Flame form → Q for RES Shred → swap','E → Eで白炎の竜形態 → Qで耐性ダウン → 交代'])
    case 'odette':
      return rotation(`${E} ${E}`,['E → E 재발동으로 무도 인형 강화 → 교대','E → recast E to enhance Dance Double → swap','E → E再発動で舞踏の分身を強化 → 交代'])
    case 'chevreuse':
      return rotation(`${Q} if .chevreuse.overcharged-ball { ${cast('skill','[hold=1]')} } else { ${E} }`,['Q → 과부하탄 보유 시 E 홀드, 없으면 E → 교대','Q → hold E with Overcharged Ball, otherwise tap E → swap','Q → 過負荷弾があればE長押し、なければE短押し → 交代'])
    case 'lauma':
      return rotation(`if .verdant-dew > 0 { ${cast('skill','[hold=1]')} } else { ${E} } ${Q}`,['푸른 이슬 보유 시 E 홀드, 없으면 E → Q로 달개화 지원 → 교대','Hold E with Verdant Dew, otherwise tap E → Q for Lunar-Bloom support → swap','翠露があればE長押し、なければE短押し → Qで月開花支援 → 交代'])
    case 'xilonen':
      return rotation(`${cast('skill','',normals(2))} ${Q}`,['E → 평타 2회로 샘플러 활성화 → Q → 교대','E → 2 normals to activate Source Samples → Q → swap','E → 通常攻撃2回でサンプラー起動 → Q → 交代'])
    case 'iansan':
      return rotation(`${cast('skill','',N)} ${Q}`,['E → 평타 1회 → Q로 공격력 버프 → 교대','E → 1 normal attack → Q for ATK buff → swap','E → 通常攻撃1回 → Qで攻撃力バフ → 交代'])
    case 'faruzan':
      return rotation(`${cast('skill','',action('aim'))} ${Q}`,['E → 조준 사격으로 원소 입자 생성 → Q → 교대','E → aimed shot for particles → Q → swap','E → 狙い撃ちで粒子生成 → Q → 交代'])
    case 'kujousara':
      return rotation(`${cast('skill','',`if .kujousara.cons < 2 { ${action('aim')} }`)} ${Q}`,['E → 2돌 미만은 조준 사격 → Q로 공격력 버프 → 교대','E → aimed shot below C2 → Q for ATK buff → swap','E → 2凸未満は狙い撃ち → Qで攻撃力バフ → 交代'])
    case 'kaedeharakazuha':
    case 'xianyun':
      return rotation(`${cast('skill','',action('high_plunge'))} ${Q}`,['E → 낙하 공격 → Q로 파티 지원 → 교대','E → plunge → Q for party support → swap','E → 落下攻撃 → Qでパーティ支援 → 交代'])
    case 'zhongli':
      return rotation(cast('skill','[hold=1]'),['E 홀드로 보호막 생성 → 교대','Hold E to create shield → swap','E長押しでシールド生成 → 交代'])
    case 'diona':
      return rotation(`${cast('skill','[hold=1]')} ${Q}`,['E 홀드로 보호막 → Q로 치유 장판 → 교대','Hold E for shield → Q for healing field → swap','E長押しでシールド → Qで回復フィールド → 交代'])
    case 'yunjin':
      return rotation(`${cast('skill','[hold=1]')} ${Q}`,['E 홀드 → Q로 평타 피해 버프 → 교대','Hold E → Q for Normal Attack buff → swap','E長押し → Qで通常攻撃バフ → 交代'])
    case 'kirara':
      return rotation(E,['E로 보호막 생성 → 교대','E for shield → swap','Eでシールド → 交代'])
    case 'xinyan':
      return rotation(`${E} if .xinyan.cons >= 2 { ${Q} }`,['E로 보호막 → 2돌 이상이면 Q로 보호막 갱신 → 교대','E for shield → Q to refresh shield at C2+ → swap','Eでシールド → 2凸以上ならQでシールド更新 → 交代'])
    case 'yanfei':
      return rotation(`${E} ${Q}`,['E → Q로 4돌 보호막 생성 → 교대','E → Q for C4 shield → swap','E → Qで4凸シールド → 交代'])
    case 'nilou':
      return rotation(E.repeat(4),['E 최대 4회로 물의 고리 및 개화 지원 → 교대','Up to 4 E for water ring and Bloom support → swap','E最大4回で水環と開花支援 → 交代'])
    case 'kachina':
      return rotation(`if !${nightsoul} { ${E} }`,['E 짧게 누르기로 팽이 설치 → 교대','Tap E to deploy Turbo Twirly → swap','E短押しでコマ設置 → 交代'])
    case 'noelle':
      return rotation(
        cast('skill','',`if .noelle.cons >= 1 { ${Q} } ${attacks(normals(4))}`),
        ['E로 보호막 → 1돌 이상이면 Q → 평타 4회로 치유 → 교대','E for shield → Q at C1+ → 4 normals for healing → swap','Eでシールド → 1凸以上ならQ → 通常4回で回復 → 交代'],
        ['E로 보호막 → 1돌 이상이면 Q → 교대','E for shield → Q at C1+ → swap','Eでシールド → 1凸以上ならQ → 交代'],
      )
    case 'qiqi':
      return rotation(`${Q} ${cast('skill','',attacks(normals(4)))}`,['Q → E → 평타 4회로 치유 → 교대','Q → E → 4 normals for healing → swap','Q → E → 通常4回で回復 → 交代'],['Q → E → 교대','Q → E → swap','Q → E → 交代'])
    case 'yaoyao':
      return rotation(`${E} ${cast('burst','',special('yaoyaoBurstJump'))}`,['E → Q → Q 상태 종료까지 점프하며 치유 → 교대','E → Q → jump to heal until burst ends → swap','E → Q → 爆発中はジャンプで回復 → 交代'])
    case 'ifa':
      return rotation(`${Q} ${special('ifaSkillLand')}`,['Q로 적 모으기 → E → 평타 3회로 치유 → E로 비행 종료 → 교대','Q to group enemies → E → 3 normals for healing → E to land → swap','Qで敵を集める → E → 通常3回で回復 → Eで飛行終了 → 交代'])
    case 'sangonomiyakokomi':
      return rotation(`if ${ready('skill')} { ${action('skill')} } else if .status.kokomiskill > 0 { ${Q} }`,['E로 치유 해파리 설치 또는 Q로 해파리 갱신 → 교대','Place healing jellyfish with E or refresh with Q → swap','Eで回復クラゲ設置またはQで更新 → 交代'])
    case 'fischl':
      return rotation(special('fischlSummonOz'),['오즈가 없으면 E 또는 Q로 번개 부착 및 입자 공급 → 교대','Summon Oz with E or Q if absent for Electro and particles → swap','オズ不在時にEまたはQで雷付与と粒子供給 → 交代'])
    case 'klee':
      return rotation(E,['E로 2돌 방어력 감소 → 교대','E for C2 DEF Shred → swap','Eで2凸防御力ダウン → 交代'])
    case 'kamisatoayaka':
      return rotation(`${cast('dash')} ${E} ${Q}`,['대시 → E → Q로 4돌 방어력 감소 → 교대','Dash → E → Q for C4 DEF Shred → swap','ダッシュ → E → Qで4凸防御力ダウン → 交代'])
    case 'lisa':
      return rotation(`${Q} ${cast('skill','[hold=1]')}`,['Q로 방어력 감소 → E 홀드로 원소 입자 생성 → 교대','Q for DEF Shred → hold E for particles → swap','Qで防御力ダウン → E長押しで粒子生成 → 交代'])
    case 'ningguang':
      return rotation(E,['E로 병풍 설치 → 교대','E to deploy Jade Screen → swap','Eで屏風設置 → 交代'])
    case 'kamisatoayato':
      return rotation(Q,['Q로 평타 피해 버프 → 교대','Q for Normal Attack buff → swap','Qで通常攻撃バフ → 交代'])
    case 'yoimiya':
    case 'amber':
      return rotation(Q,['Q로 파티 공격력 버프 → 교대','Q for party ATK buff → swap','Qでパーティ攻撃力バフ → 交代'])
    case 'yumemizukimizuki':
      return rotation(Q,['Q로 피해·치유 간식 설치 → 교대','Q to deploy damage/healing snacks → swap','Qでダメージ・回復のおやつ設置 → 交代'])
    case 'vodyanitsa':
    case 'sigewinne':
    case 'kukishinobu':
      return rotation(E,['E로 지속 치유 → 교대','E for sustained healing → swap','Eで継続回復 → 交代'])
    case 'chongyun':
      return rotation(E,['E로 얼음 부여 장판 설치 → 교대','E to deploy Cryo infusion field → swap','Eで氷付与フィールド設置 → 交代'])
    case 'ineffa':
    case 'dehya':
      return rotation(E,['E로 오프필드 방어 지원 → 교대','E for off-field defensive support → swap','Eで控えから防御支援 → 交代'])
    case 'aloy':
      return rotation(E,['E로 공격력 버프 및 원소 입자 생성 → 교대','E for ATK buff and particles → swap','Eで攻撃力バフと粒子生成 → 交代'])
    case 'bennett':
    case 'mona':
    case 'yelan':
    case 'furina':
    case 'columbina':
    case 'ganyu':
    case 'candace':
    case 'aethergeo':
    case 'luminegeo':
      return rotation(`${Q} ${E}`,['Q로 파티 피해·능력치 버프 → E → 교대','Q for party damage/stat buff → E → swap','Qでパーティ火力・能力バフ → E → 交代'])
    case 'jean':
    case 'dori':
    case 'sayu':
    case 'escoffier':
      return rotation(`${Q} ${E}`,['Q로 치유 또는 에너지 지원 → E → 교대','Q for healing or energy support → E → swap','Qで回復またはエネルギー支援 → E → 交代'])
    case 'venti':
    case 'shikanoinheizou':
      return rotation(`${Q} ${E}`,['Q와 E로 적 모으기 및 확산 지원 → 교대','Q and E to group enemies and support Swirl → swap','QとEで集敵・拡散支援 → 交代'])
    case 'sucrose':
      return rotation(`${E} ${E} ${Q}`,['E 최대 2회 → Q로 확산 및 원소 마스터리 지원 → 교대','Up to 2 E → Q for Swirl and EM support → swap','E最大2回 → Qで拡散・元素熟知支援 → 交代'])
    case 'xingqiu':
    case 'beidou':
      return rotation(`${Q} ${E}`,['Q로 피해 감소 및 원소 부착 → E → 교대','Q for damage reduction and elemental application → E → swap','Qで被ダメージ軽減と元素付与 → E → 交代'])
    case 'baizhu':
    case 'barbara':
    case 'charlotte':
      return rotation(`${E} ${Q}`,['E → Q로 파티 치유 → 교대','E → Q for party healing → swap','E → Qでパーティ回復 → 交代'])
    case 'lanyan':
    case 'layla':
    case 'thoma':
    case 'citlali':
    case 'nicole':
    case 'dahlia':
      return rotation(`${E} ${Q}`,['E → Q로 보호막 및 파티 지원 → 교대','E → Q for shield and party support → swap','E → Qでシールドとパーティ支援 → 交代'])
    case 'aetheranemo':
    case 'lumineanemo':
    case 'aethercryo':
    case 'luminecryo':
    case 'aetherdendro':
    case 'luminedendro':
    case 'aetherpyro':
    case 'luminepyro':
    case 'aino':
    case 'collei':
    case 'ororon':
    case 'lynette':
      return rotation(`${E} ${Q}`,['E → Q로 원소 부착 및 반응 지원 → 교대','E → Q for elemental application and reaction support → swap','E → Qで元素付与と反応支援 → 交代'])
    case 'aetherelectro':
    case 'lumineelectro':
      return rotation(`${E} ${Q}`,['E → Q로 파티 에너지 회복 지원 → 교대','E → Q for party energy support → swap','E → Qでパーティの元素エネルギー回復支援 → 交代'])
    case 'nahida':
    case 'albedo':
      return rotation(`${E} ${Q}`,['E → Q로 원소 마스터리 지원 → 교대','E → Q for Elemental Mastery support → swap','E → Qで元素熟知支援 → 交代'])
    case 'alyosha':
    case 'gorou':
    case 'illuga':
    case 'jahoda':
    case 'linnea':
    case 'mika':
    case 'prune':
    case 'rosaria':
    case 'sandrone':
    case 'shenhe':
      return rotation(`${E} ${Q}`,['E → Q로 파티 버프 및 반응 지원 → 교대','E → Q for party buffs and reactions → swap','E → Qでパーティバフと反応支援 → 交代'])
  }

  if(combatRole==='sub')switch(key){
    case 'raidenshogun':
    case 'dehya':
      return rotation(E,['E → 바로 교대','E → immediately swap','E → すぐに交代'])
    case 'yoimiya':
    case 'tartaglia':
    case 'yumemizukimizuki':
      return rotation(Q,['Q 사용 가능 시 발동 → 교대','Q when ready → swap','使用可能時にQ → 交代'])
    case 'ganyu':
    case 'sandrone':
    case 'alyosha':
      return rotation(`${E} ${Q}`,['E → Q → 교대','E → Q → swap','E → Q → 交代'])
    case 'durin':
      return rotation(`${cast('skill','',N)} ${Q}`,['E → 평타 1회로 흑색 형태 선택 → Q → 교대','E → 1 normal to select Dark Decay form → Q → swap','E → 通常攻撃1回で黒蝕の竜形態 → Q → 交代'])
    case 'odette':
      return rotation(`${E} ${E} ${Q}`,['E → E 재발동 → Q → 교대','E → recast E → Q → swap','E → E再発動 → Q → 交代'])
    case 'yaoyao':
      return rotation(E,['E로 월계 설치 → 교대','E to deploy Yuegui → swap','Eでヨォーヨ設置 → 交代'])
    case 'kamisatoayato':
      return rotation(
        `${waitForSkillParticles(key)} if ${ready('burst')} { ${action('burst')} } else { ${cast('skill','',attacks(normals(3)))} }`,
        ['Q → 교대 (Q 불가 시 E + 평타 3회)','Q → swap (E + 3 normals if Q unavailable)','Q → 交代（Q不可ならE＋通常3回）'],
        ['Q → 교대 (Q 불가 시 E)','Q → swap (E if Q unavailable)','Q → 交代（Q不可ならE）'],
      )
    case 'sangonomiyakokomi':
      return rotation(
        `if ${ready('skill')} { ${action('skill')} } else if .status.kokomiskill > 0 { ${Q} }`,
        ['E 설치 또는 Q로 해파리 갱신 → 교대','Place E or refresh the jellyfish with Q → swap','E設置またはQでクラゲ更新 → 交代'],
      )
    case 'navia':
      return rotation(`${Q} ${E} ${E}`,['Q → E 최대 2회 → 교대','Q → up to 2 E → swap','Q → E最大2回 → 交代'])
    case 'kamisatoayaka':
      return rotation(`${cast('dash')} ${E} ${Q}`,['대시 → E → Q → 교대','Dash → E → Q → swap','ダッシュ → E → Q → 交代'])
    case 'keqing':
    case 'ningguang':
      return rotation(`${E} ${Q} ${E}`,['E → Q → E → 교대','E → Q → E → swap','E → Q → E → 交代'])
    case 'skirk':
      return rotation(`${cast('skill','[hold=1]')} ${Q}`,['E 홀드 → Q → 교대','Hold E → Q → swap','E長押し → Q → 交代'])
    case 'shikanoinheizou':
      return rotation(`${Q} ${E}`,['Q → E → 교대','Q → E → swap','Q → E → 交代'])
    case 'klee':
      return rotation(`${E} if .klee.cons >= 4 { ${Q} }`,['E → 4돌 이상이면 Q → 교대','E → Q at C4+ → swap','E → 4凸以上ならQ → 交代'])
  }

  if(combatRole==='main'){
    const comboTurn=(count:number,sets:number)=>rotation(
      `${E} ${Q} ${attacks(repeat(sets,combo(count)))}`,
      [`E → Q → 평타 ${count}회 + 강공격 ${sets}세트`,`E → Q → ${sets} sets of ${count} normals + charged attack`,`E → Q → 通常${count}回＋重撃を${sets}セット`],
      skillThenBurst,
    )
    const normalTurn=(count:number)=>rotation(
      `${E} ${Q} ${attacks(normals(count))}`,
      [`E → Q → 평타 ${count}회`,`E → Q → ${count} normal attacks`,`E → Q → 通常攻撃${count}回`],
      skillThenBurst,
    )
    const normalBurstWindow=(condition:string)=>rotation(
      `${E} ${Q} ${attacks(`if ${condition} { ${window(condition)} } else { ${normals(4)} }`)}`,
      ['E → Q → Q 종료까지 평타 (Q 상태가 아니면 4회)','E → Q → normals until burst ends (4 if inactive)','E → Q → 爆発終了まで通常攻撃（未発動なら4回）'],
      skillThenBurst,
    )
    const skillDuringBurst=(condition:string,id:SpecialActionId)=>rotation(
      `${E} ${Q} ${attacks(`if ${condition} { ${special(id)} } else { ${normals(4)} }`)}`,
      ['E → Q → Q 상태 중 평타와 E 반복 (Q 상태가 아니면 평타 4회)','E → Q → E and normals during burst (4 normals if inactive)','E → Q → 爆発中にEと通常攻撃を繰り返す（未発動なら通常4回）'],
      skillThenBurst,
    )
    switch(key){
      case 'fischl': {
        const oz='.fischl.oz'
        return rotation(
          `if !(${oz}) { if ${ready('skill')} { ${action('skill')} } else { ${Q} } } ${attacks(`if ${oz} { ${special('fischlOzNormals')} } else { ${normals(5)} }`)}`,
          ['오즈 소환 → 오즈 종료까지 평타 (오즈가 없으면 5회)','Summon Oz → normals until Oz expires (5 if absent)','オズ召喚 → オズ終了まで通常攻撃（不在なら5回）'],
          ['오즈가 없으면 E, E 불가 시 Q','E when Oz is absent, Q if E unavailable','オズ不在時にE、E不可ならQ'],
        )
      }
      case 'yaemiko':
        return rotation(
          `${E} ${E} ${E} ${cast('burst','',E.repeat(3))} ${attacks(repeat(3,combo(2)))}`,
          ['E 최대 3회 → Q → E 재설치 → 평타 2회 + 강공격 3세트','Up to 3 E → Q → replace E → 3 sets of 2 normals + charged attack','E最大3回 → Q → E再設置 → 通常2回＋重撃を3セット'],
          ['E 최대 3회 → Q → Q 사용 후 E 최대 3회','Up to 3 E → Q → up to 3 E after Q','E最大3回 → Q → Q使用後E最大3回'],
        )
      case 'nahida':
      case 'columbina': {
        const condition=key==='nahida'?'.status.nahida-q > 0':'.status.columbina-q > 0'
        return rotation(
          `${E} ${Q} ${attacks(`if ${condition} { ${window(condition,combo(2,condition))} } else { ${repeat(2,combo(2))} }`)}`,
          ['E → Q → Q 종료까지 평타 2회 + 강공격 반복 (Q 불가 시 2세트)','E → Q → repeat 2 normals + charge until burst ends (2 sets if unavailable)','E → Q → 爆発終了まで通常2回＋重撃（不可なら2セット）'],
          skillThenBurst,
        )
      }
      case 'sucrose':
        return comboTurn(2,3)
      case 'mona':
        return rotation(
          `${E} ${Q} ${attacks(repeat(3,combo(1)))}`,
          ['E → Q → 평타 1회 + 강공격 3세트','E → Q → 3 sets of 1 normal + charged attack','E → Q → 通常1回＋重撃を3セット'],
          skillThenBurst,
        )
      case 'lanyan':
        return rotation(
          `${E} ${Q} ${attacks(repeat(3,combo(2)))}`,
          ['E → Q → 평타 2회 + 강공격 3세트','E → Q → 3 sets of 2 normals + charged attack','E → Q → 通常2回＋重撃を3セット'],
          skillThenBurst,
        )
      case 'jean':
        return comboTurn(3,2)
      case 'lisa':
        return rotation(
          `${Q} ${attacks(repeat(2,combo(2)))} ${cast('skill','[hold=1]')}`,
          ['Q → 평타 2회 + 강공격 2세트 → E 홀드','Q → 2 sets of 2 normals + charge → hold E','Q → 通常2回＋重撃を2セット → E長押し'],
          ['Q → E 홀드','Q → hold E','Q → E長押し'],
        )
      case 'kaeya':return normalBurstWindow('.status.kaeya-q > 0')
      case 'rosaria':return normalBurstWindow('.status.rosariaburst > 0')
      case 'xingqiu':return normalBurstWindow(status('xingqiuburst'))
      case 'candace':return normalBurstWindow(status('candace-q'))
      case 'beidou':return skillDuringBurst(status('beidouburst'),'beidouBurstSkill')
      case 'bennett':return skillDuringBurst('.status.bennettburst > 0','bennettBurstSkill')
      case 'chongyun':
        return rotation(
          `${E} ${Q} ${attacks(special('chongyunFieldNormals'))}`,
          ['E → Q → 얼음 부여 장판 종료까지 평타','E → Q → normals until Cryo infusion field ends','E → Q → 氷付与フィールド終了まで通常攻撃'],
          skillThenBurst,
        )
      case 'zhongli':
        return rotation(
          `${cast('skill','[hold=1]')} ${Q} ${attacks(normals(10))}`,
          ['E 홀드 → Q → 평타 10회','Hold E → Q → 10 normal attacks','E長押し → Q → 通常攻撃10回'],
          ['E 홀드 → Q','Hold E → Q','E長押し → Q'],
        )
      case 'qiqi':return normalTurn(8)
      case 'xinyan':return normalTurn(8)
      case 'amber':
        return rotation(`${E} ${Q} ${attacks(action('aim').repeat(3))}`,['E → Q → 조준 강공격 3회','E → Q → 3 charged aimed shots','E → Q → 狙い撃ち重撃3回'],skillThenBurst)
      case 'aloy':
        return rotation(
          `${E} ${Q} ${attacks(`if ${status('rushingice')} { ${special('aloyInfusionNormals')} } else { ${action('aim').repeat(2)} }`)}`,
          ['E → Q → 얼음 부여 중 평타 (상태가 아니면 조준 강공격 2회)','E → Q → normals during Cryo infusion (2 charged aimed shots otherwise)','E → Q → 氷付与中は通常攻撃（未発動なら狙い撃ち重撃2回）'],
          skillThenBurst,
        )
      case 'venti':return normalTurn(10)
      case 'kachina':
        return rotation(
          `if !.kachina.mounted { ${cast('skill','[hold=1]')} } ${Q} ${attacks(special('kachinaMountedNormals'))}`,
          ['E 홀드 → Q → 팽이 탑승 종료까지 평타','Hold E → Q → normals until mounted state ends','E長押し → Q → コマ搭乗状態終了まで通常攻撃'],
          ['E 홀드 → Q','Hold E → Q','E長押し → Q'],
        )
      case 'xilonen':
        return rotation(
          `${Q} ${E} ${attacks(window(nightsoul))}`,
          ['Q → E → 밤혼 종료까지 평타','Q → E → normals until Nightsoul ends','Q → E → 夜魂終了まで通常攻撃'],
          burstThenSkill,
        )
      case 'nilou':
        return rotation(
          `${cast('skill','',attacks(normals(3)))} ${Q} ${active('lunarprayer')}`,
          ['E → 평타 3회로 검의 춤 발동 → Q → 강화 평타 반복','E → 3 normals to enter Sword Dance → Q → enhanced normals','E → 通常3回で剣舞発動 → Q → 強化通常攻撃'],
          skillThenBurst,
        )
      case 'xianyun':
        return rotation(
          `${Q} ${cast('skill','',action('high_plunge'))} ${attacks(special('xianyunAssistancePlunge'))}`,
          ['Q → E + 낙하 공격 → 선력 소진까지 점프 후 낙하 공격','Q → E + plunge → jump and plunge until assistance stacks run out','Q → E＋落下攻撃 → 仙力が尽きるまでジャンプと落下攻撃'],
          ['Q → E + 낙하 공격','Q → E + plunge','Q → E＋落下攻撃'],
        )
      case 'chiori':
        return rotation(
          `${Q} ${useNormals?special('chioriDoubleSkillNormals'):special('chioriSkillRecast')}`,
          ['Q → E + 평타 5회 (E 재사용 가능 시 한 세트 추가)','Q → E + 5 normals (repeat once if E is ready again)','Q → E＋通常5回（E再使用可能ならもう1セット）'],
          ['Q → E 최대 2회','Q → up to 2 E','Q → E最大2回'],
        )
      case 'yelan':
        return rotation(`${E} ${cast('burst','',attacks(normals(5)))}`,['E → Q → 6돌 강화 평타 5회','E → Q → 5 C6 enhanced normal attacks','E → Q → 6凸強化通常攻撃5回'],skillThenBurst)
      case 'furina':
        return rotation(
          `${E} ${Q} ${attacks(repeat(6,stateCast('.furina.status.center-of-attention > 0 && .furina.c6-count < 6','attack')))}`,
          ['E → Q → 6돌 강화 평타 최대 6회','E → Q → up to 6 C6 enhanced normal attacks','E → Q → 6凸強化通常攻撃最大6回'],
          skillThenBurst,
        )
      case 'kaedeharakazuha':
        return rotation(
          `${cast('skill','',action('high_plunge'))} ${Q} ${attacks(special('kazuhaC6Combo'))}`,
          ['E + 낙하 공격 → Q → 6돌 강화 상태 중 평타 2회 + 강공격','E + plunge → Q → 2 normals + charge during C6 buff','E＋落下攻撃 → Q → 6凸強化中に通常2回＋重撃'],
          ['E + 낙하 공격 → Q','E + plunge → Q','E＋落下攻撃 → Q'],
        )
      case 'lynette':
        return rotation(`${Q} ${E} ${active('lynette-c6-buff')}`,['Q → E → 6돌 바람 부여 종료까지 평타','Q → E → normals until C6 Anemo infusion ends','Q → E → 6凸風付与終了まで通常攻撃'],burstThenSkill)
      case 'dori':
        return rotation(`${Q} ${useNormals?special('doriC6SkillNormals'):E}`,['Q → E → 6돌 번개 부여 평타 3회','Q → E → 3 C6 Electro-infused normal attacks','Q → E → 6凸雷付与通常攻撃3回'],burstThenSkill)
      case 'lauma':
        return rotation(`${E} ${Q} ${attacks(special('laumaC6Normals'))}`,['E → Q → 6돌 강화 상태 종료까지 평타','E → Q → normals until C6 state ends','E → Q → 6凸強化状態終了まで通常攻撃'],skillThenBurst)
      case 'emilie':
        return rotation(
          useNormals?special('emilieC6Normals'):`${waitForSkillParticles(key)} if ${ready('burst')} { ${action('burst')} } else { ${E} }`,
          ['Q 또는 E → 6돌 강화 평타 4회','Q or E → 4 C6 enhanced normal attacks','QまたはE → 6凸強化通常攻撃4回'],
          ['Q 또는 E','Q or E','QまたはE'],
        )
      case 'aethercryo':
      case 'luminecryo':
        return rotation(
          `${E} ${attacks(repeat(2,combo(2)))} ${Q} ${attacks(combo(2))}`,
          ['E → 평타 2회 + 강공격 2세트 → Q → 평타 2회 + 강공격','E → 2 sets of 2 normals + charge → Q → 2 normals + charge','E → 通常2回＋重撃を2セット → Q → 通常2回＋重撃'],
          skillThenBurst,
        )
      case 'aetherpyro':
      case 'luminepyro':
        return rotation(`${E} ${Q} ${attacks(window(nightsoul))}`,['E → Q → 밤혼 종료까지 6돌 불 부여 평타','E → Q → C6 Pyro-infused normals until Nightsoul ends','E → Q → 夜魂終了まで6凸炎付与通常攻撃'],skillThenBurst)
    }
  }

  switch(key){
    case 'mavuika':
      if(combatRole==='sub')return rotation(
        E,
        ['E 짧게 누르기 → 바로 교대','Tap E → immediately swap','E短押し → すぐに交代'],
      )
      return rotation(
        `${mavuikaRotation(useNormals)} ${window(nightsoul,mavuikaRotation(useNormals))}`,
        ["E 홀드 → 사용 가능 시 Q → 오토바이 종료까지 강공격","Hold E → Q when ready → charged attacks until Flamestrider ends","E長押し → 使用可能時にQ → バイク終了まで重撃"],
        ["E 홀드 → 사용 가능 시 Q → 오토바이 종료까지 대기","Hold E → Q when ready → wait until Flamestrider ends","E長押し → 使用可能時にQ → バイク終了まで待機"],
      )
    case 'kinich':
      return rotation(
        `${E} ${Q} ${attacks(special('kinichNightsoulSkill'))}`,
        ["E → Q → 밤혼 중 평타, 밤혼 20 이상이면 E","E → Q → normal attacks, E at 20+ Nightsoul points","E → Q → 夜魂中は通常攻撃、夜魂20以上でE"],
        skillThenBurst,
      )
    case 'chasca':
      return rotation(
        `${Q} ${E} ${attacks(special('chascaNightsoulAim'))}`,
        ["Q → E → 밤혼 종료까지 조준 사격","Q → E → aimed shots until Nightsoul ends","Q → E → 夜魂終了まで狙い撃ち"],
        burstThenSkill,
      )
    case 'mualani':
      return rotation(
        `${E} ${attacks(special('mualaniNightsoulSurf'))} ${Q}`,
        ["E → 파도 타기로 3스택 획득 → 강화 평타 반복 → Q","E → surf for 3 stacks → repeat enhanced normal attacks → Q","E → サーフィンで3層 → 強化通常攻撃を繰り返す → Q"],
        skillThenBurst,
      )
    case 'ifa':
      return rotation(
        `${Q} ${E} ${useNormals?special('nightsoulNormals'):`if ${nightsoul} { ${stateCast(nightsoul,'skill')} }`}`,
        ["Q → E → 밤혼 종료까지 평타","Q → E → normal attacks until Nightsoul ends","Q → E → 夜魂終了まで通常攻撃"],
        ["Q → E → E로 비행 종료","Q → E → recast E to land","Q → E → E再発動で着地"],
      )
    case 'xilonen':
      return rotation(
        `${cast('skill','',attacks(normals(2)))} ${Q}`,
        ["E → 평타 2회 → Q","E → 2 normal attacks → Q","E → 通常攻撃2回 → Q"],
        skillThenBurst,
      )
    case 'iansan':
      return rotation(
        `${cast('skill','',attacks(N))} ${Q}`,
        ["E → 평타 1회 → Q","E → 1 normal attack → Q","E → 通常攻撃1回 → Q"],
        skillThenBurst,
      )
    case 'kachina':
      return rotation(
        `if !${nightsoul} { ${E} } ${Q}`,
        ["밤혼 상태가 아닐 때 E → Q","E outside Nightsoul state → Q","夜魂状態でない時にE → Q"],
      )
    case 'wanderer':
      return rotation(
        `if ${ready('skill')} { ${action('skill')} ${window('.wanderer.skydweller-points > 0')} ${waitForSkillParticles(key)} if ${ready('burst')} { ${action('burst')} } else { ${stateCast(`${status('windfavored-state')} || ${status('wanderer-plunge-available')}`,'low_plunge')} } } else { ${Q} }`,
        ["E → 부유 상태 종료까지 평타 → Q 또는 낙하 공격","E → normal attacks until aerial state ends → Q or plunge","E → 浮遊状態終了まで通常攻撃 → Qまたは落下攻撃"],
        ["E → 부유 상태 종료까지 대기 → Q 또는 낙하 공격","E → wait until aerial state ends → Q or plunge","E → 浮遊状態終了まで待機 → Qまたは落下攻撃"],
      )
    case 'hutao':
      return rotation(
        `${E} ${attacks(window(`${status('paramita')} && (!${ready('burst')} || .hutao.status.paramita > 60)`,combo(1,`${status('paramita')} && (!${ready('burst')} || .hutao.status.paramita > 60)`)))} ${Q}`,
        ["E → 강화 상태 중 평타 1회 + 강공격 반복 → Q","E → repeat 1 normal + charged attack during enhanced state → Q","E → 強化状態中に通常1回＋重撃を繰り返す → Q"],
        skillThenBurst,
      )
    case 'clorinde':
      return rotation(
        `${Q} ${E} ${attacks(special('clorindeNightWatch'))}`,
        ["Q → E → 강화 상태 중 평타, 생명의 계약 100% 이상이면 E","Q → E → normal attacks, E at 100%+ Bond of Life","Q → E → 強化中は通常攻撃、命の契約100%以上でE"],
        burstThenSkill,
      )
    case 'cyno':
      return rotation(
        `${E} ${Q} ${attacks(special('cynoBurstSkill'))}`,
        ["E → Q → Q 상태 동안 평타와 E 반복","E → Q → repeat normal attacks and E during burst","E → Q → 爆発中に通常攻撃とEを繰り返す"],
        skillThenBurst,
      )
    case 'raidenshogun': {
      // Raiden's E lasts 25 seconds (1500 frames). The engine requires a normal attack before each charge.
      const waitForBurst=window(`f() < raidenSkillStart + 1500 && !${ready('burst')}`)
      const waitForSkill=window(`!${ready('skill')}`)
      return rotation(
        `${window(`!${ready('skill')}`,'sleep(12);')} ${action('skill')} let raidenSkillStart = f(); ${waitForBurst} if ${ready('burst')} { ${action('burst')} ${attacks(special('raidenBurstCombo'))} ${waitForSkill} } ${E}`,
        ["E → 지속 시간 동안 평타, Q 사용 가능 시 Q → 강화 상태 종료까지 평타 1회 + 강공격 반복 → E 재사용 → 교대","E → normals during its duration, Q when ready → repeat 1 normal + charged attack until Q ends → recast E → swap","E → 持続中に通常攻撃、Q使用可能時にQ → 爆発終了まで通常1回＋重撃 → E再使用 → 交代"],
        ["E → 지속 시간 동안 대기, Q 사용 가능 시 Q → E 재사용 가능 시 E → 교대","E → wait during its duration, Q when ready → recast E when ready → swap","E → 持続中に待機、Q使用可能時にQ → E再使用可能時にE → 交代"],
      )
    }
    case 'razor':
      return rotation(
        `${E} ${Q} ${attacks(special('razorBurstSkill'))}`,
        ["E → Q → Q 상태 동안 평타와 E 반복","E → Q → repeat normal attacks and E during burst","E → Q → 爆発中に通常攻撃とEを繰り返す"],
        skillThenBurst,
      )
    case 'kaveh':
      return rotation(
        `${E} ${Q} ${attacks(special('kavehBurstSkill'))}`,
        ["E → Q → Q 상태 동안 평타와 E 반복","E → Q → repeat normal attacks and E during burst","E → Q → 爆発中に通常攻撃とEを繰り返す"],
        skillThenBurst,
      )
    case 'xiao':
      return rotation(
        `${E} ${E} ${Q} ${attacks(special('xiaoBurstPlunge'))}`,
        ["E 최대 2회 → Q → Q 상태 동안 점프 후 낙하 공격","Up to 2 E → Q → jump and plunge during burst","E最大2回 → Q → 爆発中にジャンプして落下攻撃"],
        ["E 최대 2회 → Q","Up to 2 E → Q","E最大2回 → Q"],
      )
    case 'gaming': {
      const plunge=cast('skill','',action('low_plunge'))
      return rotation(
        `${plunge} ${Q} ${useNormals?special('gamingBurstPlunge'):window(status('gaming-q'),`if ${ready('skill')} { ${stateCast(status('gaming-q'),'skill','',action('low_plunge'))} } else { sleep(12); }`)}`,
        ["E + 낙하 공격 → Q → E + 낙하 공격 반복, 사이에 평타","E + plunge → Q → repeat E + plunge, normal attacks between","E＋落下攻撃 → Q → E＋落下攻撃を繰り返し、合間に通常攻撃"],
        ["E + 낙하 공격 → Q → E + 낙하 공격 반복","E + plunge → Q → repeat E + plunge","E＋落下攻撃 → Q → E＋落下攻撃を繰り返す"],
      )
    }
    case 'varesa': {
      const plunge=cast('skill','',attacks(action('charge')+action('high_plunge')))
      return rotation(
        `${plunge} ${Q} ${plunge} ${Q}`,
        ["E → 강공격 → 낙하 공격 → Q (최대 2세트)","E → charged attack → plunge → Q (up to 2 sets)","E → 重撃 → 落下攻撃 → Q（最大2セット）"],
        ["E → Q (최대 2세트)","E → Q (up to 2 sets)","E → Q（最大2セット）"],
      )
    }
    case 'neuvillette':
      return rotation(
        `let neuvilletteDropletReady = f(); ${cast('skill','','neuvilletteDropletReady = f() + 12;')} ${burst('neuvilletteDropletReady = f() + 36;')} ${attacks(`while f() < neuvilletteDropletReady { sleep(1); } if .neuvillette.droplets >= 3 { ${window('.neuvillette.droplets >= 3',`if ${ready('charge')} { ${stateCast('.neuvillette.droplets >= 3','charge')} } else { sleep(12); }`)} } else { ${C} }`)}`,
        ["E → Q → 원천의 방울 3개 이상이면 강공격 반복, 부족하면 1회","E → Q → repeat charged attacks while 3+ droplets remain, otherwise 1","E → Q → 源水の雫3個以上で重撃を繰り返し、不足時は1回"],
        skillThenBurst,
      )
    case 'alhaitham':
      return rotation(
        `${cast('burst','',attacks(normals(2)))} ${E} ${attacks(special('alhaithamMirrorNormals'))}`,
        ["Q → 평타 2회 → E → 빛조각이 남아있는 동안 평타","Q → 2 normal attacks → E → normal attacks while mirrors remain","Q → 通常攻撃2回 → E → 光幕が残る間は通常攻撃"],
        burstThenSkill,
      )
    case 'arlecchino':
      return rotation(
        `${Q} ${cast('skill','',attacks(C))} ${attacks(`for let i = 0; i < 24 && .arlecchino.bolratio >= 0.3; i = i + 1 { ${stateCast('.arlecchino.bolratio >= 0.3','attack')} }`)}`,
        ["Q → E → 강공격 → 생명의 계약 30% 이상 동안 평타 (최대 24회)","Q → E → charged attack → normals while Bond of Life ≥30% (max 24)","Q → E → 重撃 → 命の契約30%以上の間は通常攻撃（最大24回）"],
        burstThenSkill,
      )
    case 'aratakiitto':
      return rotation(
        `${Q} ${E} ${attacks(special('ittoBurstCombo'))}`,
        ["Q → E → 평타 4회 + 강공격 최대 3회 + E 반복","Q → E → repeat 4 normals + up to 3 charged attacks + E","Q → E → 通常4回＋重撃最大3回＋Eを繰り返す"],
        burstThenSkill,
      )
    case 'eula':
      return rotation(
        `${E} ${cast('burst','',attacks(`${normals(4)} ${cast('skill','[hold=1]')} ${window('.status.eula-q > 0')}`))}`,
        ["E → Q → 평타 4회 → E 홀드 → 빛의 검 폭발까지 평타","E → Q → 4 normals → hold E → normals until Lightfall Sword detonates","E → Q → 通常4回 → E長押し → 光臨の剣爆発まで通常攻撃"],
        skillThenBurst,
      )
    case 'dehya':
      return rotation(
        `${E} ${Q} ${window(status('dehya-burst'),'sleep(12);')}`,
        ["E → Q → Q 종료까지 대기","E → Q → wait until burst ends","E → Q → 爆発終了まで待機"],
      )
    case 'freminet':
      return rotation(
        `${Q} ${E} ${attacks(special('freminetBurstCombo'))}`,
        ["Q → E → 강화 상태 중 평타 4회 + E 반복","Q → E → repeat 4 normal attacks + E during enhanced state","Q → E → 強化状態中に通常4回＋Eを繰り返す"],
        burstThenSkill,
      )
    case 'flins':
      return rotation(
        `${E} ${Q} ${attacks(special('flinsFlameBurst'))}`,
        ["E → Q → 강화 상태 중 평타, Q 가능 시 즉시 사용","E → Q → normal attacks during enhanced state, Q whenever ready","E → Q → 強化中は通常攻撃、Q使用可能時に発動"],
        skillThenBurst,
      )
    case 'zibai':
      return rotation(
        `${E} ${Q} ${attacks(special('zibaiRadianceSkill'))}`,
        ["E → Q → 강화 상태 중 평타, 전용 게이지 70 이상이면 E","E → Q → normal attacks during enhanced state, E at 70+ Radiance","E → Q → 強化中は通常攻撃、専用ゲージ70以上でE"],
        skillThenBurst,
      )
    case 'diluc':
      return rotation(
        `${Q} ${cast('skill','',attacks(normals(2)))} ${cast('skill','',attacks(normals(2)))} ${E}`,
        ["Q → E → 평타 2회 → E → 평타 2회 → E","Q → E → 2 normals → E → 2 normals → E","Q → E → 通常2回 → E → 通常2回 → E"],
        ["Q → E 최대 3회","Q → up to 3 E","Q → E最大3回"],
      )
    case 'tartaglia':
      return rotation(
        `${Q} ${E} ${attacks(special('tartagliaMeleeCombo'))}`,
        ["Q → E → 근접 상태에서 평타 3회 + 강공격 4세트","Q → E → 4 sets of 3 normals + charged attack in melee stance","Q → E → 近接状態で通常3回＋重撃を4セット"],
        burstThenSkill,
      )
    case 'keqing':
      return rotation(
        `${E} ${Q} ${E} ${attacks(repeat(3,combo(1)))}`,
        ["E → Q → E → 평타 1회 + 강공격 3세트","E → Q → E → 3 sets of 1 normal + charged attack","E → Q → E → 通常1回＋重撃を3セット"],
        ["E → Q → E","E → Q → E","E → Q → E"],
      )
    case 'kamisatoayaka':
      return rotation(
        `${cast('dash')} ${E} ${Q} ${attacks(repeat(2,combo(2)))}`,
        ["대시 → E → Q → 평타 2회 + 강공격 2세트","Dash → E → Q → 2 sets of 2 normals + charged attack","ダッシュ → E → Q → 通常2回＋重撃を2セット"],
        ["대시 → E → Q","Dash → E → Q","ダッシュ → E → Q"],
      )
    case 'navia':
      return rotation(
        `${Q} ${cast('skill','',attacks(normals(3)))} ${cast('skill','',attacks(normals(3)))}`,
        ["Q → E + 평타 3회 → E + 평타 3회","Q → E + 3 normals → E + 3 normals","Q → E＋通常3回 → E＋通常3回"],
        ["Q → E 최대 2회","Q → up to 2 E","Q → E最大2回"],
      )
    case 'tighnari':
      return rotation(
        `${cast('skill','',attacks(action('aim[hold=2]').repeat(3)))} ${Q}`,
        ["E → 조준 강공격 3회 → Q","E → 3 charged aimed shots → Q","E → 重撃狙い撃ち3回 → Q"],
        skillThenBurst,
      )
    case 'lyney':
      return rotation(
        `${attacks(action('aim[hold=2]').repeat(2))} ${Q} ${E}`,
        ["조준 강공격 2회 → Q → E","2 charged aimed shots → Q → E","重撃狙い撃ち2回 → Q → E"],
        burstThenSkill,
      )
    case 'ganyu':
      return rotation(
        `${E} ${Q} ${attacks(action('aim[hold=2]').repeat(3))}`,
        ["E → Q → 조준 강공격 3회","E → Q → 3 charged aimed shots","E → Q → 重撃狙い撃ち3回"],
        skillThenBurst,
      )
    case 'kamisatoayato':
      return rotation(
        `${Q} ${E} ${active('soukaikanka')}`,
        ["Q → E → E 강화 상태 종료까지 평타","Q → E → normals until skill state ends","Q → E → スキル強化状態終了まで通常攻撃"],
        burstThenSkill,
      )
    case 'yoimiya':
      return rotation(
        `${E} ${active('yoimiyaskill')} ${Q}`,
        ["E → E 강화 상태 종료까지 평타 → Q","E → normals until skill state ends → Q","E → スキル強化状態終了まで通常攻撃 → Q"],
        skillThenBurst,
      )
    case 'wriothesley':
      return rotation(
        `${E} ${attacks(special('wriothesleySkillCombo'))} ${Q}`,
        ["E → 평타 3회 + 강공격 반복 → 강화 종료 후 Q","E → repeat 3 normals + charged attack → Q after enhanced state","E → 通常3回＋重撃を繰り返す → 強化終了後Q"],
        skillThenBurst,
      )
    case 'yanfei':
      return rotation(
        `${E} ${Q} ${attacks(`if ${status('yanfei-q')} { ${special('yanfeiBurstCombo')} } else { ${repeat(2,combo(3))} }`)}`,
        ["E → Q → 평타 3회 + 강공격 반복 (Q 불가 시 2세트)","E → Q → repeat 3 normals + charged attack (2 sets if Q unavailable)","E → Q → 通常3回＋重撃を繰り返す（Q不可なら2セット）"],
        skillThenBurst,
      )
    case 'sangonomiyakokomi':
      return rotation(
        `${E} ${cast('burst','',attacks(window('.status.kokomiburst > 0')))}`,
        ["E → Q → Q 상태 종료까지 평타","E → Q → normals until burst ends","E → Q → 爆発状態終了まで通常攻撃"],
        skillThenBurst,
      )
    case 'klee':
      return rotation(
        `${E} ${waitForSkillParticles(key)} if ${ready('burst')} { ${action('burst')} ${attacks(special('kleeBurstCombo'))} } else { ${attacks(repeat(2,combo(2)))} }`,
        ["E → Q → 평타 2회 + 강공격 반복 (Q 불가 시 2세트)","E → Q → repeat 2 normals + charged attack (2 sets if Q unavailable)","E → Q → 通常2回＋重撃を繰り返す（Q不可なら2セット）"],
        skillThenBurst,
      )
    case 'sethos':
      return rotation(
        `${E} ${waitForSkillParticles(key)} if ${ready('burst')} { ${action('burst')} ${active('sethos-burst')} } else { ${attacks(action('aim[hold=2]').repeat(2))} }`,
        ["E → Q → Q 상태 동안 평타 (Q 불가 시 조준 강공격 2회)","E → Q → normals during burst (2 charged aimed shots if unavailable)","E → Q → 爆発中は通常攻撃（Q不可なら狙い撃ち重撃2回）"],
        skillThenBurst,
      )
    case 'sandrone':
      return rotation(
        `${E} ${Q} ${attacks(C)}`,
        ["E → Q → 강공격 1회","E → Q → 1 charged attack","E → Q → 重撃1回"],
        skillThenBurst,
      )
    case 'shikanoinheizou':
      return rotation(
        `${attacks(combo(2))} ${Q} ${E}`,
        ["평타 2회 + 강공격 → Q → E","2 normals + charged attack → Q → E","通常2回＋重撃 → Q → E"],
        burstThenSkill,
      )
    case 'ningguang':
      return rotation(
        `${E} ${Q} ${attacks(repeat(2,combo(2)))} ${E}`,
        ["E → Q → 평타 2회 + 강공격 2세트 → E","E → Q → 2 sets of 2 normals + charged attack → E","E → Q → 通常2回＋重撃を2セット → E"],
        ["E → Q → E","E → Q → E","E → Q → E"],
      )
    case 'nilou':
      return rotation(
        `${E} ${cast('skill')} ${cast('skill')} ${cast('skill')} ${Q}`,
        ["E 최대 4회 → Q","Up to 4 E → Q","E最大4回 → Q"],
      )
    case 'durin':
      return rotation(
        `${E} ${E} ${Q}`,
        ["E 최대 2회 → Q","Up to 2 E → Q","E最大2回 → Q"],
      )
    case 'yaemiko':
      return rotation(
        `${E} ${E} ${E} ${cast('burst','',E.repeat(3))}`,
        ["E 최대 3회 → Q → Q 사용 후 E 최대 3회","Up to 3 E → Q → up to 3 E after Q","E最大3回 → Q → Q使用後E最大3回"],
      )
    case 'fischl':
      return rotation(
        special('fischlSummonOz'),
        ["오즈가 없으면 E, E 불가 시 Q","E when Oz is absent, Q if E unavailable","オズ不在時にE、E不可ならQ"],
      )
    case 'kujousara':
      return rotation(
        `${cast('skill','',attacks(action('aim')))} ${Q}`,
        ["E → 조준 사격 → Q","E → aimed shot → Q","E → 狙い撃ち → Q"],
        skillThenBurst,
      )
    case 'faruzan':
      return rotation(
        `${cast('skill','',attacks(action('aim')))} ${Q}`,
        ["E → 조준 사격 → Q","E → aimed shot → Q","E → 狙い撃ち → Q"],
        skillThenBurst,
      )
    case 'kaedeharakazuha':
      return rotation(
        `${cast('skill','',action('high_plunge'))} ${Q}`,
        ["E → 낙하 공격 → Q","E → plunge → Q","E → 落下攻撃 → Q"],
      )
    case 'xianyun':
      return rotation(
        `${cast('skill','',action('high_plunge'))} ${Q}`,
        ["E → 낙하 공격 → Q","E → plunge → Q","E → 落下攻撃 → Q"],
      )
    case 'zhongli':
      return rotation(
        `${cast('skill','[hold=1]')} ${Q}`,
        ["E 홀드 → Q","Hold E → Q","E長押し → Q"],
      )
    case 'diona':
      return rotation(
        `${cast('skill','[hold=1]')} ${Q}`,
        ["E 홀드 → Q","Hold E → Q","E長押し → Q"],
      )
    case 'yunjin':
      return rotation(
        `${cast('skill','[hold=1]')} ${Q}`,
        ["E 홀드 → Q","Hold E → Q","E長押し → Q"],
      )
    case 'yumemizukimizuki':
      return rotation(
        `${Q} ${E} ${window(status('dreamdrifter-state'),'sleep(12);')}`,
        ["Q → E → 꿈을 타는 상태 종료까지 대기","Q → E → wait until Dreamdrifter ends","Q → E → 夢見状態終了まで待機"],
      )
    case 'yaoyao':
      return rotation(
        `${E} ${cast('burst','',window(status('yaoyaoburst')))}`,
        ["E → Q → Q 상태 종료까지 평타","E → Q → normal attacks until burst ends","E → Q → 爆発状態終了まで通常攻撃"],
        ["E → Q → Q 종료까지 대기","E → Q → wait until burst ends","E → Q → 爆発終了まで待機"],
      )
  }

  const normalWindow=normalAttackWindows[key]
  if(normalWindow)return rotation(
    `${E} ${Q} ${active(normalWindow)}`,
    ['E → Q → 강화 상태 종료까지 평타','E → Q → normal attacks until enhanced state ends','E → Q → 強化状態終了まで通常攻撃'],
    skillThenBurst,
  )
  // Off-field damage dealers, healers and buffers finish after casting their
  // available abilities. A normal attack fills a turn with neither available.
  return rotation(
    `if ${ready('skill')} || ${ready('burst')} { ${E} ${Q} } else { ${useNormals?attack:'sleep(12);'} }`,
    ['E → Q (둘 다 사용 불가 시 평타 1회)','E → Q (1 normal attack if neither is ready)','E → Q（両方使用不可なら通常攻撃1回）'],
    ['E → Q (둘 다 사용 불가 시 대기)','E → Q (wait if neither is ready)','E → Q（両方使用不可なら待機）'],
  )
}

export function getPartyAttackPattern(character:Character,useNormals:boolean,combatRole?:CombatRole):LocalizedText {
  const profile=getCombatCharacter(character)
  const role=resolvePartyRole(character,combatRole)
  return profile?partyRotation(profile.key,useNormals,role).description:['공격 패턴 미지원','Attack pattern unavailable','攻撃パターン未対応']
}
// The rotating Flamestrider hitbox misses targets at the center if they are too small.
function targetConfig(options:Pick<SimulationOptions,'enemyLevel'|'resistance'>,hasMavuika:boolean){
  return `target lvl=${Math.round(options.enemyLevel)} resist=${options.resistance/100}${hasMavuika?' radius=2':''};`
}
export function buildCombatConfig(character:Character,options:SimulationOptions,iterations=ITERATIONS,logResources=false){
  const {key,lines}=characterConfig(character,options,options.fullEnergy)
  const actions=autoActions(key,options.useNormals)
  return [`options duration=${Math.round(options.duration)} iteration=${iterations};`, targetConfig(options,key==='mavuika'),...lines,`active ${key};`,`while 1 { ${logResources?withResourceLogs(actions):actions} }`].join('\n')
}

export type PartyMemberOptions={character:Character;talents:TalentLevels;combatRole?:CombatRole;anastasyaRole?:AnastasyaRole;mavuikaRole?:CombatRole}
function resolvePartyRole(character:Character,requested?:CombatRole):CombatRole|undefined {
  const roles=getPartyRoles(character)
  if(requested&&roles.includes(requested))return requested
  if(requested==='sub'&&roles.includes('support'))return 'support'
  return getPartyDefaultRole(character)
}
export function getPartyMemberRole(member:PartyMemberOptions):CombatRole|undefined {
  const previousRole=member.character.id===ANASTASYA_ID?member.anastasyaRole:member.character.id===MAVUIKA_ID?member.mavuikaRole:undefined
  return resolvePartyRole(member.character,member.combatRole??previousRole)
}
export const customCycleActions={
  ...specialActionLabels,
  swap:['교대','Swap','交代'],
  skill:['E','E','E'],
  skillWaitNormals:['E 사용 가능할 때까지 평타 후 E','Normal attacks until E is ready, then E','E使用可能まで通常攻撃後、E'],
  burst:['Q','Q','Q'],
  burstWaitNormals:['Q 사용 가능할 때까지 평타 후 Q','Normal attacks until Q is ready, then Q','Q使用可能まで通常攻撃後、Q'],
  normal:['평타','Normal attack','通常攻撃'],
  charge:['강공격','Charged attack','重撃'],
  anastasyaSkillTap:['E 터치','Tap E','E短押し'],
  anastasyaSkillHold:['E 홀드','Hold E','E長押し'],
  anastasyaSkillHoldWaitNormals:['E 사용 가능할 때까지 평타 후 E 홀드','Normal attacks until E is ready, then hold E','E使用可能まで通常攻撃後、E長押し'],
  anastasyaHonorNormals:['명예 형태가 끝날 때까지 평타','Normal attacks until Honor form ends','名誉形態終了まで通常攻撃'],
  anastasyaDoom:['동료 얼음 봉인 해제까지 평타 후 특수스킬 사용','Normal attacks until allies unseal, then use special skill','味方の氷の封印解除まで通常攻撃後、特殊スキルを使用'],
  xilonenSkill:['E 이후 평타 2회','E then 2 normal attacks','E後に通常攻撃2回'],
  furinaBurst:['Q 이후 평타 6회','Q then 6 normal attacks','Q後に通常攻撃6回'],
  mavuikaCharge:['오토바이 1싸이클','1 Flamestrider charged attack cycle','バイク重撃1サイクル'],
  mizukiFloat:['부유 상태가 끝날 때까지 지속','Stay until Dreamdrifter state ends','夢見状態が終了するまで継続'],
  raidenBurstNormals:['몽상의 일심 상태가 끝날 때까지 평타','Normal attacks until Musou Isshin ends','夢想の一心状態が終了するまで通常攻撃'],
  neuvilletteDropletCharge:['원천의 방울이 3개 이상일 때 강공격 반복','Repeat charged attacks while at least 3 Sourcewater Droplets remain','源水の雫が3個以上の間、重撃を繰り返す'],
  kazuhaTapPlunge:['E 터치 이후 낙하 공격','Tap E then plunging attack','E短押し後に落下攻撃'],
  kazuhaHoldPlunge:['E 홀드 이후 낙하 공격','Hold E then plunging attack','E長押し後に落下攻撃'],
  ayatoSkillNormals:['E 강화 상태가 끝날 때까지 평타','Normal attacks until the skill-enhanced state ends','E強化状態が終了するまで通常攻撃'],
  yoimiyaSkillNormals:['E 강화 상태가 끝날 때까지 평타','Normal attacks until the skill-enhanced state ends','E強化状態が終了するまで通常攻撃'],
  wandererSkillNormals:['E 강화 상태가 끝날 때까지 평타','Normal attacks until the skill-enhanced state ends','E強化状態が終了するまで通常攻撃'],
} satisfies Record<string,LocalizedText>
export type CustomCycleAction=keyof typeof customCycleActions
export type CustomCycleStep={memberIndex:number|null;action:CustomCycleAction|null;repeatCount?:number}
const specialChargeCycles:Partial<Record<string,readonly CustomCycleAction[]>>={
  mavuika:['mavuikaCharge'],
}
export const partyBuildResources:Partial<Record<string,{field:string;maximum:number;label:LocalizedText}>>={
  mavuika:{field:'fightingspirit',maximum:200,label:['현재 전의','Current Fighting Spirit','現在の戦意']},
  skirk:{field:'serpents_subtlety',maximum:100,label:['현재 뱀의 계략',"Current Serpent's Subtlety",'現在の蛇の狡智']},
}
function withResourceLogs(commands:string,allActions=false){
  // Read the character's resource when the queued action is unlocked, immediately before execution.
  return commands.replace(/\b(\w+) (skill|burst|attack|charge|aim|high_plunge|low_plunge)(?:\[[^\]]*\])?;/g,(command,key,action)=>{
    const resource=partyBuildResources[key]
    if(!resource||(!allActions&&action!=='skill'&&action!=='burst'))return command
    return `while !.${key}.${action}.unlocked { sleep(1); } print("teytey-build-resource|${key}|", .${key}.${resource.field}); ${command}`
  })
}
export const MAX_CUSTOM_CYCLE_REPEATS=1000
export const isRepeatableCustomCycleAction=(action:CustomCycleAction|null)=>action==='normal'||action==='charge'||action==='ganyuLevel2Aim'||action==='chioriC6SkillNormals'
export function getCustomCycleRepeatCount(step:CustomCycleStep):number {
  const count=step.repeatCount??(step.action==='chioriC6SkillNormals'?12:1)
  return Math.min(MAX_CUSTOM_CYCLE_REPEATS,Math.max(1,Math.round(Number.isFinite(count)?count:1)))
}
export function getDefaultCustomCycleAction(character:Character):CustomCycleAction {
  return character.id===ANASTASYA_ID?'anastasyaSkillTap':'skill'
}
export function getCustomCycleActions(character:Character):CustomCycleAction[]{
  const key=getCombatCharacter(character)?.key
  const actions:CustomCycleAction[]=['swap',getDefaultCustomCycleAction(character),'skillWaitNormals']
  if(key==='anastasya')actions.push('anastasyaSkillHold','anastasyaSkillHoldWaitNormals','anastasyaHonorNormals','anastasyaDoom')
  actions.push('burst','burstWaitNormals','normal','charge')
  if(key==='xilonen')actions.push('xilonenSkill')
  if(key==='furina'&&character.actived_constellation_num>=6)actions.push('furinaBurst')
  if(key==='mavuika')actions.push('mavuikaCharge')
  if(key==='yumemizukimizuki')actions.push('mizukiFloat')
  if(key==='raidenshogun')actions.push('raidenBurstNormals')
  if(key==='neuvillette')actions.push('neuvilletteDropletCharge')
  if(key==='kaedeharakazuha')actions.push('kazuhaTapPlunge','kazuhaHoldPlunge')
  if(key==='kamisatoayato')actions.push('ayatoSkillNormals')
  if(key==='yoimiya')actions.push('yoimiyaSkillNormals')
  if(key==='wanderer')actions.push('wandererSkillNormals')
  actions.push(...getSpecialActions(key,character.actived_constellation_num??0))
  return actions
}
function customCycleStep(member:PartyMemberOptions,step:CustomCycleStep&{action:CustomCycleAction},key:string,trackNeuvilletteDroplets:boolean,stepNumber:number,partyKeys:readonly string[],logResources:boolean){
  const hasAnastasya=partyKeys.includes('anastasya')
  const resource=logResources?partyBuildResources[key]:undefined
  const skipped=(action:'e'|'q')=>`print("teytey-${action}-skip|${stepNumber}|${key}|", .${key}.energy, "|", .${key}.${action==='e'?'skill':'burst'}.cd${resource?`, "|", .${key}.${resource.field}`:''});`
  const cast=(action:string,params='',after='')=>`if .${key}.${action}.ready { ${particleAction(key,action+params)} ${after} }${action==='skill'?` else { ${skipped('e')} }`:''}`
  const burstCost=getCombatCharacter(member.character)?.cost??0
  const readyForBurst=burstReady(key)
  const castBurst=(after='')=>{
    return `${waitForSkillParticles(key)} if ${readyForBurst} { ${particleAction(key,'burst')} ${after} }${burstCost>0?` else { ${skipped('q')} }`:''}`
  }
  const available=hasAnastasya?` && !.anastasya.sealed.${key}`:''
  const triumph=key==='anastasya'?` if .anastasya.triumph { ${particleAction(key,'skill[hold=0]')} }`:''
  const swap=`if !.${key}.onfield${available} { ${key} swap;${triumph} }`
  const withDoomSwap=(body:string)=>hasAnastasya&&key!=='anastasya'
    ?`if .anastasya.doom.${key} { if !.anastasya.onfield { anastasya swap; } if .anastasya.doom.${key} { ${particleAction('anastasya',`skill[hold=0,doom_slot=${step.memberIndex!+1}]`)} } } else { ${body} }`
    :body
  const normals=(count:number)=>particleAction(key,'attack').repeat(count)
  const repeatAttack=(action:string)=>`for let i = 0; i < ${getCustomCycleRepeatCount(step)} && .${key}.${action}.ready; i = i + 1 { ${particleAction(key,action)} }`
  const role=getPartyMemberRole(member)
  const holdSkill=(key==='mavuika'||key==='anastasya'||key==='kachina')&&role==='main'
  const chargedAttack=String(member.character.weapon?.id).startsWith('15')?'aim':'charge'
  // E and Q place droplets shortly after their action can be queued out of.
  const waitForDropletSpawn=(frames:number)=>key==='neuvillette'&&trackNeuvilletteDroplets?`neuvilletteDropletReadyFrame = f() + ${frames};`:''
  const waitWithNormals=(ready:string)=>{
    const {stateAttack}=createActionContext(key,castBurst,1)
    const waiting=`!(${ready})`
    return `while ${waiting} { ${stateAttack(waiting)} }`
  }
  const waitSkillWithNormals=(params='')=>`${waitWithNormals(`.${key}.skill.ready`)} ${particleAction(key,'skill'+params)} ${waitForDropletSpawn(12)}`
  let actions:string
  if(isSpecialAction(step.action))actions=buildSpecialAction(step.action,key,castBurst,getCustomCycleRepeatCount(step))
  else switch(step.action){
    case 'swap':return withDoomSwap(swap)
    case 'skill':actions=cast('skill',holdSkill?'[hold=1]':'',waitForDropletSpawn(12));break
    case 'skillWaitNormals':actions=waitSkillWithNormals(key==='anastasya'?'[hold=0]':holdSkill?'[hold=1]':'');break
    case 'burst':actions=castBurst(waitForDropletSpawn(24));break
    case 'burstWaitNormals':actions=`${waitWithNormals(readyForBurst)} ${particleAction(key,'burst')} ${waitForDropletSpawn(24)}`;break
    case 'normal':actions=repeatAttack('attack');break
    case 'charge':actions=repeatAttack(chargedAttack);break
    case 'anastasyaSkillTap':actions=cast('skill','[hold=0]');break
    case 'anastasyaSkillHold':actions=cast('skill','[hold=1]');break
    case 'anastasyaSkillHoldWaitNormals':actions=waitSkillWithNormals('[hold=1]');break
    case 'anastasyaHonorNormals':actions=`while .anastasya.honor { if .anastasya.attack.ready { anastasya attack; } else { sleep(12); } }`;break
    case 'anastasyaDoom':actions=anastasyaDoomRotation(partyKeys,true);break
    case 'xilonenSkill':actions=cast('skill','',normals(2));break
    case 'furinaBurst':actions=castBurst(normals(6));break
    case 'mavuikaCharge':{
      const {stateCast,nightsoul}=createActionContext(key,castBurst,1)
      // Hold through the full spin duration so the engine triggers the final hit automatically.
      actions=stateCast(nightsoul,'charge')+
        stateCast(nightsoul,'charge','[hold=45]').repeat(8)
      break
    }
    case 'mizukiFloat':actions='while .yumemizukimizuki.status.dreamdrifter-state > 0 { sleep(12); }';break
    case 'raidenBurstNormals':actions='while .raidenshogun.status.raidenburst > 0 { if .raidenshogun.attack.ready { raidenshogun attack; } else { sleep(12); } }';break
    case 'neuvilletteDropletCharge':actions='while f() < neuvilletteDropletReadyFrame { sleep(1); } while .neuvillette.droplets >= 3 { if .neuvillette.charge.ready { neuvillette charge; } else { sleep(12); } }';break
    case 'kazuhaTapPlunge':actions=cast('skill','[hold=0]',`${key} high_plunge;`);break
    case 'kazuhaHoldPlunge':actions=cast('skill','[hold=1]',`${key} high_plunge;`);break
    case 'ayatoSkillNormals':actions='while .kamisatoayato.status.soukaikanka > 0 { if .kamisatoayato.attack.ready { kamisatoayato attack; } else { sleep(12); } }';break
    case 'yoimiyaSkillNormals':actions='while .yoimiya.status.yoimiyaskill > 0 { if .yoimiya.attack.ready { yoimiya attack; } else { sleep(12); } }';break
    case 'wandererSkillNormals':
      // A non-damaging action completes the engine's landing transition after flight points run out.
      actions='while .wanderer.status.windfavored-state > 0 && .wanderer.skydweller-points > 0 { if .wanderer.attack.ready { wanderer attack; } else { sleep(12); } } if .wanderer.status.windfavored-state > 0 && .wanderer.skydweller-points <= 0 { wanderer walk; }';break
  }
  return withDoomSwap(`${swap} if .${key}.onfield${available} { ${actions} }`)
}
export type PartySimulationOptions=Pick<SimulationOptions,'duration'|'enemyLevel'|'resistance'|'fullEnergy'|'useNormals'>&{cycleMode?:'basic'|'custom';customCycle?:readonly CustomCycleStep[];startupCycle?:readonly CustomCycleStep[]}
export const MAX_PARTY_SIZE=4
export function buildPartyCombatConfig(members:readonly PartyMemberOptions[],options:PartySimulationOptions,iterations=ITERATIONS,preview=false,logResources=preview){
  if(members.length<2||members.length>MAX_PARTY_SIZE)throw new Error('Party simulation requires 2 to 4 characters.')
  const configs=members.map(member=>characterConfig(member.character,member.talents,options.fullEnergy))
  const partyKeys=configs.map(c=>c.key)
  const hasAnastasya=partyKeys.includes('anastasya')
  if(new Set(partyKeys).size!==members.length)throw new Error('Party characters must be unique.')
  const startupCycle=options.startupCycle??[]
  const customCycle=options.customCycle??[]
  const trackNeuvilletteDroplets=options.cycleMode==='custom'&&[...startupCycle,...customCycle].some(step=>step.action==='neuvilletteDropletCharge')
  const lines=[`options duration=${Math.round(options.duration)} iteration=${iterations} swap_delay=12;`, targetConfig(options,configs.some(c=>c.key==='mavuika')),...configs.flatMap(c=>c.lines),`active ${configs[0].key};`,...partyKeys.flatMap(particleState),...(trackNeuvilletteDroplets?['let neuvilletteDropletReadyFrame = 0;']:[])]
  function appendCustomSteps(steps:readonly CustomCycleStep[],offset:number,indent:string){
    for(const [index,step] of steps.entries()){
      if(step.memberIndex===null||step.action===null)throw new Error('Invalid custom cycle action.')
      const member=members[step.memberIndex],config=configs[step.memberIndex]
      if(!member||!config||!getCustomCycleActions(member.character).includes(step.action)&&!(config.key==='anastasya'&&step.action==='skill'))throw new Error('Invalid custom cycle action.')
      if(preview){
        const specialChargeKey=specialChargeCycles[config.key]?.includes(step.action)?config.key:''
        lines.push(`${indent}print("teytey-build-step|${offset+index+1}|${specialChargeKey}");`)
      }
      const commands=customCycleStep(member,{...step,action:step.action},config.key,trackNeuvilletteDroplets,offset+index+1,partyKeys,logResources)
      lines.push(`${indent}${logResources?withResourceLogs(commands,preview):commands}`)
    }
  }
  if(options.cycleMode==='custom'){
    if(!preview&&!customCycle.length)throw new Error('Custom cycle requires at least one repeating action.')
    appendCustomSteps(startupCycle,0,'')
    if(!customCycle.length)return [...lines,'while 1 { sleep(60); }'].join('\n')
  }
  lines.push('while 1 {','  let cycleStart = f();')
  if(options.cycleMode==='custom'){
    appendCustomSteps(customCycle,startupCycle.length,'  ')
  }else configs.forEach(({key},index)=>{
    const role=getPartyMemberRole(members[index])
    const actions=partyRotation(key,options.useNormals,role,partyKeys).actions
    const turn=`if !.${key}.onfield { ${key} swap; } ${logResources?withResourceLogs(actions,preview):actions}`
    lines.push(hasAnastasya?`  if !.anastasya.sealed.${key} { ${turn} }`:`  ${turn}`)
  })
  lines.push('  if f() == cycleStart { sleep(12); }')
  return [...lines,'}'].join('\n')
}

export type SourceDamage={name:string;damage:number;hits:number;attackTag?:number}
export type EngineResult={total:number;dps:number;duration:number;iterations:number;castCounts:{N:number;E:number;Q:number};sources:SourceDamage[];timeline:{time:number;damage:number;energy:number}[];events:{time:number;action:'E'|'Q';energy:number;resourceValue?:number}[];energy:number;cost:number;unsupportedSets:number[];partialSets:number[];unsupportedWeapon:boolean;engine:'gcsim'|'fallback'}
export type EngineProgress={completed:number;total:number}
export type PartyMemberResult={key:string;damage:number;dps:number;fieldTime:number;castCounts:EngineResult['castCounts'];sources:SourceDamage[];reactions:{name:string;count:number}[]}
export type PartyResult={total:number;dps:number;duration:number;iterations:number;members:PartyMemberResult[];timeline:{time:number;damage:number}[];events:{time:number;key:string;action:'swap'|'E'|'Q'|'E-skip'|'Q-skip';energy:number;cost:number;stepNumber?:number;cooldownFrames?:number;resourceValue?:number}[];reactions:{name:string;count:number}[]}
type PartyBuildEvent=Omit<PartyResult['events'][number],'action'>&{action:PartyResult['events'][number]['action']|'normal'|'charge'|'specialCharge'|'highPlunge'|'lowPlunge'}
export type PartyBuildResult={events:PartyBuildEvent[];steps:{stepNumber:number;time:number}[]}
type EngineRequest={config:string;sampleConfig?:string;iterations:number;fullEnergy:boolean;duration:number} & ({mode:'single';cost:number}|{mode:'party'|'party-build';members:{key:string;cost:number}[]})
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
  const profile=getCombatCharacter(character)!
  const sampleConfig=partyBuildResources[profile.key]?buildCombatConfig(character,options,ITERATIONS,true):undefined
  const result=await runWorker<Omit<EngineResult,'engine'|'unsupportedWeapon'|'unsupportedSets'|'partialSets'>>({mode:'single',config,sampleConfig,iterations:ITERATIONS,cost:profile.cost??0,fullEnergy:options.fullEnergy,duration:Math.round(options.duration)},onProgress,signal)
  return {...result,...getEquipmentCoverage(character),engine:'gcsim'}
}
export function runPartyEngine(members:readonly PartyMemberOptions[],options:PartySimulationOptions,onProgress?:(progress:EngineProgress)=>void,signal?:AbortSignal):Promise<PartyResult>{
  const config=buildPartyCombatConfig(members,options)
  const profiles=members.map(({character})=>getCombatCharacter(character)!)
  const sampleConfig=profiles.some(({key})=>partyBuildResources[key])?buildPartyCombatConfig(members,options,ITERATIONS,false,true):undefined
  return runWorker<PartyResult>({mode:'party',config,sampleConfig,iterations:ITERATIONS,members:profiles.map(({key,cost})=>({key,cost:cost??0})),fullEnergy:options.fullEnergy,duration:Math.round(options.duration)},onProgress,signal)
}
export function runPartyBuild(members:readonly PartyMemberOptions[],options:PartySimulationOptions,signal?:AbortSignal):Promise<PartyBuildResult>{
  const config=buildPartyCombatConfig(members,options,1,true)
  const profiles=members.map(({character})=>getCombatCharacter(character)!)
  return runWorker<PartyBuildResult>({mode:'party-build',config,iterations:1,members:profiles.map(({key,cost})=>({key,cost:cost??0})),fullEnergy:options.fullEnergy,duration:Math.round(options.duration)},undefined,signal)
}
