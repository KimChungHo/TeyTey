import {useRef,useState} from 'react'
import {Save,Trash2,X} from 'lucide-react'
import {db,type Character,type PartyPreset} from './data'
import {editFields} from './characterEdit'
import type {LocalizedText} from './localization'
import {MAX_PARTY_SIZE} from './gcsim'

type Props={scope:string;characters:Character[];party:(number|null)[];tr:(...text:LocalizedText)=>string;characterName:(id:number)=>string;onLoad:(preset:PartyPreset)=>Promise<void>}

export function CharacterPresets({scope,characters,party,tr,characterName,onLoad}:Props){
  const dialog=useRef<HTMLDialogElement>(null)
  const [slots,setSlots]=useState<(number|null)[]>([])
  const [characterQuery,setCharacterQuery]=useState('')
  const [presets,setPresets]=useState<PartyPreset[]>([])
  const [presetQuery,setPresetQuery]=useState('')
  const [presetName,setPresetName]=useState('')
  const [selectedKey,setSelectedKey]=useState('')
  const [renameValue,setRenameValue]=useState<string|null>(null)
  const [status,setStatus]=useState<LocalizedText>()
  const [busy,setBusy]=useState(false)
  const filteredCharacters=characters.filter(c=>characterName(c.id).toLowerCase().includes(characterQuery.trim().toLowerCase()))
  const filteredPresets=presets.filter(p=>p.name.toLowerCase().includes(presetQuery.trim().toLowerCase())).sort((a,b)=>a.name.localeCompare(b.name,'ko'))
  const members=slots.map(id=>characters.find(c=>c.id===id)).filter((c):c is Character=>!!c)
  const selected=filteredPresets.find(p=>p.key===selectedKey)
  const trimmedName=presetName.trim()
  const existing=presets.find(p=>p.name===trimmedName&&p.members.length===members.length&&p.members.every((member,index)=>member.characterId===members[index].id&&member.element===members[index].element))
  const selectedAvailable=selected?.members.every(member=>characters.some(c=>c.id===member.characterId&&c.element===member.element))

  async function open(){
    setSlots(Array.from({length:MAX_PARTY_SIZE},(_,index)=>characters.some(c=>c.id===party[index])?party[index]:null))
    setCharacterQuery('')
    setPresetQuery('')
    setPresetName('');setSelectedKey('');setRenameValue(null);setStatus(undefined);setPresets([])
    dialog.current?.showModal()
    setBusy(true)
    try{setPresets(await db.characterPresets.where('scope').equals(scope).toArray())}
    catch{setStatus(['프리셋을 불러오지 못했습니다.','Could not read presets.','プリセットを読み込めませんでした。'])}
    finally{setBusy(false)}
  }
  function selectCharacter(index:number,id:number|null){
    setSlots(previous=>previous.map((member,position)=>position===index?id:member))
    setStatus(undefined)
  }
  function filterPresets(query:string){
    setPresetQuery(query)
    if(selected&&!selected.name.toLowerCase().includes(query.trim().toLowerCase())){
      setSelectedKey('');setRenameValue(null)
    }
  }
  async function save(){
    if(!members.length||!trimmedName||busy)return
    if(existing&&!window.confirm(tr(`'${trimmedName}' 프리셋을 덮어쓸까요?`,`Overwrite '${trimmedName}'?`,`「${trimmedName}」を上書きしますか？`)))return
    const key=existing?.key??JSON.stringify([scope,members.map(c=>[c.id,c.element]),trimmedName])
    const preset:PartyPreset={key,scope,name:trimmedName,members:members.map(c=>({characterId:c.id,element:c.element,character:editFields(c)}))}
    setBusy(true)
    try{
      await db.characterPresets.put(preset)
      setPresets(previous=>[...previous.filter(p=>p.key!==key),preset])
      setPresetQuery('')
      setSelectedKey(key)
      setRenameValue(null)
      setStatus(['프리셋을 저장했습니다.','Preset saved.','プリセットを保存しました。'])
    }catch{setStatus(['프리셋을 저장하지 못했습니다.','Could not save preset.','プリセットを保存できませんでした。'])}
    finally{setBusy(false)}
  }
  async function load(){
    if(!selected||!selectedAvailable||busy)return
    setBusy(true)
    try{
      await onLoad(selected)
      setSlots(Array.from({length:MAX_PARTY_SIZE},(_,index)=>selected.members[index]?.characterId??null))
      setPresetName(selected.name)
      setCharacterQuery('')
      setRenameValue(null)
      setStatus(['파티 프리셋을 적용했습니다. DPS 측정에서 저장된 파티를 확인할 수 있습니다.','Party preset applied. Open DPS Analysis to see the restored party.','パーティプリセットを適用しました。DPS測定で復元したパーティを確認できます。'])
    }catch{setStatus(['프리셋을 적용하지 못했습니다.','Could not apply preset.','プリセットを適用できませんでした。'])}
    finally{setBusy(false)}
  }
  async function rename(){
    const name=renameValue?.trim()
    if(!selected||!name||name===selected.name||busy)return
    setBusy(true)
    try{
      const result=await db.transaction('rw',db.characterPresets,async()=>{
        const current=await db.characterPresets.get(selected.key)
        if(!current)return 'missing' as const
        const saved=await db.characterPresets.where('scope').equals(scope).toArray()
        const conflict=saved.some(p=>p.key!==current.key&&p.name===name&&p.members.length===current.members.length&&p.members.every((member,index)=>member.characterId===current.members[index].characterId&&member.element===current.members[index].element))
        if(conflict)return 'conflict' as const
        const key=JSON.stringify([scope,current.members.map(member=>[member.characterId,member.element]),name])
        const renamed={...current,key,name}
        await db.characterPresets.add(renamed)
        await db.characterPresets.delete(current.key)
        return renamed
      })
      if(result==='conflict'){
        setStatus(['같은 파티 구성에 동일한 이름의 프리셋이 있습니다.','A preset with this name already exists for this party.','同じパーティ構成に同名のプリセットがあります。'])
        return
      }
      if(result==='missing'){
        setPresets(previous=>previous.filter(p=>p.key!==selected.key))
        setSelectedKey('');setRenameValue(null)
        setStatus(['선택한 프리셋을 찾을 수 없습니다.','The selected preset could not be found.','選択したプリセットが見つかりません。'])
        return
      }
      setPresets(previous=>previous.map(p=>p.key===selected.key?result:p))
      if(existing?.key===selected.key)setPresetName(name)
      if(!name.toLowerCase().includes(presetQuery.trim().toLowerCase()))setPresetQuery('')
      setSelectedKey(result.key)
      setRenameValue(null)
      setStatus(['프리셋 이름을 변경했습니다.','Preset renamed.','プリセット名を変更しました。'])
    }catch{setStatus(['프리셋 이름을 변경하지 못했습니다.','Could not rename preset.','プリセット名を変更できませんでした。'])}
    finally{setBusy(false)}
  }
  async function remove(){
    if(!selected||busy||!window.confirm(tr(`'${selected.name}' 프리셋을 삭제할까요?`,`Delete '${selected.name}'?`,`「${selected.name}」を削除しますか？`)))return
    setBusy(true)
    try{
      await db.characterPresets.delete(selected.key)
      setPresets(previous=>previous.filter(p=>p.key!==selected.key))
      setSelectedKey('')
      setRenameValue(null)
      setStatus(['프리셋을 삭제했습니다.','Preset deleted.','プリセットを削除しました。'])
    }catch{setStatus(['프리셋을 삭제하지 못했습니다.','Could not delete preset.','プリセットを削除できませんでした。'])}
    finally{setBusy(false)}
  }
  return <>
    <button type="button" className="primary dps-menu-item" disabled={!characters.length||busy} onClick={()=>void open()} aria-haspopup="dialog"><Save size={17}/>{tr('프리셋','Presets','プリセット')}</button>
    <dialog ref={dialog} className="filter-dialog character-preset-dialog" aria-labelledby="character-preset-title" onClick={e=>{if(e.target===e.currentTarget&&!busy)e.currentTarget.close()}} onCancel={e=>{if(busy)e.preventDefault()}}>
      <div className="filter-dialog-body">
        <div className="filter-dialog-heading"><h2 id="character-preset-title">{tr('파티 프리셋','Party presets','パーティプリセット')}</h2><button type="button" disabled={busy} onClick={()=>dialog.current?.close()} aria-label={tr('닫기','Close','閉じる')}><X size={20}/></button></div>
        <fieldset className="character-preset-fields" disabled={busy}>
          <label>{tr('캐릭터 이름 검색','Search characters','キャラクター名で検索')}<input type="search" placeholder={tr('캐릭터 이름 검색','Search characters','キャラクター名で検索')} value={characterQuery} onChange={e=>setCharacterQuery(e.target.value)}/></label>
          <div className="character-preset-slots">
            {Array.from({length:MAX_PARTY_SIZE},(_,index)=>{
              const current=characters.find(c=>c.id===slots[index])
              const choices=filteredCharacters.filter(c=>!slots.includes(c.id)||c.id===current?.id)
              if(current&&!choices.some(c=>c.id===current.id))choices.unshift(current)
              return <label key={index}>{tr('캐릭터','Character','キャラクター')} {index+1}<select value={current?.id??''} onChange={e=>selectCharacter(index,e.target.value?Number(e.target.value):null)}><option value="">{choices.length?tr('캐릭터 선택','Select character','キャラクターを選択'):tr('검색 결과가 없습니다','No search results','検索結果がありません')}</option>{choices.map(c=><option key={c.id} value={c.id}>{characterName(c.id)}</option>)}</select></label>
            })}
          </div>
          <small>{members.length} / {MAX_PARTY_SIZE} · {tr('번호 순서대로 파티를 저장합니다.','Party members are saved in slot order.','番号順にパーティを保存します。')}</small>
          <label>{tr('프리셋 이름','Preset name','プリセット名')}<input value={presetName} onChange={e=>setPresetName(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')void save()}}/></label>
          <small>{tr('선택한 캐릭터들의 레벨, 돌파, 무기, 성유물, 특성 설정을 함께 저장합니다.','Save the selected members’ levels, constellations, weapons, artifacts and talent settings together.','選択したメンバーのレベル・命ノ星座・武器・聖遺物・天賦の設定をまとめて保存します。')}</small>
          <button type="button" className="primary" disabled={!members.length||!trimmedName} onClick={()=>void save()}><Save size={16}/>{existing?tr('덮어쓰기','Overwrite','上書き'):tr('저장','Save','保存')}</button>
          <label>{tr('프리셋 이름 검색','Search presets','プリセット名で検索')}<input type="search" placeholder={tr('프리셋 이름 검색','Search presets','プリセット名で検索')} value={presetQuery} onChange={e=>filterPresets(e.target.value)}/></label>
          <label>{tr('저장된 프리셋','Saved presets','保存済みプリセット')}<select value={selected?.key??''} disabled={!filteredPresets.length} onChange={e=>{setSelectedKey(e.target.value);setRenameValue(null);setStatus(undefined)}}><option value="">{!presets.length?tr('저장된 프리셋 없음','No saved presets','保存済みプリセットなし'):!filteredPresets.length?tr('검색 결과가 없습니다','No search results','検索結果がありません'):tr('프리셋 선택','Select preset','プリセットを選択')}</option>{filteredPresets.map(p=><option key={p.key} value={p.key}>{p.name} · {p.members.map(member=>characterName(member.characterId)).join(', ')}</option>)}</select></label>
          {selected&&!selectedAvailable&&<small className="warning">{tr('현재 데이터에 없는 캐릭터가 포함되어 있습니다.','Some preset members are unavailable in the current data.','現在のデータに存在しないキャラクターが含まれています。')}</small>}
          <div className="filter-dialog-actions"><button type="button" disabled={!selected||!selectedAvailable} onClick={()=>void load()}>{tr('불러오기','Load','読み込む')}</button><button type="button" disabled={!selected} onClick={()=>{setRenameValue(selected?.name??null);setStatus(undefined)}}>{tr('이름 변경','Rename','名前を変更')}</button><button type="button" disabled={!selected} onClick={()=>void remove()}><Trash2 size={16}/>{tr('삭제','Delete','削除')}</button></div>
          {selected&&renameValue!==null&&<><label>{tr('변경할 이름','New name','新しい名前')}<input value={renameValue} autoFocus onChange={e=>setRenameValue(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();void rename()}else if(e.key==='Escape'){e.preventDefault();setRenameValue(null)}}}/></label><div className="filter-dialog-actions"><button type="button" className="primary" disabled={!renameValue.trim()||renameValue.trim()===selected.name} onClick={()=>void rename()}>{tr('변경 완료','Apply name','変更する')}</button><button type="button" onClick={()=>setRenameValue(null)}>{tr('취소','Cancel','キャンセル')}</button></div></>}
        </fieldset>
        {status&&<p role="status" className="muted">{tr(...status)}</p>}
      </div>
    </dialog>
  </>
}
