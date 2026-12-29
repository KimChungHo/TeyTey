import { z } from 'zod'
import type { Snapshot, Property } from './data'
import { builtinNames } from './builtinNames'
import { builtinArtifactNames,builtinSetNames } from './builtinArtifactNames'

export type Language = 'ko' | 'en' | 'ja'
export type LocalizedText = [string,string,string]
const reactionLabels:Record<string,LocalizedText>={
  vaporize:['증발','Vaporize','蒸発'],melt:['융해','Melt','溶解'],overload:['과부하','Overloaded','過負荷'],overloaded:['과부하','Overloaded','過負荷'],
  superconduct:['초전도','Superconduct','超電導'],electrocharged:['감전','Electro-Charged','感電'],
  freeze:['빙결','Frozen','凍結'],frozen:['빙결','Frozen','凍結'],shatter:['쇄빙','Shatter','氷砕き'],burning:['연소','Burning','燃焼'],
  bloom:['개화','Bloom','開花'],hyperbloom:['만개','Hyperbloom','超開花'],burgeon:['발화','Burgeon','烈開花'],quicken:['활성','Quicken','原激化'],
  aggravate:['촉진','Aggravate','超激化'],spread:['발산','Spread','草激化'],swirl:['확산','Swirl','拡散'],crystallize:['결정','Crystallize','結晶'],
  swirlpyro:['불 확산','Pyro Swirl','炎拡散'],swirlhydro:['물 확산','Hydro Swirl','水拡散'],swirlelectro:['번개 확산','Electro Swirl','雷拡散'],swirlcryo:['얼음 확산','Cryo Swirl','氷拡散'],
  crystallizepyro:['불 결정','Pyro Crystallize','炎結晶'],crystallizehydro:['물 결정','Hydro Crystallize','水結晶'],crystallizeelectro:['번개 결정','Electro Crystallize','雷結晶'],crystallizecryo:['얼음 결정','Cryo Crystallize','氷結晶'],
  lunarcharged:['달감전','Lunar-Charged','月感電'],
  lunarbloom:['달개화','Lunar-Bloom','月開花'],
  lunarcrystallize:['달결정','Lunar-Crystallize','月結晶'],
  stellarconduct:['별초전도','Stellar-Conduct','星超電導'],
  stellarswirl:['별확산','Stellar Swirl','星拡散'],
  stellarswirldetonation:['별확산 폭발','Stellar Swirl Detonation','星拡散爆発'],
  freezebroken:['빙결 해제','Freeze Broken','凍結解除'],
  freezeextend:['빙결 연장','Freeze Extend','凍結延長'],
  bountifulcore:['풍요의 핵','Bountiful Core','豊穣の核'],
  bloombountifulcore:['풍요의 핵','Bountiful Core','豊穣の核'],
}
const reactionModifiers:Record<string,LocalizedText>={
  aoe:['범위 피해','AoE','範囲ダメージ'],
  'self damage':['자해 피해','Self damage','自傷ダメージ'],
  'mizuki c1':['미즈키 1돌','Mizuki C1','瑞希1凸'],
}
function reactionLabel(name:string):LocalizedText|undefined {
  const key=name.toLowerCase().replace(/[\s_()-]/g,'').replace(/^(pyro|hydro|electro|cryo)(swirl|crystallize)$/,'$2$1')
  if(Object.hasOwn(reactionLabels,key))return reactionLabels[key]
  const match=name.match(/^(.+?)\s*\((aoe|self damage|mizuki c1)\)$/i)
  if(!match)return undefined
  const base=reactionLabel(match[1]),modifier=reactionModifiers[match[2].toLowerCase()]
  if(base&&modifier)return [`${base[0]} · ${modifier[0]}`,name,`${base[2]} · ${modifier[2]}`]
}
export function localizeDamageSource(name:string,tr:(...names:LocalizedText)=>string):string {
  const labels=reactionLabel(name)
  return labels?tr(...labels):name
}
export const localeIndex:Record<Language,0|1|2>={ko:0,en:1,ja:2}
const dictionary=z.record(z.string().regex(/^\d+$/),z.string().min(1).max(300))
const entry=z.object({characters:dictionary,weapons:dictionary,artifacts:dictionary,sets:dictionary,properties:dictionary})
export const catalogSchema=z.object({ko:entry.optional(),en:entry.optional(),ja:entry.optional()})
export type Catalogs=z.infer<typeof catalogSchema>
export type CatalogGroup=keyof z.infer<typeof entry>
const groups:CatalogGroup[]=['characters','weapons','artifacts','sets','properties']
const languages:Language[]=['ko','en','ja']
const empty=():z.infer<typeof entry>=>({characters:{},weapons:{},artifacts:{},sets:{},properties:{}})
export function mergeCatalogs(...sources:Catalogs[]):Catalogs {
  const result:Catalogs={}
  for(const source of sources) for(const lang of languages) {
    const incoming=source[lang]
    if(!incoming) continue
    const target=result[lang] ??= empty()
    for(const group of groups) Object.assign(target[group],incoming[group])
  }
  return result
}
export function legacyCatalogs(data:Snapshot):Catalogs {
  const result:Catalogs={}
  const add=(group:CatalogGroup,id:number|undefined,name:string|null|undefined)=>{
    if(id===undefined||!name) return
    const lang:Language=/[가-힣]/.test(name)?'ko':/[ぁ-ゖァ-ヺ一-龯]/.test(name)?'ja':'en'
    const catalog=result[lang] ??= empty()
    catalog[group][id]=name
  }
  const prop=(p:Property|null|undefined)=>{if(p) add('properties',p.property_type,p.name)}
  for(const c of data.characters){
    add('characters',c.id,c.name)
    add('weapons',c.weapon?.id,c.weapon?.name)
    prop(c.weapon?.main);prop(c.weapon?.sub)
    for(const list of Object.values(c.stats)) for(const p of list??[]) prop(p)
    for(const a of c.artifacts??[]){
      add('artifacts',a.id,a.name);add('sets',a.set.id,a.set.name)
      prop(a.main);for(const p of a.subs??[]) prop(p)
    }
  }
  return result
}
// Stat names are stable game-property identifiers and work even before a catalog is imported.
const propertyNames:Record<number,LocalizedText>={
  1:['기초 HP','Base HP','基礎HP'],2:['HP','HP','HP'],3:['HP','HP','HP'],4:['기초 공격력','Base ATK','基礎攻撃力'],5:['공격력','ATK','攻撃力'],6:['공격력','ATK','攻撃力'],7:['기초 방어력','Base DEF','基礎防御力'],8:['방어력','DEF','防御力'],9:['방어력','DEF','防御力'],20:['치명타 확률','CRIT Rate','会心率'],22:['치명타 피해','CRIT DMG','会心ダメージ'],23:['원소 충전 효율','Energy Recharge','元素チャージ効率'],26:['치유 보너스','Healing Bonus','与える治療効果'],27:['받는 치유 보너스','Incoming Healing Bonus','受ける治療効果'],28:['원소 마스터리','Elemental Mastery','元素熟知'],29:['물리 내성','Physical RES','物理耐性'],30:['물리 피해 보너스','Physical DMG Bonus','物理ダメージバフ'],40:['불 원소 피해 보너스','Pyro DMG Bonus','炎元素ダメージバフ'],41:['번개 원소 피해 보너스','Electro DMG Bonus','雷元素ダメージバフ'],42:['물 원소 피해 보너스','Hydro DMG Bonus','水元素ダメージバフ'],43:['풀 원소 피해 보너스','Dendro DMG Bonus','草元素ダメージバフ'],44:['바람 원소 피해 보너스','Anemo DMG Bonus','風元素ダメージバフ'],45:['바위 원소 피해 보너스','Geo DMG Bonus','岩元素ダメージバフ'],46:['얼음 원소 피해 보너스','Cryo DMG Bonus','氷元素ダメージバフ'],50:['불 원소 내성','Pyro RES','炎元素耐性'],51:['번개 원소 내성','Electro RES','雷元素耐性'],52:['물 원소 내성','Hydro RES','水元素耐性'],53:['풀 원소 내성','Dendro RES','草元素耐性'],54:['바람 원소 내성','Anemo RES','風元素耐性'],55:['바위 원소 내성','Geo RES','岩元素耐性'],56:['얼음 원소 내성','Cryo RES','氷元素耐性'],80:['스킬 재사용 대기시간 감소','CD Reduction','クールタイム短縮'],81:['보호막 강화','Shield Strength','シールド強化'],2000:['HP 최대치','Max HP','HP上限'],2001:['공격력','ATK','攻撃力'],2002:['방어력','DEF','防御力'],999999:['스태미나 최대치','Max Stamina','スタミナ上限'],
}
const dictionaries:Record<CatalogGroup,Record<number,LocalizedText>>={...builtinNames,artifacts:builtinArtifactNames,sets:builtinSetNames,properties:propertyNames}
function localizedName(catalogs:Catalogs,lang:Language,group:CatalogGroup,id:number):string|undefined {
  const index=localeIndex[lang]
  const builtin=dictionaries[group][id]?.[index]
  return catalogs[lang]?.[group][id] ?? builtin
}
export function hasLocalizedLabel(catalogs:Catalogs,lang:Language,group:CatalogGroup,id:number|undefined):boolean {
  return id===undefined || Boolean(localizedName(catalogs,lang,group,id))
}
export function label(catalogs:Catalogs,lang:Language,group:CatalogGroup,id:number|undefined):string {
  if(id===undefined) return '—'
  return localizedName(catalogs,lang,group,id) ?? languages.filter(other=>other!==lang).map(other=>localizedName(catalogs,other,group,id)).find(Boolean) ?? `#${id}`
}
export const elementNames:Record<string,LocalizedText>={Pyro:['불','Pyro','炎'],Hydro:['물','Hydro','水'],Electro:['번개','Electro','雷'],Cryo:['얼음','Cryo','氷'],Anemo:['바람','Anemo','風'],Geo:['바위','Geo','岩'],Dendro:['풀','Dendro','草']}
export const slotNames:LocalizedText[]=[['생명의 꽃','Flower of Life','生の花'],['죽음의 깃털','Plume of Death','死の羽'],['시간의 모래','Sands of Eon','時の砂'],['공간의 성배','Goblet of Eonothem','空の杯'],['이성의 왕관','Circlet of Logos','理の冠']]
export function resolveLanguage(preference:string|null,browserLanguage:string):Language {
  if(preference==='ko'||preference==='en'||preference==='ja') return preference
  const browser=browserLanguage.split('-')[0].toLowerCase()
  return browser==='ko'||browser==='ja'?browser:'en'
}
export function initialLanguage():Language { return resolveLanguage(localStorage.getItem('viewer-language'),navigator.language) }
