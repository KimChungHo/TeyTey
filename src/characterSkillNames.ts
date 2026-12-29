import names from './characterSkillNames.json' with {type:'json'}
import type {SourceDamage} from './gcsim'
import {localizeDamageSource,type LocalizedText} from './localization'
import {koreanEquipmentDamageSource} from './equipmentDamageSources'

// In-game talent names from genshin-db 5.2.18 and Gachabase, matched to gcsim damage source labels.
type SkillNames={id?:number;talents:Record<string,string>;sources:Record<string,string>}
const profiles:Record<string,SkillNames>=names
const profilesById=new Map(Object.values(profiles).filter(profile=>profile.id!==undefined).map(profile=>[profile.id,profile]))
// AttackTag values from the pinned gcsim version identify the relevant talent for unknown labels.
const talentByAttackTag:Record<number,string>={1:'combat1',2:'combat1',3:'combat1',4:'combat2',5:'combat2',6:'combat3',9:'combat3'}
const damageTypeLabels:Record<number,string>={
  0:'추가 피해',1:'일반 공격',2:'강공격',3:'낙하 공격',4:'원소 스킬',5:'원소 스킬 · 홀드',6:'원소폭발',
  7:'성유물 효과',8:'무기 효과',9:'원소폭발',10:'밤혼 공격',11:'회전 사격',12:'특수 공격',
  13:'강화 일반 공격',14:'강화 강공격',15:'냉각 광선',16:'추가 피해',17:'과부하',18:'초전도',
  19:'감전',20:'쇄빙',21:'불 확산',22:'물 확산',23:'얼음 확산',24:'번개 확산',25:'연소',26:'개화',
  27:'풍요의 핵',28:'발화',29:'만개',30:'달감전',31:'달결정',32:'달감전',33:'달개화',34:'달결정',
  35:'별확산',36:'별초전도',37:'별확산',
}
// Some talents add damage to another party member's attack, so the source can be attributed to that member.
const sharedSources:Record<string,string>={
  'Arcane Projection':'비밀 환영','Arcane Projection: Unity':'비밀 환영 · 결합',
  'stats-check':'능력치 확인',Hurt:'피격',
}
const sourceModifiers:Record<string,string>={
  pyro:'불 원소',hydro:'물 원소',electro:'번개 원소',cryo:'얼음 원소',anemo:'바람 원소',geo:'바위 원소',dendro:'풀 원소',physical:'물리',
  'lunar-charged':'달감전','lunar-bloom':'달개화','lunar-crystallize':'달결정','stellar-conduct':'별초전도','stellar swirl':'별확산','stellar-swirl':'별확산',
  'self damage':'자해 피해',aoe:'범위 피해','low hp':'낮은 HP','follow-up strike':'후속 타격','hurricane arrow':'폭풍의 화살',
  press:'짧은 터치',tap:'짧은 터치',hold:'홀드',initial:'첫 타격',final:'마지막 타격',tick:'지속 피해',dot:'지속 피해',
  normal:'일반 공격','normal attack':'일반 공격',charge:'강공격','charged attack':'강공격',skill:'원소 스킬',burst:'원소폭발',enhanced:'강화',
}
function modifierLabel(modifier:string):string|undefined {
  const key=modifier.toLowerCase().trim()
  if(Object.hasOwn(sourceModifiers,key))return sourceModifiers[key]
  const constellation=key.match(/^c([1-6])$/)
  if(constellation)return `운명의 자리 ${constellation[1]}`
  const ascension=key.match(/^a([1-6])$/)
  if(ascension)return `돌파 특성 ${ascension[1]}`
  const level=key.match(/^level (\d+)$/)
  if(level)return `${level[1]}단계`
  const momentum=key.match(/^(\d+) momentum$/)
  if(momentum)return `파도 기세 ${momentum[1]}스택`
  const leaps=key.match(/^(\d+) leaps?$/)
  if(leaps)return `도약 ${leaps[1]}회`
}

function characterSourceLabel(name:string,profile:SkillNames|undefined):string|undefined {
  if(profile&&Object.hasOwn(profile.sources,name))return profile.sources[name]
  if(Object.hasOwn(sharedSources,name))return sharedSources[name]
  const suffix=name.match(/^(.+?)\s*\(([^()]+)\)$/)
  if(suffix){
    const base=characterSourceLabel(suffix[1],profile),modifier=modifierLabel(suffix[2])
    if(base&&modifier)return `${base} · ${modifier}`
  }
  const normal=name.match(/^(Normal|Charge|Normal Attack|Charged Attack)(?:\s+(\d+))?$/i)
  if(normal){
    const attack=normal[1].toLowerCase().startsWith('normal')?'일반 공격':'강공격'
    return normal[2]===undefined?attack:`${attack} ${Number(normal[2])+1}타`
  }
  const numbered=name.match(/^(.+?)\s+(\d+)$/)
  if(numbered){
    const base=characterSourceLabel(numbered[1],profile)
    if(base)return `${base} · ${numbered[2]}`
  }
}

export function localizeCharacterDamageSource(source:SourceDamage,tr:(...names:LocalizedText)=>string,characterKey?:string,characterId?:number):string {
  const {name,attackTag}=source
  const reaction=localizeDamageSource(name,tr)
  if(reaction!==name)return reaction
  const equipment=koreanEquipmentDamageSource(name)
  if(equipment)return tr(equipment,name,name)
  const key=characterKey?.replace(/^(aether|lumine)/,'traveler')
  const profile=(key?profiles[key]:undefined)??profilesById.get(characterId)
  const known=characterSourceLabel(name.trim(),profile)
  if(known)return tr(known,name,name)
  if(/[가-힣]/.test(name))return name
  const talent=attackTag===undefined?undefined:profile?.talents[talentByAttackTag[attackTag]]
  const damageType=attackTag===undefined?undefined:damageTypeLabels[attackTag]
  return tr(talent??damageType??'기타 피해원',name,name)
}
