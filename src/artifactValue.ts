import type { Artifact, Character, Property } from './data'
import { characterProfiles } from './characterProfiles'
import { label, localeIndex, type LocalizedText, type Catalogs, type Language } from './localization'

// Points per maximum 5-star enhancement roll, before character weighting.
const options: Record<number, { key: string; max: number }> = {
  2: { key:'hp_flat', max:299 },
  3: { key:'hp_percent', max:5.83 },
  5: { key:'atk_flat', max:19.45 },
  6: { key:'atk_percent', max:5.83 },
  8: { key:'def_flat', max:23.15 },
  9: { key:'def_percent', max:7.29 },
  20:{ key:'crit_rate', max:3.89 },
  22:{ key:'crit_dmg', max:7.77 },
  23:{ key:'er', max:6.48 },
  28:{ key:'em', max:23.31 },
}

type Profile = { label: string; weights: Record<string, number> }

export function valueProfile(character: Pick<Character,'id' | 'element'>, catalogs:Catalogs, language:Language='ko'): Profile {
  const name=label(catalogs,'ko','characters',character.id)
  const key = name === '여행자' ? '여행자:' + character.element : name
  const profile = characterProfiles[key] ?? {
    label: name,
    stats: ['crit_rate','crit_dmg','atk_percent','er'],
  }
  const stats = [...new Set(profile.stats)]
  const weights: Record<string, number> = {}
  const rankWeight = (index:number) => index < 2 ? 1 : index < 4 ? 0.8 : 0.6
  stats.forEach((stat,index) => { weights[stat] = rankWeight(index) })
  if (weights.crit_rate && weights.crit_dmg) {
    weights.crit_rate = weights.crit_dmg = Math.max(weights.crit_rate, weights.crit_dmg)
  }
  return {label:language==='ko'?profile.label:label(catalogs,language,'characters',character.id), weights}
}

export function propertyValue(property: Property, profile: Profile): number {
  const option = options[property.property_type]
  if (!option) return 0
  const value = Number.parseFloat(property.value ?? '')
  if (!Number.isFinite(value) || value < 0) return 0
  return value / option.max * (profile.weights[option.key] ?? 0) * 10
}

export function propertyWeight(property: Property, profile: Profile): number {
  return profile.weights[options[property.property_type]?.key] ?? 0
}

export function artifactValue(artifact: Artifact, profile: Profile): number {
  const total = (artifact.subs ?? []).reduce((sum, property) => sum + propertyValue(property, profile), 0)
  return Math.round(total * 10) / 10
}

export function totalArtifactValue(character: Character,catalogs:Catalogs): number {
  const profile = valueProfile(character,catalogs)
  return (character.artifacts ?? []).reduce((sum, artifact) => sum + artifactValue(artifact, profile), 0)
}

const weightLabels:Record<string,LocalizedText>={
  hp_flat:['HP 고정','Flat HP','HP実数'], hp_percent:['HP%','HP%','HP%'],
  atk_flat:['공격력 고정','Flat ATK','攻撃力実数'], atk_percent:['공격력%','ATK%','攻撃力%'],
  def_flat:['방어력 고정','Flat DEF','防御力実数'], def_percent:['방어력%','DEF%','防御力%'],
  crit_rate:['치명타 확률','CRIT Rate','会心率'], crit_dmg:['치명타 피해','CRIT DMG','会心ダメージ'],
  er:['원소 충전 효율','Energy Recharge','元素チャージ効率'], em:['원소 마스터리','Elemental Mastery','元素熟知'],
}
export function describeWeights(profile: Profile, language:Language): string {
  return Object.values(options)
    .filter(option => profile.weights[option.key])
    .map(option => weightLabels[option.key][localeIndex[language]] + ' ×' + profile.weights[option.key].toFixed(1))
    .join(' · ')
}
