import {useRef,useState} from 'react'
import {Save,Trash2,X} from 'lucide-react'
import {db,type Character,type CharacterPreset} from './data'
import {editFields} from './characterEdit'
import type {LocalizedText} from './localization'

type Props={scope:string;characters:Character[];tr:(...text:LocalizedText)=>string;characterName:(id:number)=>string;onLoad:(preset:CharacterPreset)=>Promise<void>}

export function CharacterPresets({scope,characters,tr,characterName,onLoad}:Props){
  const dialog=useRef<HTMLDialogElement>(null)
  const [characterId,setCharacterId]=useState<number>()
  const [characterQuery,setCharacterQuery]=useState('')
  const [presets,setPresets]=useState<CharacterPreset[]>([])
  const [presetName,setPresetName]=useState('')
  const [selectedKey,setSelectedKey]=useState('')
  const [status,setStatus]=useState<LocalizedText>()
  const [busy,setBusy]=useState(false)
  const filteredCharacters=characters.filter(c=>characterName(c.id).toLowerCase().includes(characterQuery.trim().toLowerCase()))
  const character=characters.find(c=>c.id===characterId)
  const available=presets.filter(p=>p.characterId===character?.id&&p.element===character?.element)
  const selected=available.find(p=>p.key===selectedKey)
  const trimmedName=presetName.trim()
  const existing=available.find(p=>p.name===trimmedName)

  async function open(){
    setCharacterId(characters[0]?.id)
    setCharacterQuery('')
    setPresetName('');setSelectedKey('');setStatus(undefined);setPresets([])
    dialog.current?.showModal()
    setBusy(true)
    try{setPresets(await db.characterPresets.where('scope').equals(scope).toArray())}
    catch{setStatus(['프리셋을 불러오지 못했습니다.','Could not read presets.','プリセットを読み込めませんでした。'])}
    finally{setBusy(false)}
  }
  function selectCharacter(id?:number){
    setCharacterId(id)
    setSelectedKey('');setPresetName('');setStatus(undefined)
  }
  function filterCharacters(query:string){
    setCharacterQuery(query)
    if(character&&!characterName(character.id).toLowerCase().includes(query.trim().toLowerCase()))selectCharacter()
  }
  async function save(){
    if(!character||!trimmedName||busy)return
    if(existing&&!window.confirm(tr(`'${trimmedName}' 프리셋을 덮어쓸까요?`,`Overwrite '${trimmedName}'?`,`「${trimmedName}」を上書きしますか？`)))return
    const key=JSON.stringify([scope,character.id,character.element,trimmedName])
    const preset:CharacterPreset={key,scope,characterId:character.id,element:character.element,name:trimmedName,character:editFields(character)}
    setBusy(true)
    try{
      await db.characterPresets.put(preset)
      setPresets(previous=>[...previous.filter(p=>p.key!==key),preset])
      setSelectedKey(key)
      setStatus(['프리셋을 저장했습니다.','Preset saved.','プリセットを保存しました。'])
    }catch{setStatus(['프리셋을 저장하지 못했습니다.','Could not save preset.','プリセットを保存できませんでした。'])}
    finally{setBusy(false)}
  }
  async function load(){
    if(!selected||busy)return
    setBusy(true)
    try{
      await onLoad(selected)
      setStatus(['프리셋을 적용했습니다.','Preset applied.','プリセットを適用しました。'])
    }catch{setStatus(['프리셋을 적용하지 못했습니다.','Could not apply preset.','プリセットを適用できませんでした。'])}
    finally{setBusy(false)}
  }
  async function remove(){
    if(!selected||busy||!window.confirm(tr(`'${selected.name}' 프리셋을 삭제할까요?`,`Delete '${selected.name}'?`,`「${selected.name}」を削除しますか？`)))return
    setBusy(true)
    try{
      await db.characterPresets.delete(selected.key)
      setPresets(previous=>previous.filter(p=>p.key!==selected.key))
      setSelectedKey('')
      setStatus(['프리셋을 삭제했습니다.','Preset deleted.','プリセットを削除しました。'])
    }catch{setStatus(['프리셋을 삭제하지 못했습니다.','Could not delete preset.','プリセットを削除できませんでした。'])}
    finally{setBusy(false)}
  }
  return <>
    <button type="button" className="dps-menu-item" disabled={!characters.length||busy} onClick={()=>void open()} aria-haspopup="dialog"><Save size={17}/>{tr('프리셋 저장','Save preset','プリセット保存')}</button>
    <dialog ref={dialog} className="filter-dialog character-preset-dialog" aria-labelledby="character-preset-title" onClick={e=>{if(e.target===e.currentTarget&&!busy)e.currentTarget.close()}} onCancel={e=>{if(busy)e.preventDefault()}}>
      <div className="filter-dialog-body">
        <div className="filter-dialog-heading"><h2 id="character-preset-title">{tr('캐릭터 프리셋','Character presets','キャラクタープリセット')}</h2><button type="button" disabled={busy} onClick={()=>dialog.current?.close()} aria-label={tr('닫기','Close','閉じる')}><X size={20}/></button></div>
        <fieldset className="character-preset-fields" disabled={busy}>
          <label>{tr('캐릭터 이름 검색','Search characters','キャラクター名で検索')}<input type="search" placeholder={tr('캐릭터 이름 검색','Search characters','キャラクター名で検索')} value={characterQuery} onChange={e=>filterCharacters(e.target.value)}/></label>
          <label>{tr('캐릭터','Character','キャラクター')}<select value={characterId??''} disabled={!filteredCharacters.length} onChange={e=>selectCharacter(Number(e.target.value))}><option value="" disabled>{filteredCharacters.length?tr('캐릭터 선택','Select character','キャラクターを選択'):tr('검색 결과가 없습니다','No search results','検索結果がありません')}</option>{filteredCharacters.map(c=><option key={c.id} value={c.id}>{characterName(c.id)}</option>)}</select></label>
          <label>{tr('프리셋 이름','Preset name','プリセット名')}<input value={presetName} onChange={e=>setPresetName(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')void save()}}/></label>
          <small>{tr('현재 캐릭터의 무기, 성유물, 특성 설정을 저장합니다.','Save the current weapon, artifacts and talent settings.','現在の武器・聖遺物・天賦の設定を保存します。')}</small>
          <button type="button" className="primary" disabled={!character||!trimmedName} onClick={()=>void save()}><Save size={16}/>{existing?tr('덮어쓰기','Overwrite','上書き'):tr('저장','Save','保存')}</button>
          <label>{tr('저장된 프리셋','Saved presets','保存済みプリセット')}<select value={selected?.key??''} onChange={e=>setSelectedKey(e.target.value)}><option value="">{available.length?tr('프리셋 선택','Select preset','プリセットを選択'):tr('저장된 프리셋 없음','No saved presets','保存済みプリセットなし')}</option>{available.map(p=><option key={p.key} value={p.key}>{p.name}</option>)}</select></label>
          <div className="filter-dialog-actions"><button type="button" disabled={!selected} onClick={()=>void load()}>{tr('불러오기','Load','読み込む')}</button><button type="button" disabled={!selected} onClick={()=>void remove()}><Trash2 size={16}/>{tr('삭제','Delete','削除')}</button></div>
        </fieldset>
        {status&&<p role="status" className="muted">{tr(...status)}</p>}
      </div>
    </dialog>
  </>
}
