import type { Artifact, Character, Property, Snapshot } from './data'
import icons from './demoIcons.json'
import characterData from './demoCharacterStats.json'
import buildData from './demoBuilds.json'
import { setWeaponLevel } from './weaponStats'
import { artifactIcon, weaponIcon } from './equipmentIcons'
import { builtinNames } from './builtinNames'
import { artifactTemplates } from './characterEdit'
import { getCharacterProfile } from './characterProfiles'

type Stat = readonly [id: number, value: number]
type CharacterStats = {
  base: {hp:number;atk:number;def:number}
  ascension: {id:number;value:number}
  rarity: number
  element: string
  weaponClass: string
}
type Build = {
  weaponId:number
  sets:readonly {id:number;count:number}[]
  main:readonly number[][]
  subs:readonly number[][]
  source:string
}

// One representative recommended build per character, with source URLs.
const characterStats:Record<number,CharacterStats>=characterData
const builds:Record<number,Build>=buildData
const characterIcons:Record<number,string>=icons.characters
const templatePieces=new Map(artifactTemplates.map(piece=>[`${piece.set.id}:${piece.pos}`,piece]))
const flatStats = new Set([2,4,5,8,28,2000,2001,2002])
const mainValues: Record<number, number> = {2:4780,5:311,3:46.6,6:46.6,9:58.3,30:58.3,20:31.1,22:62.2,23:51.8,26:35.9,28:187,40:46.6,41:46.6,42:46.6,43:46.6,44:46.6,45:46.6,46:46.6}
const subRolls: Record<number, number> = {2:269,3:5.25,5:17.51,6:5.25,8:20.83,9:6.56,20:3.5,22:6.99,23:5.83,28:20.98}
const fourStarMainValues:Record<number,number>={2:3571,5:232,3:34.8,6:34.8,9:43.5,20:23.2,22:46.4,23:38.7,26:26.8,28:139,30:43.5,40:34.8,41:34.8,42:34.8,43:34.8,44:34.8,45:34.8,46:34.8}
// Unconditional two-piece bonuses that contribute directly to the displayed stats.
const setBonuses:Record<number,Stat>={
  10009:[23,20],14001:[46,15],14004:[26,15],15001:[6,18],15002:[44,15],15003:[28,80],15005:[41,15],15006:[40,15],15008:[30,25],
  15014:[45,15],15016:[42,15],15017:[3,20],15018:[30,25],15019:[6,18],15020:[23,20],15021:[9,30],15022:[26,15],15023:[6,18],15024:[6,18],15025:[43,15],15026:[28,80],15027:[44,15],15028:[28,80],15029:[42,15],15030:[3,20],15033:[26,15],15034:[6,18],15035:[6,18],15036:[6,18],15040:[46,15],15041:[28,80],15042:[23,20],15043:[28,80],15044:[6,18],15045:[23,20],15046:[6,18],15047:[6,18],15048:[6,18],15049:[6,18],15050:[23,20],
}
// Permanent flat or percentage weapon effects included in sample panel stats.
const weaponBonuses:Record<number,Stat>={11501:[6,20],11505:[3,20],11511:[3,20],11514:[9,20],11515:[22,20],12502:[6,20],12510:[9,28],12517:[6,16],13501:[3,20],14513:[6,16],14514:[3,16],15508:[3,16]}

function property(id: number, value: number): Property {
  return {property_type:id,value:flatStats.has(id)?String(Math.round(value)):`${value.toFixed(1)}%`}
}

function artifactsFor(build:Build,weapon:NonNullable<Character['weapon']>,stats:CharacterStats):Artifact[] {
  const setIds=build.sets.flatMap(set=>Array<number>(set.count).fill(set.id))
  // The fifth piece can be any set; give it a different set to preserve the recommended bonuses.
  setIds.push(setIds.includes(15001)?15020:15001)
  const [sands,goblet,circlet]=build.main
  const critRate=5+(stats.ascension.id===20?stats.ascension.value:0)+(weapon.sub?.property_type===20?Number.parseFloat(weapon.sub.value!):0)
  const critDamage=50+(stats.ascension.id===22?stats.ascension.value:0)+(weapon.sub?.property_type===22?Number.parseFloat(weapon.sub.value!):0)+(weaponBonuses[weapon.id]?.[0]===22?weaponBonuses[weapon.id][1]:0)
  const conditionalCrit:Record<number,number>={14001:40,15031:36,15038:40,15046:16}
  const setCrit=build.sets.reduce((sum,set)=>sum+(set.count===4?(conditionalCrit[set.id]??0):0),0)
  const head=circlet.includes(20)&&circlet.includes(22)?((critRate+setCrit)*2>critDamage?22:20):circlet[0]
  return [2,5,sands[0],goblet[0],head].map((main,index)=>{
    const pos=index+1,set=setIds[index],exile=set===10009
    const id=exile?59400+[4,2,5,1,3][index]*10+3:templatePieces.get(`${set}:${pos}`)!.id
    const rarity=exile?4:5,level=exile?16:20
    const choices=[...new Set([...build.subs.flat(),3,6,20,22,23,28,2,5,9,8])].filter(id=>id!==main).slice(0,4)
    const rolls=exile?[1,1,1,0]:[3,1,1,0]
    return {id,icon:artifactIcon(set,pos),pos,set:{id:set},rarity,level,main:property(main,(exile?fourStarMainValues:mainValues)[main]),subs:choices.map((id,i)=>{
      const times=rolls[(i+index)%rolls.length]
      return {...property(id,subRolls[id]*(exile?0.8:1)*(times+1)),times}
    })}
  })
}

function makeCharacter(id:number):Character {
  const build=builds[id],stats=characterStats[id]
  const profile=getCharacterProfile({id,element:stats.element})
  const artifactBuild=profile?{
    ...build,
    main:profile.main.map((groups,index)=>{
      const compatible=build.main[index].filter(stat=>groups.some(group=>group.includes(stat)))
      return compatible.length?compatible:[...groups[0]]
    }),
    subs:profile.subs.map(group=>[...group]),
  }:build
  const weaponId=build.weaponId,rarity=Math.floor(weaponId/100)%10
  const refine=rarity===3||weaponId===13415?5:1
  const weapon=setWeaponLevel({id:weaponId,rarity,level:90,affix_level:refine,icon:weaponIcon(weaponId)},90)
  const atk=Number.parseFloat(weapon.main?.value??'0')
  const artifacts=artifactsFor(artifactBuild,weapon,stats)
  const values=new Map<number,number>([[20,5],[22,50],[23,100]])
  const add=([key,value]:Stat)=>values.set(key,(values.get(key)??0)+value)
  add([stats.ascension.id,stats.ascension.value])
  if(weapon.sub)add([weapon.sub.property_type,Number.parseFloat(weapon.sub.value!)])
  if(weaponBonuses[weapon.id])add(weaponBonuses[weapon.id])
  for(const set of build.sets)if(set.count>=2&&setBonuses[set.id])add(setBonuses[set.id])
  for(const artifact of artifacts) for(const p of [artifact.main!,...artifact.subs!])add([p.property_type,Number.parseFloat(p.value!)])
  const get=(key:number)=>values.get(key)??0
  const {hp,atk:baseAtk,def}=stats.base
  const total=(base:number,percent:number,flat:number)=>base*(1+get(percent)/100)+get(flat)
  return {
    id,rarity:stats.rarity,element:stats.element,icon:characterIcons[id],level:90,
    actived_constellation_num:0,talents:{normalLevel:10,skillLevel:10,burstLevel:10},
    weapon,
    artifacts,
    stats:{
      base_properties:[{...property(2000,total(hp,3,2)),base:String(hp)},{...property(2001,total(baseAtk+atk,6,5)),base:String(baseAtk+atk)},{...property(2002,total(def,9,8)),base:String(def)},property(28,get(28))],
      extra_properties:[20,22,23,26].map(key=>property(key,get(key))),
      element_properties:[30,40,41,42,43,44,45,46].map(key=>property(key,get(key))),
    },
  }
}

const featuredCharacterIds=[10000106,10000089,10000087,10000047,10000073,10000052,10000030,10000016,10000023,10000032,10000025,10000031,10000015,10000043]
const characters=[...new Set([...featuredCharacterIds,...Object.keys(builtinNames.characters).map(Number)])].map(makeCharacter)
export const demoSnapshot: Snapshot = {
  version:2,exportedAt:'2026-01-01T00:00:00.000Z',
  report:{owned:characters.length,received:characters.length,missing:[],issues:[]},characters,
}
