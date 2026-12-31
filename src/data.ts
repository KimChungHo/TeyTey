import { z } from 'zod'
import Dexie, { type Table } from 'dexie'
import { create } from 'zustand'
import { catalogSchema, mergeCatalogs, legacyCatalogs, type Catalogs } from './localization'

const icon = z.string().url().refine(url => {
  const u = new URL(url)
  return u.protocol === 'https:' && (u.hostname.endsWith('.hoyoverse.com') || u.hostname.endsWith('.hoyolab.com'))
}).optional()
const prop = z.object({
  property_type: z.number(), name: z.string().nullable().optional(),
  base: z.string().optional(), add: z.string().optional(),
  final: z.string().optional(), value: z.string().optional(), times: z.number().optional(),
  rollValue: z.number().optional(),
  rollHistory: z.array(z.number()).optional(),
})
const item = z.object({ id: z.number(), name: z.string().optional(), rarity: z.number(), level: z.number(), icon })
const artifact = item.extend({
  pos: z.number().int().min(1).max(5), pos_name: z.string().optional(),
  set: z.object({ id: z.number().optional(), name: z.string().optional() }),
  main: prop.nullish(), subs: z.array(prop).nullable(),
})
const character = item.extend({
  element: z.string(), actived_constellation_num: z.number(),
  talents: z.object({
    normalLevel: z.number().int().min(1).max(10),
    skillLevel: z.number().int().min(1).max(10),
    burstLevel: z.number().int().min(1).max(10),
  }).optional(),
  stats: z.record(z.string(), z.array(prop).nullable()),
  weapon: item.extend({ affix_level: z.number(), promote_level:z.number().optional(), type:z.number().optional(), main: prop.nullish(), sub: prop.nullish() }).nullish(),
  artifacts: z.array(artifact).nullable(),
})
export const snapshotSchema = z.object({
  version: z.union([z.literal(1),z.literal(2)]), exportedAt: z.string().datetime(),
  report: z.object({ owned: z.number(), received: z.number(), missing: z.array(z.string()), issues: z.array(z.object({id:z.string(),reason:z.string()})) }).passthrough(),
  characters: z.array(character).min(1),
}).refine(s => s.characters.length === s.report.received && new Set(s.characters.map(c => c.id)).size === s.characters.length, '캐릭터 ID 또는 인원 수가 일치하지 않습니다.')
export type Snapshot = z.infer<typeof snapshotSchema>
export type Character = z.infer<typeof character>
export type Artifact = z.infer<typeof artifact>
export type Property = z.infer<typeof prop>
export type CharacterEdit = Pick<Character,'talents'|'weapon'|'artifacts'>
export const characterEditSchema=character.pick({talents:true,weapon:true,artifacts:true})
export type SavedEdit = {key:string; scope:string; character:CharacterEdit}
type CharacterPreset = {key:string; scope:string; characterId:number; element:string; name:string; character:CharacterEdit}
export type PartyPreset = {key:string; scope:string; name:string; members:Pick<CharacterPreset,'characterId'|'element'|'character'>[]}

class ViewerDB extends Dexie {
  snapshots!: Table<{ key: string; data: Snapshot }, string>
  catalogs!: Table<{ key: string; catalogs: Catalogs }, string>
  edits!: Table<SavedEdit,string>
  characterPresets!: Table<PartyPreset,string>
  constructor() {
    super('genshin-artifact-viewer')
    this.version(1).stores({ snapshots: 'key' })
    this.version(2).stores({ snapshots: 'key', catalogs: 'key' })
    this.version(3).stores({ snapshots: 'key', catalogs: 'key', edits: 'key,scope' })
    this.version(4).stores({ snapshots: 'key', catalogs: 'key', edits: 'key,scope', characterPresets: 'key,scope' })
    this.version(5).stores({ snapshots: 'key', catalogs: 'key', edits: 'key,scope', characterPresets: 'key,scope' }).upgrade(async tx=>{
      const table=tx.table<CharacterPreset|PartyPreset,string>('characterPresets')
      await table.toCollection().modify(preset=>{
        if('members' in preset)return
        const legacy=preset as CharacterPreset & PartyPreset
        legacy.members=[{characterId:legacy.characterId,element:legacy.element,character:legacy.character}]
      })
    })
  }
}
export const db = new ViewerDB()
export const useViewer = create<{ data: Snapshot | null; catalogs: Catalogs; setCatalogs: (catalogs:Catalogs)=>void; selected: number | null; setData: (data: Snapshot) => void; select: (id: number) => void }>(set => ({
  data: null, catalogs: {}, selected: null,
  setCatalogs: catalogs=>set({catalogs}),
  setData: data => set(state => ({ data, selected: data.characters.some(c => c.id === state.selected) ? state.selected : data.characters[0].id })),
  select: selected => set({ selected }),
}))
function withoutNames(data: Snapshot): Snapshot {
  const prop = (p: Property) => { const {name,...value}=p; return value }
  const issueCode=(reason:string)=>{
    const fixed:Record<string,string>={'무기 정보':'weapon_info','Weapon information':'weapon_info','성유물 배열':'artifact_list','Artifact list':'artifact_list','武器情報':'weapon_info','聖遺物一覧':'artifact_list'}
    const slot=reason.match(/^(\d+) (주옵션|부옵션|main stat|substats|メイン効果|サブ効果)$/)
    if(slot) return 'artifact_'+(['주옵션','main stat','メイン効果'].includes(slot[2])?'main':'sub')+':'+slot[1]
    return fixed[reason] ?? (/^[a-z_]+(?::\d+)?$/.test(reason)?reason:'legacy_issue')
  }
  return {...data,version:2,report:{...data.report,issues:data.report.issues.map(i=>({...i,reason:issueCode(i.reason)}))},characters:data.characters.map(c=>{
    const {name,weapon,artifacts,stats,...character}=c
    return {...character,
      stats:Object.fromEntries(Object.entries(stats).map(([key,list])=>[key,list?.map(prop) ?? null])),
      weapon:weapon ? (()=>{const {name,main,sub,...item}=weapon; return {...item,main:main&&prop(main),sub:sub&&prop(sub)}})() : weapon,
      artifacts:artifacts?.map(a=>{
        const {name,pos_name,set,main,subs,...item}=a
        return {...item,set:{id:set.id},main:main&&prop(main),subs:subs?.map(prop) ?? null}
      }) ?? null,
    }
  })}
}
export async function saveCatalogs(input: unknown) {
  const incoming=catalogSchema.parse(input)
  let catalogs:Catalogs={}
  await db.transaction('rw',db.catalogs,async()=>{
    const current=await db.catalogs.get('current')
    catalogs=mergeCatalogs(current?.catalogs ?? {},incoming)
    await db.catalogs.put({key:'current',catalogs})
  })
  useViewer.getState().setCatalogs(catalogs)
}
export async function loadStoredData() {
  const [existing,catalogs]=await Promise.all([db.snapshots.get('current'),db.catalogs.get('current')])
  if(catalogs) useViewer.getState().setCatalogs(catalogs.catalogs)
  if(existing?.data.version===1) await saveSnapshot(existing.data)
  else if(existing) useViewer.getState().setData(snapshotSchema.parse(existing.data))
  return Boolean(existing)
}
export async function saveSnapshot(input: unknown, catalogInput?: unknown) {
  const parsed=snapshotSchema.parse(input)
  const data=withoutNames(parsed)
  const extra=catalogInput===undefined?{}:catalogSchema.parse(catalogInput)
  let catalogs:Catalogs={}
  await db.transaction('rw',db.snapshots,db.catalogs,async()=>{
    const current=await db.catalogs.get('current')
    catalogs=mergeCatalogs(current?.catalogs ?? {},legacyCatalogs(parsed),extra)
    await db.catalogs.put({key:'current',catalogs})
    await db.snapshots.put({key:'current',data})
  })
  useViewer.getState().setCatalogs(catalogs)
  useViewer.getState().setData(data)
  return data
}
export async function receiveFromExtension() {
  const query = new URLSearchParams(location.hash.slice(1))
  const extension = query.get('extension')
  const token = query.get('import')
  if (!extension || !token) return false
  if (!/^[a-p]{32}$/.test(extension) || !/^[a-f0-9-]{36}$/.test(token)) throw Error('잘못된 연동 링크입니다.')
  function request(type:'GET_EXPORT'|'ACK_EXPORT'):Promise<{ok:boolean;data?:unknown;catalogs?:unknown;error?:string}> {
    return new Promise((resolve,reject)=>{
      const cleanup=()=>{window.removeEventListener('message',receive);clearInterval(retry);clearTimeout(timeout)}
      const receive=(event:MessageEvent)=>{
        if(event.source===window && event.origin===location.origin && event.data?.channel==='GENSHIN_VIEWER_RESPONSE' && event.data?.token===token && event.data?.type===type){
          cleanup()
          resolve(event.data.response)
        }
      }
      const send=()=>window.postMessage({channel:'GENSHIN_VIEWER_REQUEST',type,token},location.origin)
      const retry=window.setInterval(send,750)
      const timeout=window.setTimeout(()=>{cleanup();reject(Error('확장 프로그램과 연결할 수 없습니다. 확장을 새로고침하고 다시 조회하세요.'))},8000)
      window.addEventListener('message',receive)
      send()
    })
  }
  const legacyRequest = (type:'GET_EXPORT'|'ACK_EXPORT'):Promise<{ok:boolean;data?:unknown;catalogs?:unknown;error?:string}> =>
    new Promise((resolve,reject)=>{
      if(!globalThis.chrome?.runtime?.sendMessage){reject(Error('직접 연결을 지원하지 않습니다.'));return}
      const timeout=window.setTimeout(()=>reject(Error('직접 연결 시간이 초과되었습니다.')),2000)
      chrome.runtime.sendMessage(extension,{type,token},response=>{
        clearTimeout(timeout)
        if(chrome.runtime.lastError) reject(Error(chrome.runtime.lastError.message))
        else resolve(response)
      })
    })
  let direct = false
  let response: {ok:boolean;data?:unknown;catalogs?:unknown;error?:string} | undefined
  try {
    response = await legacyRequest('GET_EXPORT')
    direct = Boolean(response?.ok)
  } catch {}
  if (!direct) response = await request('GET_EXPORT')
  if (!response?.ok) throw Error(response?.error || '데이터 전송이 만료되었습니다.')
  await saveSnapshot(response.data,response.catalogs)
  history.replaceState(null, '', location.pathname + location.search)
  await (direct?legacyRequest('ACK_EXPORT'):request('ACK_EXPORT')).catch(() => {})
  return true
}
export const format = (p: Property | null | undefined) => p?.final ?? p?.value ?? '—'
