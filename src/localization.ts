import { z } from 'zod'
import type { Snapshot, Property } from './data'
import { builtinNames } from './builtinNames'
import { builtinArtifactNames,builtinSetNames } from './builtinArtifactNames'

export type Language = 'ko' | 'en'
const dictionary=z.record(z.string().regex(/^\d+$/),z.string().min(1).max(300))
const entry=z.object({characters:dictionary,weapons:dictionary,artifacts:dictionary,sets:dictionary,properties:dictionary})
export const catalogSchema=z.object({ko:entry.optional(),en:entry.optional()})
export type Catalogs=z.infer<typeof catalogSchema>
export type CatalogGroup=keyof z.infer<typeof entry>
const groups:CatalogGroup[]=['characters','weapons','artifacts','sets','properties']
const languages:Language[]=['ko','en']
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
    const lang=/[가-힣]/.test(name)?'ko':'en'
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
const propertyNames:Record<number,[string,string]>={
  1:['기초 HP','Base HP'],2:['HP','HP'],3:['HP','HP'],4:['기초 공격력','Base ATK'],5:['공격력','ATK'],6:['공격력','ATK'],7:['기초 방어력','Base DEF'],8:['방어력','DEF'],9:['방어력','DEF'],20:['치명타 확률','CRIT Rate'],22:['치명타 피해','CRIT DMG'],23:['원소 충전 효율','Energy Recharge'],26:['치유 보너스','Healing Bonus'],27:['받는 치유 보너스','Incoming Healing Bonus'],28:['원소 마스터리','Elemental Mastery'],29:['물리 내성','Physical RES'],30:['물리 피해 보너스','Physical DMG Bonus'],40:['불 원소 피해 보너스','Pyro DMG Bonus'],41:['번개 원소 피해 보너스','Electro DMG Bonus'],42:['물 원소 피해 보너스','Hydro DMG Bonus'],43:['풀 원소 피해 보너스','Dendro DMG Bonus'],44:['바람 원소 피해 보너스','Anemo DMG Bonus'],45:['바위 원소 피해 보너스','Geo DMG Bonus'],46:['얼음 원소 피해 보너스','Cryo DMG Bonus'],50:['불 원소 내성','Pyro RES'],51:['번개 원소 내성','Electro RES'],52:['물 원소 내성','Hydro RES'],53:['풀 원소 내성','Dendro RES'],54:['바람 원소 내성','Anemo RES'],55:['바위 원소 내성','Geo RES'],56:['얼음 원소 내성','Cryo RES'],80:['스킬 재사용 대기시간 감소','CD Reduction'],81:['보호막 강화','Shield Strength'],2000:['HP 최대치','Max HP'],2001:['공격력','ATK'],2002:['방어력','DEF'],999999:['스태미나 최대치','Max Stamina'],
}
const dictionaries:Record<CatalogGroup,Record<number,[string,string]>>={...builtinNames,artifacts:builtinArtifactNames,sets:builtinSetNames,properties:propertyNames}
function localizedName(catalogs:Catalogs,lang:Language,group:CatalogGroup,id:number):string|undefined {
  const index=lang==='ko'?0:1
  const builtin=dictionaries[group][id]?.[index]
  return catalogs[lang]?.[group][id] ?? builtin
}
export function hasLocalizedLabel(catalogs:Catalogs,lang:Language,group:CatalogGroup,id:number|undefined):boolean {
  return id===undefined || Boolean(localizedName(catalogs,lang,group,id))
}
export function label(catalogs:Catalogs,lang:Language,group:CatalogGroup,id:number|undefined):string {
  if(id===undefined) return '—'
  return localizedName(catalogs,lang,group,id) ?? localizedName(catalogs,lang==='ko'?'en':'ko',group,id) ?? `#${id}`
}
export const elementNames:Record<string,[string,string]>={Pyro:['불','Pyro'],Hydro:['물','Hydro'],Electro:['번개','Electro'],Cryo:['얼음','Cryo'],Anemo:['바람','Anemo'],Geo:['바위','Geo'],Dendro:['풀','Dendro']}
export const slotNames:[string,string][]=[['생명의 꽃','Flower of Life'],['죽음의 깃털','Plume of Death'],['시간의 모래','Sands of Eon'],['공간의 성배','Goblet of Eonothem'],['이성의 왕관','Circlet of Logos']]
export function initialLanguage():Language { return localStorage.getItem('viewer-language')==='ko'?'ko':localStorage.getItem('viewer-language')==='en'?'en':navigator.language.startsWith('ko')?'ko':'en' }
