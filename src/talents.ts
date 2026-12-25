import type { Character } from './data'
import type { LocalizedText } from './localization'

export type TalentLevels = NonNullable<Character['talents']>

export const talentFields: {key: keyof TalentLevels; label: LocalizedText; abbreviation: string}[] = [
  {key: 'normalLevel', label: ['일반 공격', 'Normal attack', '通常攻撃'], abbreviation: 'N'},
  {key: 'skillLevel', label: ['원소 스킬', 'Elemental skill', '元素スキル'], abbreviation: 'E'},
  {key: 'burstLevel', label: ['원소폭발', 'Elemental burst', '元素爆発'], abbreviation: 'Q'},
]

export function initialTalentLevels(character: Character): TalentLevels {
  return character.talents ?? {normalLevel: 8, skillLevel: 8, burstLevel: 8}
}
