import type { Artifact, Character, Property, Snapshot } from './data'
import icons from './demoIcons.json'
import characterData from './demoCharacterStats.json'
import { setWeaponLevel } from './weaponStats'
import { artifactIcon, weaponIcon } from './equipmentIcons'
import { builtinNames } from './builtinNames'
import { characterProfiles } from './characterProfiles'

type Stat = readonly [id: number, value: number]
type Weapon = readonly [id: number, refine?: number]
type CharacterStats = {
  base: {hp:number;atk:number;def:number}
  ascension: {id:number;value:number}
  rarity: number
  element: string
  weaponClass: string
}
type Build = {
  id: number
  weapon: Weapon
  set: number
  mains: readonly [number, number, number]
  subs: readonly number[]
  passive?: Stat
}

const sacrificialSword: Weapon = [11403]
const favoniusSword: Weapon = [11401]
const sacrificialFragments: Weapon = [14403]
const theCatch: Weapon = [13415, 5]

// Representative equipment builds for the demo roster. Character base stats and
// ascension bonuses are calculated from genshin-db 5.2.18 (game data 7.3).
const characterStats:Record<number,CharacterStats>=characterData
const builds: Build[] = [
  {id:10000106,weapon:[12514],set:15038,mains:[6,40,22],subs:[20,22,6,28,23]},
  {id:10000089,weapon:[11513],set:15032,mains:[3,42,20],subs:[20,22,3,23,28]},
  {id:10000087,weapon:[14514],set:15031,mains:[3,42,20],subs:[20,22,3,23,28],passive:[3,16]},
  {id:10000047,weapon:favoniusSword,set:15002,mains:[28,28,28],subs:[28,23,20,6,3]},
  {id:10000073,weapon:sacrificialFragments,set:15025,mains:[28,28,22],subs:[28,20,22,23,6]},
  {id:10000052,weapon:[13509],set:15020,mains:[23,41,20],subs:[20,22,23,6,28]},
  {id:10000030,weapon:[13407],set:15017,mains:[3,3,3],subs:[3,20,23,2,22]},
  {id:10000016,weapon:[12502],set:15006,mains:[6,40,22],subs:[20,22,6,28,23],passive:[6,20]},
  {id:10000023,weapon:theCatch,set:15020,mains:[23,40,20],subs:[20,22,23,6,28]},
  {id:10000032,weapon:[11501],set:15007,mains:[23,3,26],subs:[23,3,20,2,6],passive:[6,20]},
  {id:10000025,weapon:sacrificialSword,set:15020,mains:[6,42,20],subs:[20,22,23,6,28]},
  {id:10000031,weapon:[15508],set:15032,mains:[6,41,20],subs:[20,22,6,28,23],passive:[3,16]},
  {id:10000015,weapon:favoniusSword,set:15020,mains:[6,46,22],subs:[20,22,23,6,28]},
  {id:10000043,weapon:sacrificialFragments,set:15002,mains:[28,28,28],subs:[28,23,20,6,3]},
]

const characterIcons: Record<number, string> = icons.characters
const artifactIcons: Record<number, Record<number, {id:number;icon:string}>> = icons.artifacts
const flatStats = new Set([2,4,5,8,28,2000,2001,2002])
const mainValues: Record<number, number> = {2:4780,5:311,3:46.6,6:46.6,9:58.3,30:58.3,20:31.1,22:62.2,23:51.8,26:35.9,28:187,40:46.6,41:46.6,42:46.6,43:46.6,44:46.6,45:46.6,46:46.6}
const subRolls: Record<number, number> = {2:269,3:5.25,5:17.51,6:5.25,8:20.83,9:6.56,20:3.5,22:6.99,23:5.83,28:20.98}
const setBonuses: Record<number, Stat> = {15002:[44,15],15006:[40,15],15017:[3,20],15020:[23,20],15025:[43,15]}

function property(id: number, value: number): Property {
  return {property_type:id,value:flatStats.has(id)?String(Math.round(value)):`${value.toFixed(1)}%`}
}

function artifactsFor(build: Build): Artifact[] {
  return [2,5,...build.mains].map((main, index)=>{
    const pos=index+1
    // A single off-set piece keeps the four-piece bonus active.
    const set=artifactIcons[build.set]?.[pos]?build.set:15020
    const piece=artifactIcons[set][pos]
    const choices=[...new Set([...build.subs,3,6,20,22,23,28,2,5])].filter(id=>id!==main).slice(0,4)
    const rolls=[3,1,1,0]
    return {...piece,icon:artifactIcon(set,pos),pos,set:{id:set},rarity:5,level:20,main:property(main,mainValues[main]),subs:choices.map((id,i)=>{
      const times=rolls[(i+index)%rolls.length]
      return {...property(id,subRolls[id]*(times+1)),times}
    })}
  })
}

function makeCharacter(build: Build): Character {
  const stats=characterStats[build.id]
  const [weaponId,refine=1]=build.weapon
  const weapon=setWeaponLevel({id:weaponId,rarity:Math.floor(weaponId/100)%10,level:90,affix_level:refine,icon:weaponIcon(weaponId)},90)
  const atk=Number.parseFloat(weapon.main?.value??'0')
  const artifacts=artifactsFor(build)
  const values=new Map<number,number>([[20,5],[22,50],[23,100]])
  const add=([key,value]:Stat)=>values.set(key,(values.get(key)??0)+value)
  add([stats.ascension.id,stats.ascension.value])
  if(weapon.sub)add([weapon.sub.property_type,Number.parseFloat(weapon.sub.value!)])
  if(build.passive)add(build.passive)
  if(setBonuses[build.set])add(setBonuses[build.set])
  for(const artifact of artifacts) for(const p of [artifact.main!,...artifact.subs!])add([p.property_type,Number.parseFloat(p.value!)])
  const get=(key:number)=>values.get(key)??0
  const {hp,atk:baseAtk,def}=stats.base
  const total=(base:number,percent:number,flat:number)=>base*(1+get(percent)/100)+get(flat)
  return {
    id:build.id,rarity:stats.rarity,element:stats.element,icon:characterIcons[build.id],level:90,
    actived_constellation_num:0,talents:{normalLevel:1,skillLevel:1,burstLevel:1},
    weapon,
    artifacts,
    stats:{
      base_properties:[{...property(2000,total(hp,3,2)),base:String(hp)},{...property(2001,total(baseAtk+atk,6,5)),base:String(baseAtk+atk)},{...property(2002,total(def,9,8)),base:String(def)},property(28,get(28))],
      extra_properties:[20,22,23,26].map(key=>property(key,get(key))),
      element_properties:[30,40,41,42,43,44,45,46].map(key=>property(key,get(key))),
    },
  }
}

// Additional sample builds use the character's actual weapon class and the
// built-in artifact priorities to select representative equipment.
const elementStats:Record<string,number>={Pyro:40,Electro:41,Hydro:42,Dendro:43,Anemo:44,Geo:45,Cryo:46}
const sampleWeapons:Record<string,Weapon>={
  WEAPON_SWORD_ONE_HAND:favoniusSword,
  WEAPON_CLAYMORE:[12401],
  WEAPON_POLE:[13407],
  WEAPON_CATALYST:sacrificialFragments,
  WEAPON_BOW:[15401],
}
function additionalBuild(id:number):Build {
  const {element,weaponClass}=characterStats[id]
  const profile=characterProfiles[id]??characterProfiles[`traveler:${element}`]
  const mains:[number,number,number]=[profile?.main[0][0][0]??6,profile?.main[1][0][0]??elementStats[element],profile?.main[2][0][0]??20]
  return {id,weapon:sampleWeapons[weaponClass],set:15020,mains,subs:profile?.subs.flat()??[20,22,6,23,28]}
}
const existingIds=new Set(builds.map(build=>build.id))
const characters=[...builds,...Object.keys(builtinNames.characters).map(Number).filter(id=>!existingIds.has(id)).map(additionalBuild)].map(makeCharacter)
export const demoSnapshot: Snapshot = {
  version:2,exportedAt:'2026-01-01T00:00:00.000Z',
  report:{owned:characters.length,received:characters.length,missing:[],issues:[]},characters,
}
