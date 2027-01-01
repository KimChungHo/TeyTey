import React,{useEffect,useRef,useState} from 'react'
import {createPortal,flushSync} from 'react-dom'
import {ArrowDownToLine,ArrowLeft,ArrowRight,Repeat2,SlidersHorizontal,Swords,Sparkles,Plus,Trash2,GripVertical,Undo2,Redo2,ChevronDown,ExternalLink} from 'lucide-react'
import {toPng} from 'html-to-image'
import {PartyCard} from './PartyCard'
import type {Character} from './data'
import {localizeDamageSource,type CatalogGroup,type LocalizedText} from './localization'
import {localizeCharacterDamageSource} from './characterSkillNames'
import {ANASTASYA_ID,MAVUIKA_ID,ENGINE_COMMIT,ITERATIONS,MAX_CUSTOM_CYCLE_REPEATS,getCombatCharacter,getEquipmentCoverage,getPartyAttackPattern,getPartyMemberRole,getPartyRoles,runPartyEngine,customCycleActions,getCustomCycleActions,getDefaultCustomCycleAction,getCustomCycleRepeatCount,isRepeatableCustomCycleAction,type CustomCycleStep,type CustomCycleAction,type PartyMemberOptions,type PartyResult,type PartySimulationOptions} from './gcsim'
import {initialTalentLevels,talentFields,type TalentLevels} from './talents'
import {partyBuildResources,runPartyBuild,type PartyBuildResult} from './gcsim'
import {loadPartyCycle,savePartyCycle,loadNamedPartyCycle,saveNamedPartyCycle,renameNamedPartyCycle,deleteNamedPartyCycle,type PartyCycleSettings,type PartyCycleStorageStatus} from './partyCycleStorage'

type CycleSection='startupCycle'|'customCycle'
type CycleSteps=Pick<PartyCycleSettings,CycleSection>
type CyclePosition={section:CycleSection;index:number}
type BuildPopup={window:Window;container:HTMLDivElement}
const cycleSections:CycleSection[]=['startupCycle','customCycle']
type Props={characters:Character[];demoMode?:boolean;tr:(...names:LocalizedText)=>string;name:(group:CatalogGroup,id:number|undefined)=>string;color:(element:string)=>string;onEdit:()=>void;onBack:()=>void}
const integer=(value:number,min:number,max:number)=>Math.min(max,Math.max(min,Math.round(Number.isFinite(value)?value:min)))
const average=(value:number)=>Number.isInteger(value)?String(value):value.toFixed(1)
const format=(value:number)=>Math.round(value).toLocaleString()
const cycleStorageLabels:Record<PartyCycleStorageStatus,LocalizedText>={
  empty:['편집 내용은 이 파티에 자동 저장됩니다.','Your edits are automatically saved for this party.','編集内容はこのパーティに自動保存されます。'],
  restored:['저장된 싸이클을 불러왔습니다.','Saved cycle restored.','保存されたサイクルを読み込みました。'],
  saved:['현재 편집 내용이 자동 저장되었습니다.','Current edits have been autosaved.','現在の編集内容が自動保存されました。'],
  'preset-saved':['이름으로 싸이클을 저장했습니다.','Named cycle saved.','名前付きサイクルを保存しました。'],
  'preset-renamed':['저장된 싸이클의 이름을 변경했습니다.','Saved cycle renamed.','保存されたサイクル名を変更しました。'],
  'preset-deleted':['저장된 싸이클을 삭제했습니다. 현재 편집 내용은 유지됩니다.','Saved cycle deleted. Current edits are preserved.','保存されたサイクルを削除しました。現在の編集内容は維持されます。'],
  'name-conflict':['이미 같은 이름의 싸이클이 있습니다.','A cycle with this name already exists.','同じ名前のサイクルが存在します。'],
  'invalid-name':['싸이클 이름을 입력하세요.','Enter a cycle name.','サイクル名を入力してください。'],
  'preset-missing':['선택한 싸이클을 찾을 수 없습니다.','The selected cycle could not be found.','選択したサイクルが見つかりません。'],
  unavailable:['저장된 싸이클에 현재 사용할 수 없는 행동이 있습니다.','The saved cycle contains an action that is currently unavailable.','保存されたサイクルに現在使用できない行動があります。'],
  'load-error':['저장된 싸이클을 불러오지 못했습니다.','Could not restore the saved cycle.','保存されたサイクルを読み込めませんでした。'],
  'save-error':['싸이클을 저장하지 못했습니다. 브라우저 저장 공간을 확인하세요.','Could not save the cycle. Check browser storage.','サイクルを保存できませんでした。ブラウザの保存領域を確認してください。'],
}

export function PartyDpsSimulator({characters,demoMode,tr,name,color,onEdit,onBack}:Props){
  const [members,setMembers]=useState<PartyMemberOptions[]>(()=>characters.map(character=>({character,talents:{...initialTalentLevels(character)}})))
  const [initialCycle]=useState(()=>loadPartyCycle(characters,Boolean(demoMode)))
  const [cycleStorageStatus,setCycleStorageStatus]=useState(initialCycle.status)
  const [presetNames,setPresetNames]=useState(initialCycle.presetNames)
  const [activePresetName,setActivePresetName]=useState(initialCycle.activeName)
  const [selectedPreset,setSelectedPreset]=useState(initialCycle.activeName??initialCycle.presetNames[0]??'')
  const [cycleName,setCycleName]=useState(initialCycle.activeName??'')
  const [renameValue,setRenameValue]=useState<string|null>(null)
  const [options,setOptions]=useState<PartySimulationOptions>(()=>({duration:60,enemyLevel:105,resistance:10,fullEnergy:false,useNormals:true,cycleMode:'basic',startupCycle:[],customCycle:[],...initialCycle.settings}))
  const [cycleHistory,setCycleHistory]=useState<{past:CycleSteps[];future:CycleSteps[]}>({past:[],future:[]})
  const [result,setResult]=useState<PartyResult|null>(null)
  const [buildOpen,setBuildOpen]=useState(false)
  const [buildPopup,setBuildPopup]=useState<BuildPopup|null>(null)
  const [buildPopupBlocked,setBuildPopupBlocked]=useState(false)
  const [buildResult,setBuildResult]=useState<PartyBuildResult|null>(null)
  const [buildError,setBuildError]=useState('')
  const [progress,setProgress]=useState<number|null>(null)
  const [error,setError]=useState('')
  const [savingCard,setSavingCard]=useState<'card'|'all'|null>(null)
  const [cardStatus,setCardStatus]=useState<LocalizedText|null>(null)
  const [cycleDrag,setCycleDrag]=useState<{from:CyclePosition;before:CyclePosition|null}|null>(null)
  const cycleRows=useRef<HTMLDivElement>(null)
  const cyclePointer=useRef<{id:number;from:CyclePosition;startY:number;x:number;y:number;moved:boolean}|null>(null)
  const partyCard=useRef<HTMLDivElement>(null)
  const buildPanel=useRef<HTMLElement>(null)
  const currentRun=useRef<AbortController|null>(null)
  const running=progress!==null
  const customMode=options.cycleMode==='custom'
  const customCycle=options.customCycle??[]
  const startupCycle=options.startupCycle??[]
  const cycles:CycleSteps={startupCycle,customCycle}
  const canRunCustomCycle=customCycle.length>0&&[...startupCycle,...customCycle].every(step=>step.memberIndex!==null&&step.action!==null)
  const trimmedCycleName=cycleName.trim()
  const overwritingCycle=presetNames.includes(trimmedCycleName)
  const cycleStorageWarning=['unavailable','load-error','save-error','name-conflict','invalid-name','preset-missing'].includes(cycleStorageStatus)
  const cycleDragging=cycleDrag!==null
  const buildSteps=[...startupCycle,...customCycle]
  const incompleteStep=buildSteps.findIndex(step=>step.memberIndex===null||step.action===null)
  const buildStepCount=incompleteStep===-1?buildSteps.length:incompleteStep
  const buildVisible=buildOpen||buildPopup!==null
  useEffect(()=>{
    if(!buildPopup)return
    const popup=buildPopup.window
    const handleClose=()=>setBuildPopup(current=>current===buildPopup?null:current)
    const closePopup=()=>{if(!popup.closed)popup.close()}
    popup.addEventListener('pagehide',handleClose)
    window.addEventListener('pagehide',closePopup)
    const timer=window.setInterval(()=>{if(popup.closed)handleClose()},500)
    return ()=>{
      window.clearInterval(timer)
      popup.removeEventListener('pagehide',handleClose)
      window.removeEventListener('pagehide',closePopup)
      closePopup()
    }
  },[buildPopup])
  useEffect(()=>{
    setBuildResult(null)
    setBuildError('')
    if(!buildVisible||!customMode||!buildStepCount||running)return
    const controller=new AbortController()
    const timer=window.setTimeout(async()=>{
      try{
        const preview=await runPartyBuild(members,{...options,startupCycle:startupCycle.slice(0,buildStepCount),customCycle:customCycle.slice(0,Math.max(0,buildStepCount-startupCycle.length))},controller.signal)
        if(!controller.signal.aborted)setBuildResult(preview)
      }catch(e){if(!controller.signal.aborted)setBuildError(e instanceof Error?e.message:String(e))}
    },250)
    return ()=>{window.clearTimeout(timer);controller.abort()}
  },[buildVisible,customMode,buildStepCount,members,options,running])
  useEffect(()=>()=>currentRun.current?.abort(),[])
  useEffect(()=>{
    if(!cycleDragging)return
    let frame:number
    function autoScroll(){
      const pointer=cyclePointer.current
      const list=cycleRows.current?.getBoundingClientRect()
      if(pointer&&list&&pointer.x>=list.left&&pointer.x<=list.right){
        const edge=100
        const speed=pointer.y<edge&&list.top<edge?-12:pointer.y>window.innerHeight-edge&&list.bottom>window.innerHeight-edge?12:0
        if(speed){
          window.scrollBy({top:speed,behavior:'instant'})
          const before=getCycleDropPosition(pointer.x,pointer.y)
          setCycleDrag(previous=>previous?{...previous,before}:previous)
        }
      }
      frame=requestAnimationFrame(autoScroll)
    }
    frame=requestAnimationFrame(autoScroll)
    return ()=>cancelAnimationFrame(frame)
  },[cycleDragging])
  useEffect(()=>{
    if(customMode&&!running)return
    cyclePointer.current=null
    setCycleDrag(null)
  },[customMode,running])
  const invalidate=()=>{setResult(null);setError('')}
  function updateOption<K extends keyof PartySimulationOptions>(key:K,value:PartySimulationOptions[K]){setOptions(previous=>({...previous,[key]:value}));invalidate()}
  function updateCycle(update:Partial<PartyCycleSettings>){
    if(update.customCycle!==undefined||update.startupCycle!==undefined){
      if(!recordCycleEdit({...cycles,...update}))return
    }
    applyCycle(update)
  }
  function recordCycleEdit(next:CycleSteps){
    if(cycleSections.every(section=>next[section].length===cycles[section].length&&next[section].every((step,index)=>{
      const previous=cycles[section][index]
      return step.memberIndex===previous.memberIndex&&step.action===previous.action&&getCustomCycleRepeatCount(step)===getCustomCycleRepeatCount(previous)
    })))return false
    setCycleHistory(previous=>({past:[...previous.past,cycles],future:[]}))
    return true
  }
  function applyCycle(update:Partial<PartyCycleSettings>){
    const next:PartyCycleSettings={cycleMode:options.cycleMode??'basic',...cycles,...update}
    setOptions(previous=>({...previous,...next}));invalidate()
    // Save synchronously so a refresh or immediate party change cannot lose edits.
    if(update.customCycle===undefined&&update.startupCycle===undefined&&['unavailable','load-error'].includes(cycleStorageStatus))return
    setCycleStorageStatus(savePartyCycle(characters,Boolean(demoMode),next,activePresetName))
  }
  function undoCycle(){
    const previous=cycleHistory.past.at(-1)
    if(!previous||running||cyclePointer.current)return
    setCycleHistory({past:cycleHistory.past.slice(0,-1),future:[cycles,...cycleHistory.future]})
    applyCycle(previous)
  }
  function redoCycle(){
    const next=cycleHistory.future[0]
    if(!next||running||cyclePointer.current)return
    setCycleHistory({past:[...cycleHistory.past,cycles],future:cycleHistory.future.slice(1)})
    applyCycle(next)
  }
  function saveNamedCycle(){
    if(running||!trimmedCycleName)return
    const saved=saveNamedPartyCycle(characters,Boolean(demoMode),trimmedCycleName,{cycleMode:'custom',...cycles})
    setCycleStorageStatus(saved.status)
    if(saved.presetNames){
      setPresetNames(saved.presetNames)
      setActivePresetName(trimmedCycleName)
      setSelectedPreset(trimmedCycleName)
      setCycleName(trimmedCycleName)
      setRenameValue(null)
    }
  }
  function restoreNamedCycle(){
    if(running||!selectedPreset)return
    const loaded=loadNamedPartyCycle(characters,Boolean(demoMode),selectedPreset)
    if(!loaded.settings){setCycleStorageStatus(loaded.status);return}
    const settings=loaded.settings
    recordCycleEdit(settings)
    setOptions(previous=>({...previous,...settings}));invalidate()
    setPresetNames(loaded.presetNames)
    setActivePresetName(selectedPreset)
    setCycleName(selectedPreset)
    setRenameValue(null)
    const status=savePartyCycle(characters,Boolean(demoMode),settings,selectedPreset)
    setCycleStorageStatus(status==='saved'?'restored':status)
  }
  function renameSelectedCycle(){
    if(running||!selectedPreset||renameValue===null)return
    const newName=renameValue.trim()
    const changed=renameNamedPartyCycle(characters,Boolean(demoMode),selectedPreset,newName)
    setCycleStorageStatus(changed.status)
    if(changed.presetNames)setPresetNames(changed.presetNames)
    if(changed.status==='preset-renamed'){
      if(activePresetName===selectedPreset)setActivePresetName(newName)
      if(trimmedCycleName===selectedPreset)setCycleName(newName)
      setSelectedPreset(newName)
      setRenameValue(null)
    }else if(changed.status==='preset-missing'){
      setSelectedPreset('')
      setRenameValue(null)
    }
  }
  function deleteSelectedCycle(){
    if(running||!selectedPreset)return
    if(!window.confirm(tr(`'${selectedPreset}' 싸이클을 삭제할까요?`,`Delete the saved cycle '${selectedPreset}'?`,`保存されたサイクル「${selectedPreset}」を削除しますか？`)))return
    const changed=deleteNamedPartyCycle(characters,Boolean(demoMode),selectedPreset)
    setCycleStorageStatus(changed.status)
    if(changed.presetNames)setPresetNames(changed.presetNames)
    if(changed.status==='preset-deleted'||changed.status==='preset-missing'){
      if(activePresetName===selectedPreset)setActivePresetName(undefined)
      if(trimmedCycleName===selectedPreset)setCycleName('')
      setSelectedPreset('')
      setRenameValue(null)
    }
  }
  function updateCycleStep(section:CycleSection,index:number,step:CustomCycleStep){
    const next={...step,repeatCount:isRepeatableCustomCycleAction(step.action)?getCustomCycleRepeatCount(step):undefined}
    updateCycle({[section]:cycles[section].map((row,i)=>i===index?next:row)})
  }
  function addCycleStep(section:CycleSection){
    updateCycle({[section]:[...cycles[section],{memberIndex:null,action:null}]})
  }
  function moveCycleStep(from:CyclePosition,before:CyclePosition){
    const to=before.index-(from.section===before.section&&before.index>from.index?1:0)
    if(from.section===before.section&&from.index===to)return
    const source=[...cycles[from.section]]
    const [step]=source.splice(from.index,1)
    if(!step)return
    const destination=from.section===before.section?source:[...cycles[before.section]]
    destination.splice(to,0,step)
    updateCycle({[from.section]:source,[before.section]:destination})
  }
  function getCycleDropPosition(x:number,y:number):CyclePosition|null{
    const container=cycleRows.current
    if(!container)return null
    for(const section of cycleSections){
      const list=container.querySelector<HTMLElement>(`[data-cycle-section="${section}"]`)
      if(!list)continue
      const bounds=list.getBoundingClientRect()
      if(x<bounds.left||x>bounds.right||y<bounds.top-16||y>bounds.bottom+16)continue
      const rows=Array.from(list.children)
      const before=rows.findIndex(row=>{
        const bounds=row.getBoundingClientRect()
        return y<bounds.top+bounds.height/2
      })
      return {section,index:before===-1?rows.length:before}
    }
    return null
  }
  function startCycleDrag(event:React.PointerEvent<HTMLButtonElement>,section:CycleSection,index:number){
    if(running||!event.isPrimary||event.button!==0)return
    cyclePointer.current={id:event.pointerId,from:{section,index},startY:event.clientY,x:event.clientX,y:event.clientY,moved:false}
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  function moveCycleDrag(event:React.PointerEvent<HTMLButtonElement>){
    const pointer=cyclePointer.current
    if(!pointer||pointer.id!==event.pointerId)return
    if(!pointer.moved&&Math.abs(event.clientY-pointer.startY)<5)return
    pointer.moved=true
    pointer.x=event.clientX
    pointer.y=event.clientY
    setCycleDrag({from:pointer.from,before:getCycleDropPosition(event.clientX,event.clientY)})
  }
  function finishCycleDrag(event:React.PointerEvent<HTMLButtonElement>){
    const pointer=cyclePointer.current
    if(!pointer||pointer.id!==event.pointerId)return
    const before=getCycleDropPosition(event.clientX,event.clientY)
    if(pointer.moved&&before!==null&&!running)moveCycleStep(pointer.from,before)
    cancelCycleDrag(event)
  }
  function cancelCycleDrag(event:React.PointerEvent<HTMLButtonElement>){
    if(cyclePointer.current?.id!==event.pointerId)return
    cyclePointer.current=null
    setCycleDrag(null)
  }
  function moveCycleStepWithKeyboard(event:React.KeyboardEvent<HTMLButtonElement>,section:CycleSection,index:number){
    if(running||cyclePointer.current||!['ArrowUp','ArrowDown'].includes(event.key))return
    event.preventDefault()
    const up=event.key==='ArrowUp'
    const to=index+(up?-1:1)
    let target:CyclePosition
    if(to>=0&&to<cycles[section].length)target={section,index:up?to:to+1}
    else if(up&&section==='customCycle')target={section:'startupCycle',index:startupCycle.length}
    else if(!up&&section==='startupCycle')target={section:'customCycle',index:0}
    else return
    moveCycleStep({section,index},target)
    const focusIndex=target.section===section?to:target.index
    requestAnimationFrame(()=>cycleRows.current?.querySelector(`[data-cycle-section="${target.section}"]`)?.querySelectorAll<HTMLButtonElement>('.party-cycle-grip')[focusIndex]?.focus())
  }
  function updateMember(index:number,update:Partial<Pick<PartyMemberOptions,'talents'|'combatRole'>>){setMembers(previous=>previous.map((member,i)=>i===index?{...member,...update}:member));invalidate()}
  function updateTalent(index:number,key:keyof TalentLevels,value:number){updateMember(index,{talents:{...members[index].talents,[key]:integer(value,1,10)}})}
  function openCombatBuild(){
    setBuildOpen(true)
    buildPanel.current?.scrollIntoView({behavior:'smooth',block:'start'})
    buildPanel.current?.querySelector('button')?.focus({preventScroll:true})
  }
  function openBuildPopup(){
    if(buildPopup&&!buildPopup.window.closed){buildPopup.window.focus();return}
    const popup=window.open('','_blank','popup,width=780,height=850')
    if(!popup){setBuildPopupBlocked(true);return}
    const popupDocument=popup.document
    popupDocument.title=tr('전투 빌드','Combat build','戦闘ビルド')
    popupDocument.documentElement.lang=document.documentElement.lang
    const viewport=popupDocument.createElement('meta')
    viewport.name='viewport'
    viewport.content='width=device-width, initial-scale=1'
    popupDocument.head.appendChild(viewport)
    for(const stylesheet of document.querySelectorAll<HTMLStyleElement|HTMLLinkElement>('style,link[rel="stylesheet"]')){
      const copy=stylesheet.cloneNode(true) as HTMLElement
      if(stylesheet instanceof HTMLLinkElement)copy.setAttribute('href',stylesheet.href)
      popupDocument.head.appendChild(copy)
    }
    const container=popupDocument.createElement('div')
    container.className='party-build-popup dps-page'
    popupDocument.body.appendChild(container)
    setBuildPopupBlocked(false)
    setBuildPopup({window:popup,container})
  }
  async function savePartyCard(mode:'card'|'all'){
    if(!partyCard.current||savingCard||(mode==='all'&&!result))return
    flushSync(()=>{setSavingCard(mode);setCardStatus(null)})
    try{
      const url=await toPng(partyCard.current,{pixelRatio:2,backgroundColor:'#101620'})
      const link=document.createElement('a')
      link.href=url;link.download=`TeyTey-${demoMode?'demo-':''}party-${mode==='all'?'all-':''}${Date.now()}.png`;link.click()
      setCardStatus(mode==='all'?['전체 이미지 저장 완료','Full image saved','全体画像を保存しました']:['파티 카드 저장 완료','Party card saved','パーティカードを保存しました'])
    }catch{
      setCardStatus(mode==='all'?['전체 이미지 저장에 실패했습니다.','Could not save the full image.','全体画像を保存できませんでした。']:['파티 카드 저장에 실패했습니다. 이미지 서버 연결을 확인하세요.','Could not save the party card. Check the image server connection.','パーティカードを保存できませんでした。画像サーバーへの接続を確認してください。'])
    }finally{setSavingCard(null)}
  }
  async function measure(){
    if(running||currentRun.current||(customMode&&!canRunCustomCycle))return
    setResult(null);setError('');setProgress(0)
    const controller=new AbortController();currentRun.current=controller
    try{
      const measured=await runPartyEngine(members,options,p=>setProgress(p.completed),controller.signal)
      if(!controller.signal.aborted)setResult(measured)
    }catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:String(e))}
    finally{if(currentRun.current===controller){currentRun.current=null;setProgress(null)}}
  }
  const charactersByKey=new Map(characters.map(character=>[getCombatCharacter(character)?.key,character]))
  const memberName=(key:string)=>name('characters',charactersByKey.get(key)?.id)
  const memberColor=(key:string)=>color(charactersByKey.get(key)?.element??'')
  const reactionName=(key:string)=>localizeDamageSource(key,tr)
  const coverageWarnings=characters.flatMap(character=>{
    const coverage=getEquipmentCoverage(character)
    return [...coverage.unsupportedSets,...coverage.partialSets].map(id=>({character:character.id,id}))
  })
  const max=result?Math.max(1,result.total,...result.timeline.map(point=>point.damage)):1
  const fieldStarts=result?[{time:0,key:getCombatCharacter(characters[0])!.key},...result.events.filter(event=>event.action==='swap').map(({time,key})=>({time,key}))]:[]
  const events=result?.events.filter(event=>event.action!=='swap')??[]
  const reactionCount=result?.reactions.reduce((sum,reaction)=>sum+reaction.count,0)??0
  const metrics=[
    [tr('파티 평균 DPS','Party average DPS','パーティ平均DPS'),result?format(result.dps):'—'],
    [tr('총 피해량','Total damage','合計ダメージ'),result?format(result.total):'—'],
    [tr('측정 시간','Duration','測定時間'),`${result?.duration??options.duration}s`],
  ] as const
  const renderActionLog=(events:PartyBuildResult['events'],buildLog=false)=><div className={buildLog?'dps-log party-build-log':'dps-log'}>{events.map((event,index)=>{
    const skippedE=event.action==='E-skip'
    const skippedQ=event.action==='Q-skip'
    const skipped=skippedE||skippedQ
    let label:string=event.action
    if(skipped){
      const skippedLabel=skippedE?tr('E 건너뜀','E skipped','Eスキップ'):tr('Q 건너뜀','Q skipped','Qスキップ')
      label=buildLog?skippedLabel:`${skippedLabel} (${tr(`${event.stepNumber}번 행동`,`Step ${event.stepNumber}`,`${event.stepNumber}番目の行動`)})`
    }else if(event.action==='normal'||event.action==='charge'||event.action==='swap'){
      const actionLabel=customCycleActions[event.action]
      label=tr(actionLabel[0],actionLabel[1],actionLabel[2])
    }else if(event.action==='specialCharge'){
      label=tr('특수 강공격','Special charged attack','特殊重撃')
    }else if(event.action==='highPlunge'||event.action==='lowPlunge'){
      label=event.action==='highPlunge'?tr('높은 낙하 공격','High plunging attack','高空落下攻撃'):tr('낮은 낙하 공격','Low plunging attack','低空落下攻撃')
    }
    const reasons:string[]=[]
    if(skipped&&(event.cooldownFrames??0)>0){
      const seconds=(event.cooldownFrames!/60).toFixed(2)
      reasons.push(tr(`쿨타임 ${seconds}초 남음`,`Cooldown: ${seconds}s remaining`,`クールタイム残り${seconds}秒`))
    }
    if(skippedQ&&event.cost>0&&event.energy<event.cost)reasons.push(tr('원소 에너지 부족','Insufficient elemental energy','元素エネルギー不足'))
    if(skipped&&!reasons.length)reasons.push(tr('발동 조건 미충족','Cast unavailable','発動条件未達'))
    const resource=partyBuildResources[event.key]
    if(resource){
      reasons.push(`${tr(...resource.label)} ${event.resourceValue?.toFixed(1)??'—'} / ${resource.maximum}`)
    }else if(buildLog){
      reasons.push(`${tr('현재 원소 에너지','Current elemental energy','現在の元素エネルギー')} ${event.energy.toFixed(1)} / ${event.cost}`)
    }else if((event.action==='E'||event.action==='Q'||skippedQ)&&event.cost>0){
      reasons.push(`${skippedQ?tr('확인 시 에너지','Energy at check','確認時エネルギー'):tr('사용 직전 에너지','Energy before cast','使用直前エネルギー')} ${event.energy.toFixed(1)} / ${event.cost}`)
    }
    return <div key={index}>{buildLog&&<span className="party-build-log-step">{event.stepNumber===undefined?'—':tr(`${event.stepNumber}번`,`#${event.stepNumber}`,`${event.stepNumber}番`)}</span>}<strong>{event.time.toFixed(2)}s</strong><span style={{color:memberColor(event.key)}}>{memberName(event.key)} · {label}</span>{reasons.length>0&&<small>{reasons.join(' · ')}</small>}</div>
  })}</div>
  const buildEvents=buildResult?.events.filter(event=>event.action!=='swap')??[]
  const renderBuildLog=()=>!customMode?<p className="party-rotation-note">{tr('커스텀 싸이클에서 행동을 추가하면 전투 기록이 표시됩니다.','Add actions in a custom cycle to view the combat log.','カスタムサイクルで行動を追加すると戦闘履歴が表示されます。')}</p>:<>
    <p className="party-rotation-note">{tr('시동 싸이클을 한 번 실행하고 측정 시간까지 반복 싸이클을 반복한 대표 샘플입니다. 행동을 편집하면 자동 갱신됩니다.','Sample of one startup cycle followed by repeating cycles for the configured duration. Updates automatically when actions are edited.','始動サイクルを1回実行し、測定時間まで反復サイクルを繰り返すサンプルです。行動の編集時に自動更新されます。')}</p>
    {!buildStepCount?<p className="party-rotation-note">{tr('캐릭터와 행동을 선택하세요.','Select a character and action.','キャラクターと行動を選択してください。')}</p>:running?<p role="status" className="party-rotation-note">{tr('DPS 측정 중…','DPS simulation in progress…','DPS測定中…')}</p>:buildError?<p className="dps-warning" role="alert">{buildError}</p>:!buildResult?<p role="status" className="party-rotation-note">{tr('전투 빌드 계산 중…','Calculating combat build…','戦闘ビルド計算中…')}</p>:buildEvents.length?renderActionLog(buildEvents,true):<p className="party-rotation-note">{tr('행동 기록 없음','No action records','行動履歴なし')}</p>}
    {incompleteStep!==-1&&buildStepCount>0&&<p className="party-rotation-note">{tr(`${incompleteStep+1}번 행동부터 설정을 완료하면 이어서 표시됩니다.`,`Complete step ${incompleteStep+1} to view subsequent actions.`,`${incompleteStep+1}番目の行動を設定すると続きが表示されます。`)}</p>}
  </>
  const renderResults=(expanded=false)=>result&&<>
      <section className="card"><h2 className="section-title">{tr('시간별 누적 피해와 교대','Cumulative damage and swaps','累積ダメージと交代')}</h2><div className="dps-chart"><svg viewBox="0 0 700 200" role="img" aria-label={tr('시간별 누적 파티 피해량','Party cumulative damage over time','時間別パーティ累積ダメージ')} preserveAspectRatio="none"><path d="M 0 199 H 700 M 0 100 H 700 M 0 1 H 700" stroke="#485568" strokeDasharray="5 5" fill="none"/><polyline points={result.timeline.map(point=>`${point.time/result.duration*700},${199-point.damage/max*198}`).join(' ')} stroke="#e9bc83" strokeWidth="3" fill="none"/></svg><div className="party-field-timeline" aria-label={tr('대표 전투 교대 타임라인','Sample field-time timeline','代表戦闘の交代タイムライン')}>{fieldStarts.map((start,index)=>{const end=fieldStarts[index+1]?.time??result.duration;return <span key={index} style={{flexGrow:Math.max(0,end-start.time),background:memberColor(start.key)}} title={`${memberName(start.key)} · ${start.time.toFixed(1)}–${end.toFixed(1)}s`}/>})}</div><div className="dps-chart-label"><span>0s</span><span className="damage-legend">● {tr('평균 누적 피해','Mean cumulative damage','平均累積ダメージ')}</span><span>{result.duration}s</span></div><div className="party-chart-legend">{characters.map(character=><span key={character.id}><i style={{background:color(character.element)}}/>{name('characters',character.id)}</span>)}</div></div></section>
      <section className="card"><h2 className="section-title">{tr('캐릭터별 피해량과 행동 횟수','Damage and actions by character','キャラクター別ダメージと行動回数')}</h2><div className="party-result-scroll"><table className="dps-breakdown party-result-table"><thead><tr><th>{tr('캐릭터','Character','キャラクター')}</th><th>DPS</th><th>{tr('총 피해량','Damage','ダメージ')}</th><th>{tr('비중','Share','割合')}</th><th>{tr('필드 시간','Field time','出場時間')}</th><th>N / E / Q</th></tr></thead><tbody>{result.members.map(member=>{const share=result.total?member.damage/result.total*100:0;return <tr key={member.key}><th><span className="dps-breakdown-name" style={{'--element':memberColor(member.key)} as React.CSSProperties}><span className="dot"/>{memberName(member.key)}</span></th><td>{format(member.dps)}</td><td>{format(member.damage)}</td><td><div className="party-share"><span>{share.toFixed(1)}%</span><i style={{width:`${Math.min(100,share)}%`,background:memberColor(member.key)}}/></div></td><td>{member.fieldTime.toFixed(1)}s</td><td>{average(member.castCounts.N)} / {average(member.castCounts.E)} / {average(member.castCounts.Q)}</td></tr>})}</tbody></table></div></section>
      <section className="card"><h2 className="section-title">{tr('원소 반응','Elemental reactions','元素反応')} <span className="dps-count">{average(reactionCount)} {tr('회 평균','avg.','回平均')}</span></h2>{result.reactions.length?<div className="party-reactions">{result.reactions.map(reaction=><div key={reaction.name}><strong>{reactionName(reaction.name)}</strong><span>{average(reaction.count)} {tr('회','times','回')}</span><small>{result.members.flatMap(member=>member.reactions.filter(r=>r.name===reaction.name).map(r=>`${memberName(member.key)} ${average(r.count)}`)).join(' · ')}</small></div>)}</div>:<p className="party-rotation-note">{tr('이번 전투에서는 원소 반응이 발생하지 않았습니다.','No elemental reactions occurred in this simulation.','この戦闘では元素反応が発生しませんでした。')}</p>}</section>
      <section className="card"><h2 className="section-title">{tr('E/Q 사용 기록 (대표 샘플)','E/Q casts (sample)','E/Q使用履歴（サンプル）')}</h2>{renderActionLog(events)}</section>
      <section className="card"><h2 className="section-title">{tr('피해원별 상세 피해량','Detailed damage sources','ダメージ源の詳細')}</h2><div className="party-source-details">{result.members.map(member=><details key={member.key} open={expanded||undefined}><summary>{memberName(member.key)} <strong>{format(member.damage)}</strong></summary><table className="dps-breakdown dps-source-table"><thead><tr><th>{tr('피해원','Damage source','ダメージ源')}</th><th>{tr('적중 횟수','Hits','命中回数')}</th><th>{tr('피해량','Damage','ダメージ')}</th></tr></thead><tbody>{member.sources.map(source=>{const label=localizeCharacterDamageSource(source,tr,member.key);return <tr key={source.name}><th title={label}>{label}</th><td>{average(source.hits)}</td><td>{format(source.damage)}</td></tr>})}</tbody></table></details>)}</div></section>
    </>
  return <div className="dps-page">
    <div className="dps-heading"><button className="back-button" onClick={onBack}><ArrowLeft size={17}/>{tr('모든 캐릭터','All characters','全キャラクター')}</button><h1>{tr('파티 DPS','Party DPS','パーティDPS')}</h1><p>{tr('선택 순서에 따라 교대하며 스킬, 원소 반응, 파티 버프와 원소 공명을 계산합니다.','Calculate skills, elemental reactions, party buffs and resonance with ordered character swaps.','選択順に交代し、スキル・元素反応・パーティバフ・元素共鳴を計算します。')}</p></div>
    <section className="card">
      <div className="dps-panel-heading"><h2 className="section-title"><Repeat2 size={18}/>{tr('딜 사이클','Rotation','ローテーション')} <span className="dps-count">{members.length} / 4</span></h2><div className="party-card-actions"><button type="button" className="party-build-jump" aria-controls="party-build-panel" onClick={openCombatBuild}><Swords size={16}/>{tr('전투 빌드','Combat build','戦闘ビルド')}<ChevronDown size={15}/></button><button onClick={()=>void savePartyCard('card')} disabled={savingCard!==null}><ArrowDownToLine size={16}/>{savingCard==='card'?tr('저장 중…','Saving…','保存中…'):tr('파티 카드 저장','Save party card','パーティカードを保存')}</button><button onClick={()=>void savePartyCard('all')} disabled={savingCard!==null||!result}><ArrowDownToLine size={16}/>{savingCard==='all'?tr('저장 중…','Saving…','保存中…'):tr('모두 저장','Save all','すべて保存')}</button><button onClick={onEdit}>{tr('파티 변경','Change party','パーティ変更')}</button></div></div>
      {cardStatus&&<p className="notice" role="status">{tr(...cardStatus)}</p>}
      <PartyCard members={members} metrics={metrics} tr={tr} name={name} color={color} captureRef={partyCard}>
        {savingCard==='all'&&<div className="dps-page party-card-report">
          <section className="card">
            <h2 className="section-title"><Repeat2 size={18}/>{tr('딜 사이클','Rotation','ローテーション')} · {customMode?tr('커스텀 싸이클','Custom cycle','カスタムサイクル'):tr('기본 싸이클','Basic cycle','基本サイクル')}</h2>
            <div className="party-report-rotation">
              {members.map((member,index)=>{
                const role=getPartyMemberRole(member)
                return <div key={member.character.id}>
                  <strong style={{color:color(member.character.element)}}>{index+1}. {name('characters',member.character.id)}</strong>
                  {role&&<small>{role==='main'?tr('메인딜','Main DPS','メインDPS'):role==='sub'?tr('서브딜','Sub DPS','サブDPS'):tr('서포터','Support','サポート')}</small>}
                  {!customMode&&<span>{tr(...getPartyAttackPattern(member.character,options.useNormals,role))}</span>}
                </div>
              })}
            </div>
            {customMode&&<div className="party-cycle-sections">
              {cycleSections.map(section=><section className="party-cycle-section" key={section}>
                <h4>{section==='startupCycle'?tr('시동 싸이클','Startup cycle','始動サイクル'):tr('반복 싸이클','Repeating cycle','反復サイクル')}</h4>
                <ol className="party-report-steps" start={section==='customCycle'?startupCycle.length+1:1}>
                  {cycles[section].map((step,index)=><li key={index}>
                    <strong>{step.memberIndex===null?'—':name('characters',members[step.memberIndex]?.character.id)}</strong> · {step.action===null?'—':tr(customCycleActions[step.action][0],customCycleActions[step.action][1],customCycleActions[step.action][2])}{isRepeatableCustomCycleAction(step.action)&&` ×${getCustomCycleRepeatCount(step)}`}
                  </li>)}
                </ol>
                {!cycles[section].length&&<small>—</small>}
              </section>)}
            </div>}
          </section>
          <section className="card">
            <h2 className="section-title"><SlidersHorizontal size={18}/>{tr('전투 조건','Combat conditions','戦闘条件')}</h2>
            <dl className="dps-conditions">
              <div><dt>{tr('측정 시간 (초)','Duration (s)','測定時間 (秒)')}</dt><dd>{options.duration}s</dd></div>
              <div><dt>{tr('적 레벨','Enemy level','敵レベル')}</dt><dd>{options.enemyLevel}</dd></div>
              <div><dt>{tr('적 내성 (%)','Enemy RES (%)','敵耐性 (%)')}</dt><dd>{options.resistance}%</dd></div>
              <div><dt>{tr('파티 전원 원소 에너지 가득 충전','Start all members with full energy','全員の元素エネルギー満タンで開始')}</dt><dd>{options.fullEnergy?tr('사용','On','オン'):tr('미사용','Off','オフ')}</dd></div>
              {!customMode&&<div><dt>{tr('스킬 사이 일반/강공격 사용','Use normal/charged attacks between skills','スキル間に通常・重撃を使用')}</dt><dd>{options.useNormals?tr('사용','On','オン'):tr('미사용','Off','オフ')}</dd></div>}
            </dl>
          </section>
          {renderResults(true)}
        </div>}
      </PartyCard>
      <fieldset className="dps-fieldset" disabled={running}>
        <div className="party-cycle-mode" role="group" aria-label={tr('싸이클 방식','Rotation mode','ローテーション方式')}>
          <button type="button" aria-pressed={!customMode} onClick={()=>updateCycle({cycleMode:'basic'})}>{tr('기본 싸이클','Basic cycle','基本サイクル')}</button>
          <button type="button" aria-pressed={customMode} onClick={()=>updateCycle({cycleMode:'custom'})}>{tr('커스텀 싸이클','Custom cycle','カスタムサイクル')}</button>
        </div>
      </fieldset>
      {!customMode&&cycleStorageWarning&&<p className="dps-warning" role="status">{tr(...cycleStorageLabels[cycleStorageStatus])}</p>}
      {!customMode&&<div className="party-rotation-summary" aria-label={tr('로테이션 순서','Rotation order','ローテーション順')}>
        {members.map(({character},index)=><React.Fragment key={character.id}><span style={{'--member-color':color(character.element)} as React.CSSProperties}><b>{index+1}</b>{name('characters',character.id)}</span>{index<members.length-1&&<ArrowRight size={16}/>}</React.Fragment>)}<Repeat2 size={17}/>
      </div>}
      <fieldset className="dps-fieldset" disabled={running}>
        <div className="party-settings-grid">
          {members.map((member,index)=>{
            const {character,talents}=member
            const combatRole=getPartyMemberRole(member)
            const availableRoles=getPartyRoles(character)
            const skillFormRole=character.id===MAVUIKA_ID||character.id===ANASTASYA_ID
            const original=initialTalentLevels(character)
            const modified=talentFields.some(({key})=>original[key]!==talents[key])
            return <article className="party-combat-member" key={character.id} style={{'--element':color(character.element)} as React.CSSProperties}>
              <div className="party-member-header"><div className="party-member-avatar" data-rarity={character.rarity}>{character.icon?<img src={character.icon} alt=""/>:<Sparkles size={26}/>}<span>{index+1}</span></div><div><h3>{name('characters',character.id)}</h3><small>Lv. {character.level} · C{character.actived_constellation_num}</small><p>{name('weapons',character.weapon?.id)} · R{character.weapon?.affix_level??'—'}</p></div></div>
              {combatRole&&<label className="party-role-control">{tr('전투 역할','Combat role','戦闘ロール')}<select value={combatRole} disabled={availableRoles.length===1} onChange={e=>{const role=availableRoles.find(value=>value===e.target.value);if(role)updateMember(index,{combatRole:role})}}>
                {availableRoles.includes('main')&&<option value="main">{skillFormRole?tr('메인딜 (E 홀드)','Main DPS (hold E)','メインDPS（E長押し）'):tr('메인딜','Main DPS','メインDPS')}</option>}
                {availableRoles.includes('sub')&&<option value="sub">{skillFormRole?tr('서브딜 (E 짧게 누르기)','Sub DPS (tap E)','サブDPS（E短押し）'):tr('서브딜','Sub DPS','サブDPS')}</option>}
                {availableRoles.includes('support')&&<option value="support">{skillFormRole?tr('서포터 (E 짧게 누르기)','Support (tap E)','サポート（E短押し）'):tr('서포터','Support','サポート')}</option>}
              </select></label>}
              {!customMode&&<div className="party-attack-pattern">
                <span className="party-attack-pattern-label">{combatRole==='support'?tr('지원 패턴','Support pattern','支援パターン'):tr('공격 패턴','Attack pattern','攻撃パターン')}</span>
                <p>{tr(...getPartyAttackPattern(character,options.useNormals,combatRole))}</p>
              </div>}
              <div className="party-member-talents">{talentFields.map(({key,label,abbreviation})=><label key={key} title={tr(...label)}>{abbreviation}<input aria-label={name('characters',character.id)+' '+tr(...label)} type="number" min={1} max={10} value={talents[key]} onChange={e=>updateTalent(index,key,Number(e.target.value))}/></label>)}</div>
              <div className="party-talent-footer"><small>{modified?tr('수동 설정','Manual levels','手動設定'):demoMode?tr('체험 특성','Demo talents','体験天賦'):character.talents?tr('동기화 특성','Synced talents','同期天賦'):tr('기본 특성 8','Default talents 8','初期天賦8')}</small><button type="button" className="talent-reset" disabled={!modified} onClick={()=>updateMember(index,{talents:{...original}})}>{tr('복원','Restore','復元')}</button></div>
            </article>
          })}
        </div>
      </fieldset>
      {customMode&&<fieldset className="dps-fieldset party-custom-cycle" disabled={running}>
        <div className="party-cycle-heading"><h3 className="section-title">{tr('전투 시나리오','Combat scenario','戦闘シナリオ')}</h3><small role="status" className={cycleStorageWarning?'party-cycle-storage-warning':'party-cycle-storage-status'}>{tr(...cycleStorageLabels[cycleStorageStatus])}</small></div>
        <div className="party-cycle-presets">
          <div className="party-cycle-preset-group">
            <label>{tr('저장된 싸이클','Saved cycles','保存されたサイクル')}<select value={selectedPreset} onChange={e=>{setSelectedPreset(e.target.value);setRenameValue(null)}}>
              <option value="">{presetNames.length?tr('싸이클 선택','Choose a cycle','サイクルを選択'):tr('저장된 싸이클 없음','No saved cycles','保存されたサイクルなし')}</option>
              {[...presetNames].sort((a,b)=>a.localeCompare(b,'ko')).map(preset=><option key={preset} value={preset}>{preset}</option>)}
            </select></label>
            <div className="party-cycle-preset-actions">
              <button type="button" disabled={!selectedPreset} onClick={restoreNamedCycle}>{tr('불러오기','Load','読み込む')}</button>
              <button type="button" disabled={!selectedPreset} onClick={()=>setRenameValue(selectedPreset)}>{tr('이름 변경','Rename','名前を変更')}</button>
              <button type="button" className="party-cycle-delete" disabled={!selectedPreset} onClick={deleteSelectedCycle}><Trash2 size={15}/>{tr('싸이클 삭제','Delete cycle','サイクルを削除')}</button>
            </div>
          </div>
          {renameValue!==null&&<div className="party-cycle-preset-group party-cycle-rename">
            <label>{tr('변경할 이름','New name','新しい名前')}<input type="text" value={renameValue} onChange={e=>setRenameValue(e.target.value)} autoFocus onKeyDown={e=>{if(e.key==='Enter'&&renameValue.trim()&&renameValue.trim()!==selectedPreset){e.preventDefault();renameSelectedCycle()}else if(e.key==='Escape')setRenameValue(null)}}/></label>
            <div className="party-cycle-preset-actions"><button type="button" disabled={!renameValue.trim()||renameValue.trim()===selectedPreset} onClick={renameSelectedCycle}>{tr('변경 완료','Apply name','変更する')}</button><button type="button" onClick={()=>setRenameValue(null)}>{tr('취소','Cancel','キャンセル')}</button></div>
          </div>}
          <div className="party-cycle-preset-group">
            <label>{tr('싸이클 이름','Cycle name','サイクル名')}<input type="text" value={cycleName} onChange={e=>setCycleName(e.target.value)} placeholder={tr('저장할 싸이클 이름','Name for this cycle','保存するサイクル名')}/></label>
            <button type="button" disabled={!trimmedCycleName} onClick={saveNamedCycle}>{overwritingCycle?tr('덮어쓰기','Overwrite','上書き'):tr('저장','Save','保存')}</button>
          </div>
          <small>{tr('현재 편집 내용은 자동 저장됩니다. 이름으로 저장한 싸이클을 변경하려면 다시 저장하거나 새 이름을 입력해 별도로 저장하세요.','The current draft is autosaved. Save again to update a named cycle, or enter a new name to save a separate cycle.','現在の編集内容は自動保存されます。名前付きサイクルを更新するには再保存し、新しい名前を入力すると別のサイクルとして保存できます。')}</small>
        </div>
        <p className="party-rotation-note">{tr('시동 싸이클은 처음 한 번만 실행하고, 이후 반복 싸이클을 계속 실행합니다. 캐릭터가 달라지면 자동으로 교대하며, 사용할 수 없는 행동은 건너뜁니다.','The startup cycle runs once, then the repeating cycle loops. The party automatically swaps characters and skips unavailable actions.','始動サイクルを最初に一度だけ実行し、その後は反復サイクルを繰り返します。キャラクターは自動で交代し、使用できない行動はスキップします。')}</p>
        <div className="party-cycle-toolbar">
          <p className="party-cycle-hint">{tr('왼쪽 핸들을 드래그해 행동 순서를 변경하거나 다른 싸이클로 옮길 수 있습니다.','Drag the handles on the left to reorder actions or move them between cycles.','左のハンドルをドラッグして行動順を変更したり、別のサイクルに移動したりできます。')}</p>
          <div className="party-cycle-history" role="group" aria-label={tr('편집 기록','Edit history','編集履歴')}>
            <button type="button" disabled={!cycleHistory.past.length||running||cycleDragging} onClick={undoCycle} title={tr('실행 취소','Undo','元に戻す')}><Undo2 size={20}/>{tr('뒤로','Undo','元に戻す')}</button>
            <button type="button" disabled={!cycleHistory.future.length||running||cycleDragging} onClick={redoCycle} title={tr('다시 실행','Redo','やり直し')}><Redo2 size={20}/>{tr('앞으로','Redo','やり直し')}</button>
          </div>
        </div>
        <div className="party-cycle-sections" ref={cycleRows}>
          {cycleSections.map(section=>{
            const steps=cycles[section]
            const offset=section==='customCycle'?startupCycle.length:0
            const before=cycleDrag?.before?.section===section?cycleDrag.before.index:null
            const from=cycleDrag?.from.section===section?cycleDrag.from.index:null
            return <section className="party-cycle-section" key={section}>
              <h4>{section==='startupCycle'?tr('시동 싸이클','Startup cycle','始動サイクル'):tr('반복 싸이클','Repeating cycle','反復サイクル')}</h4>
              <div className={'party-cycle-rows'+(steps.length===0&&before===0?' empty-drop':'')} data-cycle-section={section}>
              {steps.map((step,index)=><div className={'party-cycle-row'+(from===index?' dragging':'')+(before===index&&from!==index&&(from===null||from+1!==index)?' drop-before':'')+(before===steps.length&&index===steps.length-1&&from!==index?' drop-after':'')} key={index}>
                <div className="party-cycle-order"><button type="button" className="party-cycle-grip" aria-label={`${offset+index+1}. ${tr('행동 순서 변경 (위/아래 방향키)','Reorder action (up/down arrows)','行動順を変更（上下矢印キー）')}`} title={tr('드래그하여 순서 변경','Drag to reorder','ドラッグして並べ替え')} onPointerDown={event=>startCycleDrag(event,section,index)} onPointerMove={moveCycleDrag} onPointerUp={finishCycleDrag} onPointerCancel={cancelCycleDrag} onLostPointerCapture={cancelCycleDrag} onKeyDown={event=>moveCycleStepWithKeyboard(event,section,index)} onDragStart={event=>event.preventDefault()}><GripVertical size={18}/></button><span className="party-cycle-number">{offset+index+1}</span></div>
                <select aria-label={`${offset+index+1}. ${tr('캐릭터','Character','キャラクター')}`} value={step.memberIndex??''} onChange={e=>{const memberIndex=Number(e.target.value);const character=members[memberIndex].character;const actions=getCustomCycleActions(character);updateCycleStep(section,index,{...step,memberIndex,action:step.action===null||actions.includes(step.action)?step.action:getDefaultCustomCycleAction(character)})}}>
                  <option value="" disabled></option>
                  {members.map(({character},i)=><option key={character.id} value={i}>{name('characters',character.id)}</option>)}
                </select>
                <ArrowRight className="party-cycle-arrow" size={16}/>
                <div className="party-cycle-action-control">
                  <select aria-label={`${offset+index+1}. ${tr('행동','Action','行動')}`} value={step.action??''} disabled={step.memberIndex===null} onChange={e=>updateCycleStep(section,index,{...step,action:e.target.value as CustomCycleAction})}>
                    <option value="" disabled></option>
                    {step.memberIndex!==null&&getCustomCycleActions(members[step.memberIndex].character).map(action=><option key={action} value={action}>{tr(customCycleActions[action][0],customCycleActions[action][1],customCycleActions[action][2])}</option>)}
                  </select>
                  {isRepeatableCustomCycleAction(step.action)&&<label className="party-cycle-repeat"><input type="number" min={1} max={MAX_CUSTOM_CYCLE_REPEATS} step={1} aria-label={`${offset+index+1}. ${tr('반복 횟수','Repeat count','繰り返し回数')}`} value={getCustomCycleRepeatCount(step)} onChange={e=>updateCycleStep(section,index,{...step,repeatCount:Number(e.target.value)})}/><span>{tr('회','times','回')}</span></label>}
                </div>
                <button type="button" className="party-cycle-delete" aria-label={`${offset+index+1}. ${tr('삭제','Delete','削除')}`} onClick={()=>updateCycle({[section]:steps.filter((_,i)=>i!==index)})}><Trash2 size={15}/>{tr('삭제','Delete','削除')}</button>
              </div>)}
            </div>
            <button type="button" className="party-cycle-add" onClick={()=>addCycleStep(section)}><Plus size={16}/>{tr('행동 추가','Add action','行動を追加')}</button>
            </section>
          })}
        </div>
      </fieldset>}
    </section>
    <section id="party-build-panel" className="card party-build-panel" ref={buildPanel}>
      <div className="party-build-heading"><h2 className="section-title"><button type="button" className="party-build-toggle" aria-expanded={buildOpen} aria-controls="party-build-log" onClick={()=>setBuildOpen(open=>!open)}><Swords size={18}/>{tr('전투 빌드','Combat build','戦闘ビルド')}<ChevronDown size={18} className={buildOpen?'rotate':''}/></button></h2><button type="button" onClick={openBuildPopup}><ExternalLink size={16}/>{buildPopup?tr('별도 창 보기','Show window','別ウィンドウを表示'):tr('별도 창 열기','Open in new window','別ウィンドウで開く')}</button></div>
      {buildPopupBlocked&&<p className="dps-warning" role="alert">{tr('팝업이 차단되었습니다. 팝업을 허용한 후 다시 시도하세요.','The pop-up was blocked. Allow pop-ups and try again.','ポップアップがブロックされました。許可してから再試行してください。')}</p>}
      {buildOpen&&<div id="party-build-log">{renderBuildLog()}</div>}
    </section>
    {buildPopup&&createPortal(<section className="card"><h2 className="section-title"><Swords size={18}/>{tr('전투 빌드','Combat build','戦闘ビルド')}</h2>{renderBuildLog()}</section>,buildPopup.container)}
    <section className="card"><h2 className="section-title"><SlidersHorizontal size={18}/>{tr('전투 조건','Combat conditions','戦闘条件')}</h2>
      <fieldset className="dps-fieldset" disabled={running}>
        <div className="dps-inputs">
          <label>{tr('측정 시간 (초)','Duration (s)','測定時間 (秒)')}<input type="number" min={5} max={180} value={options.duration} onChange={e=>updateOption('duration',integer(Number(e.target.value),5,180))}/></label>
          <label>{tr('적 레벨','Enemy level','敵レベル')}<input type="number" min={1} max={120} value={options.enemyLevel} onChange={e=>updateOption('enemyLevel',integer(Number(e.target.value),1,120))}/></label>
          <label>{tr('적 내성 (%)','Enemy RES (%)','敵耐性 (%)')}<input type="number" min={-100} max={100} value={options.resistance} onChange={e=>updateOption('resistance',integer(Number(e.target.value),-100,100))}/></label>
        </div>
        <div className="dps-toggles"><label><input type="checkbox" checked={options.fullEnergy} onChange={e=>updateOption('fullEnergy',e.target.checked)}/>{tr('파티 전원 원소 에너지 가득 충전','Start all members with full energy','全員の元素エネルギー満タンで開始')}</label>{!customMode&&<label><input type="checkbox" checked={options.useNormals} onChange={e=>updateOption('useNormals',e.target.checked)}/>{tr('스킬 사이 일반/강공격 사용','Use normal/charged attacks between skills','スキル間に通常・重撃を使用')}</label>}</div>
      </fieldset>
      <div className="dps-actions"><button className="primary dps-run" disabled={running||(customMode&&!canRunCustomCycle)} onClick={()=>void measure()}><Swords size={17}/>{running?tr('측정 중…','Simulating…','測定中…'):tr('파티 DPS 측정 시작','Run party DPS simulation','パーティDPS測定開始')}</button>{running&&<><span role="status">{progress===0?tr('엔진 준비 중','Loading engine','エンジン準備中'):`${progress} / ${ITERATIONS}`}</span><button onClick={()=>currentRun.current?.abort()}>{tr('취소','Cancel','キャンセル')}</button></>}</div>
      {running&&<progress className="dps-progress" value={progress||undefined} max={ITERATIONS}/>}{error&&<p className="dps-warning" role="alert">{tr('시뮬레이션 오류','Simulation error','シミュレーションエラー')} · {error}</p>}
    </section>
    <div className="dps-metrics">{metrics.map(([label,value],index)=><section className={'card dps-metric'+(index===0?' dps-metric-primary':'')} key={label}><h2>{label}</h2><strong>{value}</strong></section>)}</div>
    {renderResults()}
    <section className="card dps-notes"><h2 className="section-title">{tr('계산 기준','Calculation assumptions','計算条件')}</h2><p>{tr('gcsim에서 파티원 사이의 원소 부착과 반응, 오프필드 피해, 에너지 입자 분배, 버프 지속 시간, 무기 및 성유물 조건부 효과와 원소 공명을 계산합니다.','gcsim calculates party elemental application, reactions, off-field damage, particle sharing, buff durations, equipment effects and resonance.','gcsimで元素付着・元素反応・控えダメージ・元素粒子分配・バフ持続・装備効果・元素共鳴を計算します。')}</p><p>{tr('단일 적, 외부 원소·적 공격·드롭 입자 없음. 32회 반복 평균이며 자동 행동은 캐릭터별 최적 로테이션과 차이가 있을 수 있습니다. 운명의 자리에 따른 특성 보너스는 자동 적용됩니다.','Single target, no external aura, enemy attacks or dropped particles. Mean of 32 runs; the automatic rotation may differ from optimal play. Constellation talent bonuses apply automatically.','単一敵、外部元素・敵攻撃・ドロップ粒子なし。32回の平均で、自動ローテーションは最適な行動と異なる場合があります。命ノ星座の天賦ボーナスは自動適用されます。')}</p>{coverageWarnings.length>0&&<p className="dps-warning">{tr('일부 장비 효과 미지원 또는 부분 적용','Some equipment effects are unsupported or partial','一部装備効果は未対応または部分対応')} · {coverageWarnings.map(({character,id})=>`${name('characters',character)}: ${name('sets',id)}`).join(', ')}</p>}<a href={`https://github.com/genshinsim/gcsim/tree/${ENGINE_COMMIT}`} target="_blank" rel="noreferrer">gcsim · {ENGINE_COMMIT.slice(0,7)}</a> · <a href={`${import.meta.env.BASE_URL}gcsim/LICENSE.txt`} target="_blank" rel="noreferrer">GNU AGPL v3+</a> · <a href={`${import.meta.env.BASE_URL}gcsim/NOTICE.md`} target="_blank" rel="noreferrer">{tr('엔진 수정 소스','Engine source modifications','エンジン修正ソース')}</a></section>
  </div>
}
