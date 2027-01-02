import type {Character,Property} from './data'
import data from './weaponStats.json'
import supplementalData from './supplementalWeaponStats.json'

type Weapon=NonNullable<Character['weapon']>
const caps=[20,40,50,60,70,80,90]
const weapons:Record<number,number[]>=data.weapons
// The two 7.3 signature weapons are not yet in the bundled gcsim catalog.
// Their growth curves come from genshin-db 5.2.18.
const supplemental:Record<number,{secondaryId:number;attacks:number[][];secondaries:number[][]}>=supplementalData

export const maxWeaponLevel=(rarity:number)=>rarity<3?70:90
export const maxWeaponRefinement=(rarity:number)=>rarity<3?1:5

function propertiesAtLevel(id:number,level:number,promote:number):Pick<Weapon,'main'|'sub'> {
  const entry=weapons[id]
  const extra=supplemental[id]
  if(!entry&&!extra)return {main:null,sub:null}
  const [attackIndex,engineSecondaryId,secondaryIndex]=entry??[]
  const index=level-(promote===0?1:caps[promote-1])
  const attack=(extra?.attacks??data.attacks[attackIndex])?.[promote]?.[index]
  if(attack===undefined)return {main:null,sub:null}
  const secondaryId=extra?.secondaryId??engineSecondaryId
  const secondary=(extra?.secondaries??data.secondaries[secondaryIndex])?.[promote]?.[index]
  const main:Property={property_type:4,value:String(attack)}
  const sub:Property|null=secondary===undefined?null:{property_type:secondaryId,value:secondaryId===28?String(secondary):`${secondary.toFixed(1)}%`}
  return {main,sub}
}

export function setWeaponLevel(weapon:Weapon,requested:number,known:Weapon[]=[]):Weapon {
  if(!Number.isFinite(requested))return weapon
  const level=Math.min(maxWeaponLevel(weapon.rarity),Math.max(1,Math.round(requested)))
  if(level===weapon.level&&weapon.main)return weapon
  const reference=known.find(item=>item.id===weapon.id&&item.level===level&&item.main)
  // Level-only edits use the minimum ascension required for that level, unless
  // a synced weapon provides the exact ascension and properties for it.
  const minimum=caps.findIndex(cap=>cap>=level)
  const maximum=caps.indexOf(maxWeaponLevel(weapon.rarity))
  const inferred=reference&&caps[minimum]===level?Math.min(minimum+1,maximum):minimum
  const promote=Math.min(maximum,Math.max(minimum,reference?.promote_level??(level===weapon.level?weapon.promote_level:undefined)??inferred))
  const properties=reference?{main:reference.main,sub:reference.sub}:propertiesAtLevel(weapon.id,level,promote)
  return {...weapon,level,promote_level:promote,...properties}
}

export function setWeaponRefinement(weapon:Weapon,requested:number):Weapon {
  if(!Number.isFinite(requested))return weapon
  return {...weapon,affix_level:Math.min(maxWeaponRefinement(weapon.rarity),Math.max(1,Math.round(requested)))}
}
