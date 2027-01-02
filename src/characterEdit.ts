import {format, type Artifact, type Character, type CharacterEdit, type Property} from './data'
import {builtinArtifactNames} from './builtinArtifactNames'
import catalog from './gcsimCatalog.json'
import {maxWeaponLevel,setWeaponLevel} from './weaponStats'
import {artifactIcon,weaponIcon} from './equipmentIcons'
import characterGrowth from './characterGrowth.json'
import characterData from './demoCharacterStats.json'

const rolls:Record<number,number[]>={
  2:[209.13,239,268.88,298.75],3:[4.08,4.66,5.25,5.83],
  5:[13.62,15.56,17.51,19.45],6:[4.08,4.66,5.25,5.83],
  8:[16.2,18.52,20.83,23.15],9:[5.1,5.83,6.56,7.29],
  20:[2.72,3.11,3.5,3.89],22:[5.44,6.22,6.99,7.77],
  23:[4.53,5.18,5.83,6.48],28:[16.32,18.65,20.98,23.31],
}
export const substatIds=Object.keys(rolls).map(Number)
const setPrefixes:Record<number,number>={14001:71,14002:72,14003:73,14004:74,15001:75,15002:76,15003:77,15005:79,15006:80,15007:81,15008:82,15014:88,15015:89,15016:90,15017:91,15018:92,15019:93,15020:94,15021:95,15022:96,15023:97,15024:98,15025:20,15026:21}
for(let id=15027;id<=15050;id++)setPrefixes[id]=id-15000
export const artifactTemplates:Artifact[]=Object.entries(setPrefixes).flatMap(([set,prefix])=>[4,2,5,1,3].flatMap((suffix,index)=>{
  const id=prefix*1000+500+suffix*10+3
  if(!builtinArtifactNames[id])return []
  const main:Property=index===0?{property_type:2,value:'4780'}:index===1?{property_type:5,value:'311'}:{property_type:6,value:'46.6%'}
  return [{id,pos:index+1,set:{id:Number(set)},rarity:5,level:20,main,subs:[],icon:artifactIcon(Number(set),index+1)}]
}))
export const weaponTemplates:NonNullable<Character['weapon']>[]=catalog.weapon.map(({id})=>{
  const rarity=Math.floor(id/100)%10
  const level=maxWeaponLevel(rarity)
  return setWeaponLevel({id,rarity,level,affix_level:1,icon:weaponIcon(id)},level)
})
const flat=new Set([2,4,5,8,28,2000,2001,2002])
export const statNumber=(p:Property|null|undefined)=>Number.parseFloat(format(p).replaceAll(',',''))||0
function statText(id:number,value:number){return flat.has(id)?String(Math.round(value)):`${value.toFixed(1)}%`}
export function rollSubstat(id:number,rarity:number,previous?:Property):Property {
  const tiers=rolls[id]
  const value=tiers[Math.floor(Math.random()*tiers.length)]*rarity/5
  const previousValue=previous?.rollValue??statNumber(previous)
  const rollValue=previousValue+value
  const rollHistory=previous?[...(previous.rollHistory??[]),previousValue]:[]
  return {property_type:id,value:statText(id,rollValue),rollValue,rollHistory,times:previous?(previous.times??0)+1:0}
}

function inferRolls(id:number,rarity:number,count:number,target:number):number[] {
  const tiers=rolls[id].map(value=>value*rarity/5)
  let closest:number[]=[]
  let error=Infinity
  // Imported stats contain a rounded total rather than the individual rolls.
  function search(chosen:number[],total:number,start:number){
    if(chosen.length===count){
      const difference=Math.abs(total-target)
      if(difference<error){closest=chosen;error=difference}
      return
    }
    for(let i=start;i<tiers.length;i++)search([...chosen,tiers[i]],total+tiers[i],i)
  }
  search([],0,0)
  return closest
}

export function canLowerSubstat(property:Property):boolean {
  const times=property.times??0
  return Boolean(rolls[property.property_type]&&Number.isInteger(times)&&times>0&&times<=5)
}

export function lowerSubstat(property:Property,rarity:number):Property {
  if(!canLowerSubstat(property))return property
  const id=property.property_type
  const times=property.times!-1
  const rollHistory=[...(property.rollHistory??[])]
  let rollValue=rollHistory.pop()
  if(rollValue===undefined){
    const inferred=inferRolls(id,rarity,times+2,property.rollValue??statNumber(property))
    inferred.pop()
    let total=0
    inferred.forEach((value,index)=>{
      total+=value
      if(index<inferred.length-1)rollHistory.push(total)
    })
    rollValue=total
  }
  return {property_type:id,value:statText(id,rollValue),rollValue,rollHistory,times}
}

export function editFields(c:Character):CharacterEdit {
  return {level:c.level,actived_constellation_num:c.actived_constellation_num,talents:c.talents,weapon:c.weapon,artifacts:c.artifacts}
}

function equipmentStats(c:Character){
  const totals=new Map<number,number>()
  for(const p of [c.weapon?.main,c.weapon?.sub,...(c.artifacts??[]).flatMap(a=>[a.main,...(a.subs??[])])]){
    if(p)totals.set(p.property_type,(totals.get(p.property_type)??0)+statNumber(p))
  }
  return (id:number)=>totals.get(id)??0
}

const characterStats:Record<number,{base:{hp:number;atk:number;def:number};ascension:{id:number;value:number}}>=characterData
const ascensionBonusRate=(level:number)=>level<40?0:level<50?.25:level<70?.5:level<80?.75:1

// Keep the synced panel as the baseline and apply level and equipment differences.
// Conditional and permanent passive changes are handled by the combat engine.
export function applyEdit(original:Character,edit:CharacterEdit):Character {
  const editedWeapon=edit.weapon&&!edit.weapon.main?setWeaponLevel(edit.weapon,edit.weapon.level,original.weapon?[original.weapon]:[]):edit.weapon
  const weapon=editedWeapon&&!editedWeapon.icon?{...editedWeapon,icon:weaponIcon(editedWeapon.id)}:editedWeapon
  const artifacts=edit.artifacts?.map(piece=>piece.icon?piece:{...piece,icon:artifactIcon(piece.set.id,piece.pos)})??edit.artifacts
  const character={...original,...edit,level:edit.level??original.level,actived_constellation_num:edit.actived_constellation_num??original.actived_constellation_num,weapon,artifacts}
  const old=equipmentStats(original), next=equipmentStats(character.weapon?.main?character:{...character,weapon:original.weapon})
  const levelChanged=character.level!==original.level
  const growth=original.rarity===4||original.id===10000005||original.id===10000007?characterGrowth[4]:characterGrowth[5]
  const previousGrowth=growth[original.level-1], newGrowth=growth[character.level-1]
  const profile=characterStats[original.id]
  const ascensionDelta=levelChanged&&profile?profile.ascension.value*(ascensionBonusRate(character.level)-ascensionBonusRate(original.level)):0
  const delta=(id:number)=>next(id)-old(id)+(id===profile?.ascension.id?ascensionDelta:0)
  const totals:Record<number,[number,number]>={2000:[2,3],2001:[5,6],2002:[8,9]}
  const stats=Object.fromEntries(Object.entries(original.stats).map(([group,list])=>[group,list?.map(p=>{
    const id=p.property_type
    let change=delta(id), baseChange=0
    const pair=totals[id]
    if(pair){
      const base=Number.parseFloat((p.base??'').replaceAll(',',''))
      if(!Number.isFinite(base)||base<=0)return p
      const [flatId,percentId]=pair
      baseChange=id===2001?delta(4):0
      if(levelChanged&&previousGrowth&&newGrowth){
        const index=id===2001?1:0
        const referenceBase=id===2000?profile?.base.hp:id===2001?profile?.base.atk:profile?.base.def
        const originalCharacterBase=base-(id===2001?old(4):0)
        if(referenceBase!==undefined&&(id!==2001||!original.weapon||original.weapon.main?.property_type===4)){
          baseChange+=referenceBase*newGrowth[index]-originalCharacterBase
        }else{
          const characterBase=referenceBase??originalCharacterBase/previousGrowth[index]
          baseChange+=characterBase*(newGrowth[index]-previousGrowth[index])
        }
      }
      const multiplier=(statNumber(p)-old(flatId))/base
      change=delta(flatId)+base*delta(percentId)/100+baseChange*(multiplier+delta(percentId)/100)
    }
    if(!change&&!baseChange)return p
    const value=statText(id,statNumber(p)+change)
    return {...p,final:value,value,base:baseChange?String(Math.round(Number(p.base?.replaceAll(',',''))+baseChange)):p.base,add:undefined}
  })??null]))
  return {...character,stats}
}

export function replaceArtifact(c:Character,slot:number,artifact?:Artifact):CharacterEdit {
  const artifacts=(c.artifacts??[]).filter(a=>a.pos!==slot)
  if(artifact)artifacts.push(artifact)
  return {...editFields(c),artifacts:artifacts.sort((a,b)=>a.pos-b.pos)}
}
