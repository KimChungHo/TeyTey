import type {Character, Property} from './data'
import catalog from './gcsimCatalog.json' with { type: 'json' }
import type {SimulationOptions} from './dps'
import type {TalentLevels} from './talents'
import type {LocalizedText} from './localization'

export const ENGINE_COMMIT = 'f562f01bdb2e4caadcf0ce70faf0a0a03aa79a3b'
export const ITERATIONS = 32
export const ANASTASYA_ID = 10000149
export const MAVUIKA_ID = 10000106
export type CombatRole = 'sub'|'main'
export type AnastasyaRole = CombatRole
export const artifactSetId = (id:number) => id >= 2000000 ? Math.floor(id/10)-200000 : id >= 200000 ? id-200000 : id
const elements:Record<string,string> = {Anemo:'Wind',Cryo:'Ice',Dendro:'Grass',Electro:'Electric',Geo:'Rock',Hydro:'Water',Pyro:'Fire'}
const characterCatalog = catalog.character
const weapons = new Map(catalog.weapon.map(w=>[w.id,w.key]))
const sets = new Map(catalog.artifact.map(s=>[s.id,s.key]))
export const getCombatCharacter = (character:Character)=>characterCatalog.find(c=>c.id===character.id&&c.element===elements[character.element]) ?? (character.id!==10000005&&character.id!==10000007?characterCatalog.find(c=>c.id===character.id):undefined)
export function getCharacterSimulationNote(id:number,anastasyaRole:AnastasyaRole='sub'):LocalizedText|undefined {
  if(id===ANASTASYA_ID)return anastasyaRole==='main'
    ?['명예 형태(E 홀드) 기준. 공격 타이밍, 봉인 및 일부 돌파·별 반응 효과는 근사입니다.','Honor form (hold E). Attack timing, sealing and some constellation and Stellar effects are approximate.','名誉形態（E長押し）。攻撃タイミング・封印・一部の命ノ星座と星反応効果は近似です。']
    :['자애 형태(E 짧게 누르기) 기준. 공격 타이밍, 봉인 단축 및 일부 돌파·별 반응 효과는 근사 또는 미구현입니다.','Love form (tap E). Attack timing, seal reduction and some constellation and Stellar effects are approximate or unimplemented.','慈愛形態（E短押し）。攻撃タイミング・封印短縮・一部の命ノ星座と星反応効果は近似または未実装です。']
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

function partyRotation(key:string,useNormals:boolean,combatRole:CombatRole=key==='mavuika'?'main':'sub'){
  const skillThenBurst:LocalizedText=['E → Q','E → Q','E → Q']
  const burstThenSkill:LocalizedText=['Q → E','Q → E','Q → E']
  const rotation=(actions:string,description:LocalizedText,skillOnly=description)=>({actions,description:useNormals?description:skillOnly})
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
        `${E} ${Q} ${attacks(window(nightsoul,`if .kinich.nightsoul.duration > 60 && .kinich.nightsoul.points >= 20 && ${ready('skill')} { ${action('skill')} } else { ${attack} }`))}`,
        ["E → Q → 밤혼 중 평타, 밤혼 20 이상이면 E","E → Q → normal attacks, E at 20+ Nightsoul points","E → Q → 夜魂中は通常攻撃、夜魂20以上でE"],
        skillThenBurst,
      )
    case 'chasca':
      return rotation(
        `${Q} ${E} ${attacks(window(nightsoul,action('aim')))}`,
        ["Q → E → 밤혼 종료까지 조준 사격","Q → E → aimed shots until Nightsoul ends","Q → E → 夜魂終了まで狙い撃ち"],
        burstThenSkill,
      )
    case 'mualani':
      return rotation(
        `${E} ${attacks(window(nightsoul,`if .mualani.momentum >= 3 { ${N} } else { ${action('walk')} }`))} ${Q}`,
        ["E → 파도 타기로 3스택 획득 → 강화 평타 반복 → Q","E → surf for 3 stacks → repeat enhanced normal attacks → Q","E → サーフィンで3層 → 強化通常攻撃を繰り返す → Q"],
        skillThenBurst,
      )
    case 'ifa':
      return rotation(
        `${Q} ${E} ${attacks(window(nightsoul))}`,
        ["Q → E → 밤혼 종료까지 평타","Q → E → normal attacks until Nightsoul ends","Q → E → 夜魂終了まで通常攻撃"],
        burstThenSkill,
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
        `if ${ready('skill')} { ${action('skill')} ${window('.wanderer.skydweller-points > 0')} if ${ready('burst')} { ${action('burst')} } else { ${cast('low_plunge')} } } else { ${Q} }`,
        ["E → 부유 상태 종료까지 평타 → Q 또는 낙하 공격","E → normal attacks until aerial state ends → Q or plunge","E → 浮遊状態終了まで通常攻撃 → Qまたは落下攻撃"],
        ["E → 부유 상태 종료까지 대기 → Q 또는 낙하 공격","E → wait until aerial state ends → Q or plunge","E → 浮遊状態終了まで待機 → Qまたは落下攻撃"],
      )
    case 'hutao':
      return rotation(
        `${E} ${attacks(window(`${status('paramita')} && (!${ready('burst')} || .hutao.status.paramita > 60)`,combo(1)))} ${Q}`,
        ["E → 강화 상태 중 평타 1회 + 강공격 반복 → Q","E → repeat 1 normal + charged attack during enhanced state → Q","E → 強化状態中に通常1回＋重撃を繰り返す → Q"],
        skillThenBurst,
      )
    case 'clorinde':
      return rotation(
        `${Q} ${E} ${attacks(window(status('clorinde-night-watch'),`if .clorinde.bolratio >= 1 && ${ready('skill')} { ${action('skill')} } else { ${attack} }`))}`,
        ["Q → E → 강화 상태 중 평타, 생명의 계약 100% 이상이면 E","Q → E → normal attacks, E at 100%+ Bond of Life","Q → E → 強化中は通常攻撃、命の契約100%以上でE"],
        burstThenSkill,
      )
    case 'cyno':
      return rotation(
        `${E} ${Q} ${attacks(window(status('cyno-q'),`if ${ready('skill')} { ${action('skill')} } else { ${attack} }`))}`,
        ["E → Q → Q 상태 동안 평타와 E 반복","E → Q → repeat normal attacks and E during burst","E → Q → 爆発中に通常攻撃とEを繰り返す"],
        skillThenBurst,
      )
    case 'raidenshogun':
      return rotation(
        `${E} ${Q} ${active('raidenburst',combo(3))}`,
        ["E → Q → Q 상태 동안 평타 3회 + 강공격 반복","E → Q → repeat 3 normals + charged attack during burst","E → Q → 爆発中に通常3回＋重撃を繰り返す"],
        skillThenBurst,
      )
    case 'razor':
      return rotation(
        `${E} ${Q} ${attacks(window(status('razor-q'),`if ${ready('skill')} { ${action('skill')} } else { ${attack} }`))}`,
        ["E → Q → Q 상태 동안 평타와 E 반복","E → Q → repeat normal attacks and E during burst","E → Q → 爆発中に通常攻撃とEを繰り返す"],
        skillThenBurst,
      )
    case 'kaveh':
      return rotation(
        `${E} ${Q} ${attacks(window(status('kaveh-q'),`if ${ready('skill')} { ${action('skill')} } else { ${attack} }`))}`,
        ["E → Q → Q 상태 동안 평타와 E 반복","E → Q → repeat normal attacks and E during burst","E → Q → 爆発中に通常攻撃とEを繰り返す"],
        skillThenBurst,
      )
    case 'xiao':
      return rotation(
        `${E} ${E} ${Q} ${active('xiaoburst',action('jump')+action('high_plunge'))}`,
        ["E 최대 2회 → Q → Q 상태 동안 점프 후 낙하 공격","Up to 2 E → Q → jump and plunge during burst","E最大2回 → Q → 爆発中にジャンプして落下攻撃"],
        ["E 최대 2회 → Q","Up to 2 E → Q","E最大2回 → Q"],
      )
    case 'gaming': {
      const plunge=cast('skill','',action('low_plunge'))
      return rotation(
        `${plunge} ${Q} ${window(status('gaming-q'),`if ${ready('skill')} { ${action('skill')} ${action('low_plunge')} } else { ${attack} }`)}`,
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
        `${E} ${Q} ${attacks(`if .neuvillette.droplets >= 3 { ${window('.neuvillette.droplets >= 3',C)} } else { ${C} }`)}`,
        ["E → Q → 원천의 방울 3개 이상이면 강공격 반복, 부족하면 1회","E → Q → repeat charged attacks while 3+ droplets remain, otherwise 1","E → Q → 源水の雫3個以上で重撃を繰り返し、不足時は1回"],
        skillThenBurst,
      )
    case 'alhaitham':
      return rotation(
        `${cast('burst','',attacks(normals(2)))} ${E} ${attacks(window('.alhaitham.mirrors > 0'))}`,
        ["Q → 평타 2회 → E → 빛조각이 남아있는 동안 평타","Q → 2 normal attacks → E → normal attacks while mirrors remain","Q → 通常攻撃2回 → E → 光幕が残る間は通常攻撃"],
        burstThenSkill,
      )
    case 'arlecchino':
      return rotation(
        `${Q} ${cast('skill','',attacks(C))} ${attacks(`for let i = 0; i < 24 && .arlecchino.bolratio >= 0.3; i = i + 1 { ${N} }`)}`,
        ["Q → E → 강공격 → 생명의 계약 30% 이상 동안 평타 (최대 24회)","Q → E → charged attack → normals while Bond of Life ≥30% (max 24)","Q → E → 重撃 → 命の契約30%以上の間は通常攻撃（最大24回）"],
        burstThenSkill,
      )
    case 'aratakiitto':
      return rotation(
        `${Q} ${E} ${active('itto-q',`${normals(4)} ${repeat(3,`if ${ready('charge')} && .stam >= 50 { ${C} }`)} ${E}`)}`,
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
        `${Q} ${E} ${attacks(window(status('freminet-stalking'),`${normals(4)} ${E}`))}`,
        ["Q → E → 강화 상태 중 평타 4회 + E 반복","Q → E → repeat 4 normal attacks + E during enhanced state","Q → E → 強化状態中に通常4回＋Eを繰り返す"],
        burstThenSkill,
      )
    case 'flins':
      return rotation(
        `${E} ${Q} ${attacks(window(status('manifest-flame'),`if ${ready('burst')} { ${action('burst')} } else { ${attack} }`))}`,
        ["E → Q → 강화 상태 중 평타, Q 가능 시 즉시 사용","E → Q → normal attacks during enhanced state, Q whenever ready","E → Q → 強化中は通常攻撃、Q使用可能時に発動"],
        skillThenBurst,
      )
    case 'zibai':
      return rotation(
        `${E} ${Q} ${attacks(window(status('zibai-skill'),`if .zibai.radiance >= 70 && ${ready('skill')} { ${action('skill')} } else { ${attack} }`))}`,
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
        `${Q} ${E} ${attacks(`if ${status('tartagliamelee')} { ${repeat(4,combo(3))} }`)}`,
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
        `${action('dash')} ${E} ${Q} ${attacks(repeat(2,combo(2)))}`,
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
        `${E} ${Q} ${attacks(action('aim').repeat(3))}`,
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
        `${E} ${active('wriothesley-e',combo(3))} ${Q}`,
        ["E → 평타 3회 + 강공격 반복 → 강화 종료 후 Q","E → repeat 3 normals + charged attack → Q after enhanced state","E → 通常3回＋重撃を繰り返す → 強化終了後Q"],
        skillThenBurst,
      )
    case 'yanfei':
      return rotation(
        `${E} ${Q} ${attacks(`if ${status('yanfei-q')} { ${window(status('yanfei-q'),combo(3))} } else { ${repeat(2,combo(3))} }`)}`,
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
        `${E} if ${ready('burst')} { ${action('burst')} ${attacks(window('.status.kleeq > 0',combo(2)))} } else { ${attacks(repeat(2,combo(2)))} }`,
        ["E → Q → 평타 2회 + 강공격 반복 (Q 불가 시 2세트)","E → Q → repeat 2 normals + charged attack (2 sets if Q unavailable)","E → Q → 通常2回＋重撃を繰り返す（Q不可なら2セット）"],
        skillThenBurst,
      )
    case 'sethos':
      return rotation(
        `${E} if ${ready('burst')} { ${action('burst')} ${active('sethos-burst')} } else { ${attacks(action('aim[hold=2]').repeat(2))} }`,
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
        `if !(${status('oz-active')}) { if ${ready('skill')} { ${action('skill')} } else { ${Q} } }`,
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
        `${E} ${attacks(action('aim'))} ${Q}`,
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
    case 'anastasya':
      if(combatRole==='main')return rotation(
        cast('skill','[hold=1]',`${Q} ${window('.anastasya.honor')}`),
        ['E 홀드 → 사용 가능 시 Q → E 강화 상태 종료까지 평타','Hold E → Q when ready → normal attacks until enhanced state ends','E長押し → 使用可能時にQ → 強化状態終了まで通常攻撃'],
        ['E 홀드 → 사용 가능 시 Q → E 강화 상태 종료까지 대기','Hold E → Q when ready → wait until enhanced state ends','E長押し → 使用可能時にQ → 強化状態終了まで待機'],
      )
      return rotation(
        `${E} ${Q}`,
        ['봉인 해제 상태에서 E 짧게 누르기 → Q','Tap E → Q while unsealed','封印解除中にE短押し → Q'],
      )
    case 'yumemizukimizuki':
      return rotation(
        `${Q} ${E} ${window(status('dreamdrifter-state'),'sleep(12);')}`,
        ["Q → E → 꿈을 타는 상태 종료까지 대기","Q → E → wait until Dreamdrifter ends","Q → E → 夢見状態終了まで待機"],
      )
    case 'yaoyao':
      return rotation(
        `${E} ${cast('burst','',`sleep(12); ${window(status('yaoyaoburst'),attack)}`)}`,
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
  return profile?partyRotation(profile.key,useNormals,combatRole).description:['공격 패턴 미지원','Attack pattern unavailable','攻撃パターン未対応']
}
// The rotating Flamestrider hitbox misses targets at the center if they are too small.
function targetConfig(options:Pick<SimulationOptions,'enemyLevel'|'resistance'>,hasMavuika:boolean){
  return `target lvl=${Math.round(options.enemyLevel)} resist=${options.resistance/100}${hasMavuika?' radius=2':''};`
}
export function buildCombatConfig(character:Character,options:SimulationOptions,iterations=ITERATIONS){
  const {key,lines}=characterConfig(character,options,options.fullEnergy)
  return [`options duration=${Math.round(options.duration)} iteration=${iterations};`, targetConfig(options,key==='mavuika'),...lines,`active ${key};`,`while 1 { ${autoActions(key,options.useNormals)} }`].join('\n')
}

export type PartyMemberOptions={character:Character;talents:TalentLevels;anastasyaRole?:AnastasyaRole;mavuikaRole?:CombatRole}
export type PartySimulationOptions=Pick<SimulationOptions,'duration'|'enemyLevel'|'resistance'|'fullEnergy'|'useNormals'>
export const MAX_PARTY_SIZE=4
export function buildPartyCombatConfig(members:readonly PartyMemberOptions[],options:PartySimulationOptions,iterations=ITERATIONS){
  if(members.length<2||members.length>MAX_PARTY_SIZE)throw new Error('Party simulation requires 2 to 4 characters.')
  const configs=members.map(member=>characterConfig(member.character,member.talents,options.fullEnergy))
  if(new Set(configs.map(c=>c.key)).size!==members.length)throw new Error('Party characters must be unique.')
  const lines=[`options duration=${Math.round(options.duration)} iteration=${iterations} swap_delay=12;`, targetConfig(options,configs.some(c=>c.key==='mavuika')),...configs.flatMap(c=>c.lines),`active ${configs[0].key};`,'while 1 {','  let cycleStart = f();']
  configs.forEach(({key},index)=>{
    const member=members[index]
    const role=key==='mavuika'?member.mavuikaRole:member.anastasyaRole
    const turn=`if !.${key}.onfield { ${key} swap; } ${partyRotation(key,options.useNormals,role).actions}`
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
