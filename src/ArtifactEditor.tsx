import {Minus, Plus, RotateCcw} from 'lucide-react'
import {format,type Artifact,type Property} from './data'
import {canLowerSubstat,lowerSubstat,rollSubstat,substatIds} from './characterEdit'
import type {CatalogGroup,LocalizedText} from './localization'

type Props={artifact?:Artifact;choices:Artifact[];slotLabel:string;tr:(...text:LocalizedText)=>string;name:(group:CatalogGroup,id:number|undefined)=>string;onChange:(artifact?:Artifact)=>void}
const mainOptions:Record<number,number[]>={1:[2],2:[5],3:[3,6,9,23,28],4:[3,6,9,28,30,40,41,42,43,44,45,46],5:[3,6,9,20,22,26,28]}
const mainValues:Record<number,string>={2:'4780',5:'311',3:'46.6%',6:'46.6%',9:'58.3%',20:'31.1%',22:'62.2%',23:'51.8%',26:'35.9%',28:'187',30:'58.3%',40:'46.6%',41:'46.6%',42:'46.6%',43:'46.6%',44:'46.6%',45:'46.6%',46:'46.6%'}

export function ArtifactEditor({artifact:a,choices,slotLabel,tr,name,onChange}:Props){
  const substats=a?.subs??[]
  const available=(index:number)=>substatIds.filter(id=>id!==a?.main?.property_type&&!substats.some((p,i)=>i!==index&&p.property_type===id))
  const updates=substats.reduce((total,p)=>total+(p.times??0),0)
  const initialSlots=Math.max(0,(a?.rarity??1)-1)
  const unlockedSlots=Math.min(4,initialSlots+Math.floor((a?.level??0)/4))
  const upgradeLimit=Math.max(0,Math.floor((a?.level??0)/4)-(4-initialSlots))
  const canUpgrade=substats.length===4&&updates<upgradeLimit
  function changeSub(index:number,id:number){
    if(!a)return
    const subs=[...substats]
    if(id)subs[index]=rollSubstat(id,a.rarity)
    else subs.splice(index,1)
    onChange({...a,subs})
  }
  const statLabel=(id:number)=>name('properties',id)+([3,6,9].includes(id)?' %':'')
  return <div className="artifact-editor">
    <label>{tr('성유물 변경','Change artifact','聖遺物変更')}<select aria-label={`${slotLabel} ${tr('성유물 변경','Change artifact','聖遺物変更')}`} value={a?'current':'none'} onChange={e=>{if(e.target.value==='none')onChange(undefined);else if(e.target.value!=='current')onChange(choices[Number(e.target.value)])}}>
      {a&&<option value="current">{name('artifacts',a.id)} · +{a.level}</option>}
      <option value="none">{tr('미장착','Unequipped','未装備')}</option>
      {choices.map((piece,index)=><option key={index} value={index}>{name('sets',piece.set.id)} · {name('artifacts',piece.id)} · ★{piece.rarity} +{piece.level}{piece.subs?.length===0?` · ${tr('새 성유물','New piece','新規聖遺物')}`:''}</option>)}
    </select></label>
    {a&&<>
      {a.rarity===5&&a.level===20&&<label>{tr('주옵션','Main stat','メイン効果')}<select value={a.main?.property_type??''} onChange={e=>{const id=Number(e.target.value);const main:Property={property_type:id,value:mainValues[id]};onChange({...a,main,subs:substats.filter(p=>p.property_type!==id)})}}><option value="" disabled>—</option>{mainOptions[a.pos].map(id=><option key={id} value={id}>{statLabel(id)}</option>)}</select></label>}
      <div className="edit-substat-heading"><small>{tr('부옵션 강화','Substat upgrades','サブ効果強化')} {updates} / {upgradeLimit}</small><button type="button" title={tr('부옵션 초기화','Reset substats','サブ効果をリセット')} onClick={()=>onChange({...a,subs:[]})}><RotateCcw size={14}/></button></div>
      {Array.from({length:Math.max(substats.length,Math.min(unlockedSlots,substats.length+1))},(_,i)=>{
        const p=substats[i]
        return <div className="edit-substat" key={i}><select aria-label={`${slotLabel} ${tr('부옵션','Substat','サブ効果')} ${i+1}`} value={p?.property_type??0} onChange={e=>changeSub(i,Number(e.target.value))}>
          <option value={0}>{tr('선택','Select','選択')}</option>{available(i).map(id=><option key={id} value={id}>{statLabel(id)}</option>)}
        </select>{p&&<><output>{format(p)}</output><div className="edit-roll-buttons"><button type="button" disabled={!canLowerSubstat(p)} title={tr('강화 감소','Reduce upgrade','強化を1回戻す')} aria-label={`${statLabel(p.property_type)} ${tr('강화 감소','Reduce upgrade','強化を1回戻す')}`} onClick={()=>onChange({...a,subs:substats.map((item,index)=>index===i?lowerSubstat(item,a.rarity):item)})}><Minus size={15}/></button><button type="button" disabled={!canUpgrade} title={tr('강화','Upgrade','強化')} aria-label={`${statLabel(p.property_type)} ${tr('강화','Upgrade','強化')}`} onClick={()=>onChange({...a,subs:substats.map((item,index)=>index===i?rollSubstat(item.property_type,a.rarity,item):item)})}><Plus size={15}/></button></div></>}</div>
      })}
    </>}
  </div>
}
