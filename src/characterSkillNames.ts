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

export function localizeCharacterDamageSource(source:SourceDamage,tr:(...names:LocalizedText)=>string,characterKey?:string,characterId?:number):string {
  const {name,attackTag}=source
  const reaction=localizeDamageSource(name,tr)
  if(reaction!==name)return reaction
  const equipment=koreanEquipmentDamageSource(name)
  if(equipment)return tr(equipment,name,name)
  const key=characterKey?.replace(/^(aether|lumine)/,'traveler')
  const profile=(key?profiles[key]:undefined)??profilesById.get(characterId)
  if(!profile)return name
  const known=Object.hasOwn(profile.sources,name)?profile.sources[name]:undefined
  if(known)return tr(known,name,name)
  const talent=attackTag===undefined?undefined:profile.talents[talentByAttackTag[attackTag]]
  return talent?tr(talent,name,name):name
}
