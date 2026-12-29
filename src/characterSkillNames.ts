import names from './characterSkillNames.json' with {type:'json'}
import japaneseNames from './characterSkillNames.ja.json' with {type:'json'}
import type {SourceDamage} from './gcsim'
import {localizeDamageSource,type LocalizedText} from './localization'
import {equipmentDamageSourceLabels} from './equipmentDamageSources'

// In-game talent names from genshin-db 5.2.18 and Gachabase, matched to gcsim damage source labels.
type SkillNames={id?:number;talents:Record<string,string>;sources:Record<string,string>}
const profiles:Record<string,SkillNames>=names
const japaneseProfiles:Record<string,SkillNames>=japaneseNames
const profilesById=new Map(Object.entries(profiles).filter(([,profile])=>profile.id!==undefined).map(([key,profile])=>[profile.id,key]))
type DamageSourceTranslation=[string,string]
type TranslationIndex=0|1
// AttackTag values from the pinned gcsim version identify the relevant talent for unknown labels.
const talentByAttackTag:Record<number,string>={1:'combat1',2:'combat1',3:'combat1',4:'combat2',5:'combat2',6:'combat3',9:'combat3'}
const damageTypeLabels:Record<number,DamageSourceTranslation>={
  0:['추가 피해','追加ダメージ'],1:['일반 공격','通常攻撃'],2:['강공격','重撃'],3:['낙하 공격','落下攻撃'],4:['원소 스킬','元素スキル'],5:['원소 스킬 · 홀드','元素スキル · 長押し'],6:['원소폭발','元素爆発'],
  7:['성유물 효과','聖遺物効果'],8:['무기 효과','武器効果'],9:['원소폭발','元素爆発'],10:['밤혼 공격','夜魂攻撃'],11:['회전 사격','回転射撃'],12:['특수 공격','特殊攻撃'],
  13:['강화 일반 공격','強化通常攻撃'],14:['강화 강공격','強化重撃'],15:['냉각 광선','冷却ビーム'],16:['추가 피해','追加ダメージ'],17:['과부하','過負荷'],18:['초전도','超電導'],
  19:['감전','感電'],20:['쇄빙','氷砕き'],21:['불 확산','炎拡散'],22:['물 확산','水拡散'],23:['얼음 확산','氷拡散'],24:['번개 확산','雷拡散'],25:['연소','燃焼'],26:['개화','開花'],
  27:['풍요의 핵','豊穣の核'],28:['발화','烈開花'],29:['만개','超開花'],30:['달감전','月感電'],31:['달결정','月結晶'],32:['달감전','月感電'],33:['달개화','月開花'],34:['달결정','月結晶'],
  35:['별확산','星拡散'],36:['별초전도','星電導'],37:['별확산','星拡散'],
}
// Some talents add damage to another party member's attack, so the source can be attributed to that member.
const sharedSources:Record<string,DamageSourceTranslation>={
  'Arcane Projection':['비밀 환영','ミステリウムの影'],'Arcane Projection: Unity':['비밀 환영 · 결합','ミステリウムの影 · 結合'],
  'stats-check':['능력치 확인','ステータス確認'],Hurt:['피격','被弾'],
}
const sourceModifiers:Record<string,DamageSourceTranslation>={
  pyro:['불 원소','炎元素'],hydro:['물 원소','水元素'],electro:['번개 원소','雷元素'],cryo:['얼음 원소','氷元素'],anemo:['바람 원소','風元素'],geo:['바위 원소','岩元素'],dendro:['풀 원소','草元素'],physical:['물리','物理'],
  'lunar-charged':['달감전','月感電'],'lunar-bloom':['달개화','月開花'],'lunar-crystallize':['달결정','月結晶'],'stellar-conduct':['별초전도','星電導'],'stellar swirl':['별확산','星拡散'],'stellar-swirl':['별확산','星拡散'],
  'self damage':['자해 피해','自傷ダメージ'],aoe:['범위 피해','範囲ダメージ'],'low hp':['낮은 HP','低HP時'],'follow-up strike':['후속 타격','追撃'],'hurricane arrow':['폭풍의 화살','ハリケーンの矢'],
  press:['짧은 터치','一回押し'],tap:['짧은 터치','一回押し'],hold:['홀드','長押し'],initial:['첫 타격','初撃'],final:['마지막 타격','最終攻撃'],tick:['지속 피해','継続ダメージ'],dot:['지속 피해','継続ダメージ'],
  normal:['일반 공격','通常攻撃'],'normal attack':['일반 공격','通常攻撃'],charge:['강공격','重撃'],'charged attack':['강공격','重撃'],skill:['원소 스킬','元素スキル'],burst:['원소폭발','元素爆発'],enhanced:['강화','強化'],
}
function modifierLabel(modifier:string,language:TranslationIndex):string|undefined {
  const key=modifier.toLowerCase().trim()
  if(Object.hasOwn(sourceModifiers,key))return sourceModifiers[key][language]
  const constellation=key.match(/^c([1-6])$/)
  if(constellation)return [`운명의 자리 ${constellation[1]}`,`命ノ星座${constellation[1]}`][language]
  const ascension=key.match(/^a([1-6])$/)
  if(ascension)return [`돌파 특성 ${ascension[1]}`,`突破天賦${ascension[1]}`][language]
  const level=key.match(/^level (\d+)$/)
  if(level)return [`${level[1]}단계`,`${level[1]}段階`][language]
  const momentum=key.match(/^(\d+) momentum$/)
  if(momentum)return [`파도 기세 ${momentum[1]}스택`,`ウェーブチャージ${momentum[1]}層`][language]
  const leaps=key.match(/^(\d+) leaps?$/)
  if(leaps)return [`도약 ${leaps[1]}회`,`跳躍${leaps[1]}回`][language]
}

function characterSourceLabel(name:string,profile:SkillNames|undefined,language:TranslationIndex):string|undefined {
  if(profile&&Object.hasOwn(profile.sources,name))return profile.sources[name]
  if(Object.hasOwn(sharedSources,name))return sharedSources[name][language]
  const suffix=name.match(/^(.+?)\s*\(([^()]+)\)$/)
  if(suffix){
    const base=characterSourceLabel(suffix[1],profile,language),modifier=modifierLabel(suffix[2],language)
    if(base&&modifier)return `${base} · ${modifier}`
  }
  const normal=name.match(/^(Normal|Charge|Normal Attack|Charged Attack)(?:\s+(\d+))?$/i)
  if(normal){
    const attack=normal[1].toLowerCase().startsWith('normal')?damageTypeLabels[1][language]:damageTypeLabels[2][language]
    const hit=Number(normal[2])+1
    return normal[2]===undefined?attack:[`${attack} ${hit}타`,`${attack}${hit}段目`][language]
  }
  const numbered=name.match(/^(.+?)\s+(\d+)$/)
  if(numbered){
    const base=characterSourceLabel(numbered[1],profile,language)
    if(base)return `${base} · ${numbered[2]}`
  }
}

export function localizeCharacterDamageSource(source:SourceDamage,tr:(...names:LocalizedText)=>string,characterKey?:string,characterId?:number):string {
  const {name,attackTag}=source
  const reaction=localizeDamageSource(name,tr)
  if(reaction!==name)return reaction
  const equipment=equipmentDamageSourceLabels(name)
  if(equipment)return tr(...equipment)
  const character=characterKey?.replace(/^(aether|lumine)/,'traveler')
  const key=character&&Object.hasOwn(profiles,character)?character:profilesById.get(characterId)
  const profile=key?profiles[key]:undefined,japaneseProfile=key?japaneseProfiles[key]:undefined
  const ko=characterSourceLabel(name.trim(),profile,0),ja=characterSourceLabel(name.trim(),japaneseProfile,1)
  const koreanText=/[가-힣]/.test(name)
  const japaneseText=/[\u3040-\u30ff\u3400-\u9fff]/.test(name)&&!koreanText
  const talent=attackTag===undefined?undefined:talentByAttackTag[attackTag]
  const damageType=attackTag===undefined?undefined:damageTypeLabels[attackTag]
  return tr(
    ko??(koreanText?name:undefined)??(talent?profile?.talents[talent]:undefined)??damageType?.[0]??'기타 피해원',
    name,
    ja??(japaneseText?name:undefined)??(talent?japaneseProfile?.talents[talent]:undefined)??damageType?.[1]??'その他のダメージ源',
  )
}
