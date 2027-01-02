import type { Artifact, Character, Property, Snapshot } from './data'
import icons from './demoIcons.json'
import catalog from './gcsimCatalog.json'
import { builtinNames } from './builtinNames'
import { characterProfiles } from './characterProfiles'

type Stat = readonly [id: number, value: number]
type Weapon = readonly [id: number, rarity: number, atk: number, sub: Stat, refine?: number]
type Build = {
  id: number
  rarity: number
  element: string
  base: readonly [hp: number, atk: number, def: number]
  ascension: Stat
  weapon: Weapon
  set: number
  mains: readonly [number, number, number]
  subs: readonly number[]
  passive?: Stat
}

const sacrificialSword: Weapon = [11403, 4, 454, [23, 61.3]]
const favoniusSword: Weapon = [11401, 4, 454, [23, 61.3]]
const sacrificialFragments: Weapon = [14403, 4, 454, [28, 221]]
const theCatch: Weapon = [13415, 4, 510, [23, 45.9], 5]

// Representative level-90 builds. Base stats are rounded, and equipment rolls
// are synthetic. Combat calculations use the original pieces in gcsim.
const builds: Build[] = [
  {id:10000106,rarity:5,element:'Pyro',base:[12552,359,792],ascension:[22,38.4],weapon:[12514,5,741,[20,11]],set:15038,mains:[6,40,22],subs:[20,22,6,28,23]},
  {id:10000089,rarity:5,element:'Hydro',base:[15307,244,696],ascension:[20,19.2],weapon:[11513,5,542,[22,88.2]],set:15032,mains:[3,42,20],subs:[20,22,3,23,28]},
  {id:10000087,rarity:5,element:'Hydro',base:[14695,208,576],ascension:[22,38.4],weapon:[14514,5,542,[22,88.2]],set:15031,mains:[3,42,20],subs:[20,22,3,23,28],passive:[3,16]},
  {id:10000047,rarity:5,element:'Anemo',base:[13348,297,807],ascension:[28,115],weapon:favoniusSword,set:15002,mains:[28,28,28],subs:[28,23,20,6,3]},
  {id:10000073,rarity:5,element:'Dendro',base:[10360,299,630],ascension:[28,115],weapon:sacrificialFragments,set:15025,mains:[28,28,22],subs:[28,20,22,23,6]},
  {id:10000052,rarity:5,element:'Electro',base:[12907,337,789],ascension:[23,32],weapon:[13509,5,608,[23,55.1]],set:15020,mains:[23,41,20],subs:[20,22,23,6,28]},
  {id:10000030,rarity:5,element:'Geo',base:[14695,251,738],ascension:[45,28.8],weapon:[13407,4,565,[23,30.6]],set:15017,mains:[3,3,3],subs:[3,20,23,2,22]},
  {id:10000016,rarity:5,element:'Pyro',base:[12981,335,784],ascension:[20,19.2],weapon:[12502,5,608,[6,49.6]],set:15006,mains:[6,40,22],subs:[20,22,6,28,23],passive:[6,20]},
  {id:10000023,rarity:4,element:'Pyro',base:[10875,225,669],ascension:[28,96],weapon:theCatch,set:15020,mains:[23,40,20],subs:[20,22,23,6,28]},
  {id:10000032,rarity:4,element:'Pyro',base:[12397,191,771],ascension:[23,26.7],weapon:[11501,5,674,[30,41.3]],set:15007,mains:[23,3,26],subs:[23,3,20,2,6],passive:[6,20]},
  {id:10000025,rarity:4,element:'Hydro',base:[10222,202,758],ascension:[6,24],weapon:sacrificialSword,set:15020,mains:[6,42,20],subs:[20,22,23,6,28]},
  {id:10000031,rarity:4,element:'Electro',base:[9189,244,594],ascension:[6,24],weapon:[15508,5,542,[22,88.2]],set:15032,mains:[6,41,20],subs:[20,22,6,28,23],passive:[3,16]},
  {id:10000015,rarity:4,element:'Cryo',base:[11636,223,792],ascension:[23,26.7],weapon:favoniusSword,set:15020,mains:[6,46,22],subs:[20,22,23,6,28]},
  {id:10000043,rarity:4,element:'Anemo',base:[9244,170,703],ascension:[44,24],weapon:sacrificialFragments,set:15002,mains:[28,28,28],subs:[28,23,20,6,3]},
]

const characterIcons: Record<number, string> = icons.characters
const weaponIcons: Record<number, string> = icons.weapons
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
    return {...piece,pos,set:{id:set},rarity:5,level:20,main:property(main,mainValues[main]),subs:choices.map((id,i)=>{
      const times=rolls[(i+index)%rolls.length]
      return {...property(id,subRolls[id]*(times+1)),times}
    })}
  })
}

function makeCharacter(build: Build): Character {
  const [id,rarity,atk,sub,refine=1]=build.weapon
  const artifacts=artifactsFor(build)
  const values=new Map<number,number>([[20,5],[22,50],[23,100]])
  const add=([key,value]:Stat)=>values.set(key,(values.get(key)??0)+value)
  add(build.ascension)
  add(sub)
  if(build.passive)add(build.passive)
  if(setBonuses[build.set])add(setBonuses[build.set])
  for(const artifact of artifacts) for(const p of [artifact.main!,...artifact.subs!])add([p.property_type,Number.parseFloat(p.value!)])
  const get=(key:number)=>values.get(key)??0
  const [hp,baseAtk,def]=build.base
  const total=(base:number,percent:number,flat:number)=>base*(1+get(percent)/100)+get(flat)
  return {
    id:build.id,rarity:build.rarity,element:build.element,icon:characterIcons[build.id],level:90,
    actived_constellation_num:0,talents:{normalLevel:1,skillLevel:1,burstLevel:1},
    weapon:{id,rarity,level:90,promote_level:6,affix_level:refine,icon:weaponIcons[id],main:property(4,atk),sub:property(...sub)},
    artifacts,
    stats:{
      base_properties:[{...property(2000,total(hp,3,2)),base:String(hp)},{...property(2001,total(baseAtk+atk,6,5)),base:String(baseAtk+atk)},{...property(2002,total(def,9,8)),base:String(def)},property(28,get(28))],
      extra_properties:[20,22,23,26].map(key=>property(key,get(key))),
      element_properties:[30,40,41,42,43,44,45,46].map(key=>property(key,get(key))),
    },
  }
}

// Additional sample builds use the local combat catalog and build priorities.
// Their displayed base stats are illustrative; gcsim uses its own character data.
const catalogElements:Record<string,string>={Wind:'Anemo',Ice:'Cryo',Grass:'Dendro',Electric:'Electro',Rock:'Geo',Water:'Hydro',Fire:'Pyro'}
const elementStats:Record<string,number>={Pyro:40,Electro:41,Hydro:42,Dendro:43,Anemo:44,Geo:45,Cryo:46}
const sampleWeapons:Record<string,Weapon>={
  WEAPON_SWORD_ONE_HAND:favoniusSword,
  WEAPON_CLAYMORE:[12401,4,454,[23,61.3]],
  WEAPON_POLE:[13407,4,565,[23,30.6]],
  WEAPON_CATALYST:sacrificialFragments,
  WEAPON_BOW:[15401,4,454,[23,61.3]],
}
const supplemental:Record<number,[string,string]>={
  10000117:['Cryo','WEAPON_SWORD_ONE_HAND'],10000118:['Cryo','WEAPON_SWORD_ONE_HAND'],
  10000122:['Dendro','WEAPON_CATALYST'],10000129:['Cryo','WEAPON_POLE'],
  10000136:['Dendro','WEAPON_CATALYST'],10000137:['Electro','WEAPON_SWORD_ONE_HAND'],
  10000143:['Anemo','WEAPON_SWORD_ONE_HAND'],10000147:['Pyro','WEAPON_CLAYMORE'],
}
const fourStars=new Set([10000006,10000014,10000015,10000020,10000021,10000023,10000024,10000025,10000027,10000031,10000032,10000034,10000036,10000039,10000043,10000044,10000045,10000048,10000050,10000053,10000055,10000056,10000059,10000061,10000064,10000065,10000067,10000068,10000072,10000074,10000076,10000077,10000080,10000081,10000083,10000085,10000088,10000090,10000092,10000097,10000100,10000105,10000108,10000110,10000113,10000115,10000121,10000124,10000127,10000132,10000137,10000147,10000148])
function additionalBuild(id:number):Build {
  const combat=catalog.character.find(c=>c.id===id&&(id!==10000007||c.element==='Ice'))
  const [element,weaponClass]=supplemental[id]??[catalogElements[combat?.element??'Wind'],combat?.weaponClass??'WEAPON_SWORD_ONE_HAND']
  const rarity=fourStars.has(id)?4:5
  const profile=characterProfiles[id]??characterProfiles[`traveler:${element}`]
  const mains:[number,number,number]=[profile?.main[0][0][0]??6,profile?.main[1][0][0]??elementStats[element],profile?.main[2][0][0]??20]
  return {id,rarity,element,base:rarity===5?[12500,290,750]:[10500,220,650],ascension:[6,0],weapon:sampleWeapons[weaponClass],set:15020,mains,subs:profile?.subs.flat()??[20,22,6,23,28]}
}
const existingIds=new Set(builds.map(build=>build.id))
const characters=[...builds,...Object.keys(builtinNames.characters).map(Number).filter(id=>!existingIds.has(id)).map(additionalBuild)].map(makeCharacter)
export const demoSnapshot: Snapshot = {
  version:2,exportedAt:'2026-01-01T00:00:00.000Z',
  report:{owned:characters.length,received:characters.length,missing:[],issues:[]},characters,
}
