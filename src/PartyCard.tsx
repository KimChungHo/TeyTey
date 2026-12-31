import type {CSSProperties, Ref, ReactNode} from 'react'
import {Gem, Sparkles, Swords, Zap} from 'lucide-react'
import {format, type Artifact} from './data'
import type {PartyMemberOptions} from './gcsim'
import type {CatalogGroup, LocalizedText} from './localization'
import {talentFields} from './talents'

type Props={
  members:PartyMemberOptions[]
  metrics:readonly (readonly [string,string])[]
  tr:(...names:LocalizedText)=>string
  name:(group:CatalogGroup,id:number|undefined)=>string
  color:(element:string)=>string
  captureRef:Ref<HTMLDivElement>
  children?:ReactNode
}

const statIds=[2000,2001,2002,28,20,22,23]
const talentIcons=[Swords,Sparkles,Zap]

export function PartyCard({members,metrics,tr,name,color,captureRef,children}:Props){
  return <div className="party-card-offscreen" aria-hidden="true">
    <div className="party-card-image" ref={captureRef}>
      {members.map(({character,talents})=>{
        const {weapon,artifacts}=character
        const stats=Object.values(character.stats).flatMap(properties=>properties??[])
        const sets=new Map<number,Artifact[]>()
        for(const artifact of artifacts??[]){
          const id=artifact.set.id
          if(id!==undefined)sets.set(id,[...(sets.get(id)??[]),artifact])
        }
        const activeSets=[...sets].filter(([,pieces])=>pieces.length>=2).sort((a,b)=>b[1].length-a[1].length)
        return <article className="party-card-member" key={character.id} style={{'--element':color(character.element)} as CSSProperties}>
          <div className="party-card-build">
            <h2>{name('characters',character.id)}</h2>
            <div className="party-card-equipment">
              <div className="party-card-character">
                <div className="party-card-portrait" data-rarity={character.rarity}>
                  {character.icon?<img src={character.icon} crossOrigin="anonymous" alt=""/>:<Sparkles size={38}/>}
                </div>
                <strong>Lv. {character.level} · C{character.actived_constellation_num}</strong>
              </div>
              <div className="party-card-items">
                <div className="party-card-item">
                  <div className="party-card-item-icon" data-rarity={weapon?.rarity}>
                    {weapon?.icon?<img src={weapon.icon} crossOrigin="anonymous" alt=""/>:<Swords size={22}/>}
                  </div>
                  <div><b>{weapon?name('weapons',weapon.id):tr('무기 정보 없음','Weapon unavailable','武器情報なし')}</b>{weapon&&<small>Lv. {weapon.level} · R{weapon.affix_level}</small>}</div>
                </div>
                {activeSets.map(([id,pieces])=>{
                  const representative=pieces.find(piece=>piece.pos===1&&piece.icon)??pieces.find(piece=>piece.icon)??pieces[0]
                  return <div className="party-card-item party-card-set" key={id}>
                    <div className="party-card-item-icon" data-rarity={representative.rarity}>
                      {representative.icon?<img src={representative.icon} crossOrigin="anonymous" alt=""/>:<Gem size={20}/>}
                    </div>
                    <div><b>{name('sets',id)}</b><small>{pieces.length>=4?tr('4세트','4-piece','4セット'):tr('2세트','2-piece','2セット')}</small></div>
                  </div>
                })}
                {!activeSets.length&&<small>{tr('활성 성유물 세트 없음','No active artifact sets','有効な聖遺物セットなし')}</small>}
              </div>
            </div>
            <div className="party-card-talents">{talentFields.map(({key,abbreviation},index)=>{
              const Icon=talentIcons[index]
              return <div key={key}><Icon size={19}/><small>{abbreviation}</small><strong>{talents[key]}</strong></div>
            })}</div>
          </div>
          <div className="party-card-stats">
            <h3>{tr('상세 스탯','Detailed stats','詳細ステータス')}</h3>
            {statIds.map(id=><div className="party-card-stat" key={id}>
              <span>{name('properties',id)}</span><strong>{format(stats.find(property=>property.property_type===id))}</strong>
            </div>)}
          </div>
        </article>
      })}
      <div className="party-card-metrics">
        {metrics.map(([label,value])=><div className="party-card-metric" key={label}>
          <h3>{label}</h3>
          <strong>{value}</strong>
        </div>)}
      </div>
      {children}
    </div>
  </div>
}
