import { z } from 'zod'
import Dexie, { type Table } from 'dexie'
import { create } from 'zustand'

const icon = z.string().url().refine(url => {
  const u = new URL(url)
  return u.protocol === 'https:' && (u.hostname.endsWith('.hoyoverse.com') || u.hostname.endsWith('.hoyolab.com'))
}).optional()
const prop = z.object({
  property_type: z.number(), name: z.string().nullable(),
  base: z.string().optional(), add: z.string().optional(),
  final: z.string().optional(), value: z.string().optional(), times: z.number().optional(),
})
const item = z.object({ id: z.number(), name: z.string(), rarity: z.number(), level: z.number(), icon })
const artifact = item.extend({
  pos: z.number().int().min(1).max(5), pos_name: z.string(),
  set: z.object({ id: z.number().optional(), name: z.string().optional() }),
  main: prop.nullish(), subs: z.array(prop).nullable(),
})
const character = item.extend({
  element: z.string(), actived_constellation_num: z.number(),
  stats: z.record(z.string(), z.array(prop).nullable()),
  weapon: item.extend({ affix_level: z.number(), main: prop.nullish(), sub: prop.nullish() }).nullish(),
  artifacts: z.array(artifact).nullable(),
})
export const snapshotSchema = z.object({
  version: z.literal(1), exportedAt: z.string().datetime(),
  report: z.object({ owned: z.number(), received: z.number(), missing: z.array(z.string()), issues: z.array(z.object({id:z.string(),reason:z.string()})) }).passthrough(),
  characters: z.array(character).min(1),
}).refine(s => s.characters.length === s.report.received && new Set(s.characters.map(c => c.id)).size === s.characters.length, '캐릭터 ID 또는 인원 수가 일치하지 않습니다.')
export type Snapshot = z.infer<typeof snapshotSchema>
export type Character = z.infer<typeof character>
export type Artifact = z.infer<typeof artifact>
export type Property = z.infer<typeof prop>

class ViewerDB extends Dexie {
  snapshots!: Table<{ key: string; data: Snapshot }, string>
  constructor() {
    super('genshin-artifact-viewer')
    this.version(1).stores({ snapshots: 'key' })
  }
}
export const db = new ViewerDB()
export const useViewer = create<{ data: Snapshot | null; selected: number | null; setData: (data: Snapshot) => void; select: (id: number) => void }>(set => ({
  data: null, selected: null,
  setData: data => set(state => ({ data, selected: data.characters.some(c => c.id === state.selected) ? state.selected : data.characters[0].id })),
  select: selected => set({ selected }),
}))
export async function saveSnapshot(input: unknown) {
  const data = snapshotSchema.parse(input)
  await db.snapshots.put({key:'current', data})
  useViewer.getState().setData(data)
  return data
}
export async function receiveFromExtension() {
  const query = new URLSearchParams(location.hash.slice(1))
  const extension = query.get('extension')
  const token = query.get('import')
  if (!extension || !token) return false
  if (!/^[a-p]{32}$/.test(extension) || !/^[a-f0-9-]{36}$/.test(token)) throw Error('잘못된 연동 링크입니다.')
  function request(type:'GET_EXPORT'|'ACK_EXPORT'):Promise<{ok:boolean;data?:unknown;error?:string}> {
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
  const legacyRequest = (type:'GET_EXPORT'|'ACK_EXPORT'):Promise<{ok:boolean;data?:unknown;error?:string}> =>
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
  let response: {ok:boolean;data?:unknown;error?:string} | undefined
  try {
    response = await legacyRequest('GET_EXPORT')
    direct = Boolean(response?.ok)
  } catch {}
  if (!direct) response = await request('GET_EXPORT')
  if (!response?.ok) throw Error(response?.error || '데이터 전송이 만료되었습니다.')
  await saveSnapshot(response.data)
  history.replaceState(null, '', location.pathname + location.search)
  await (direct?legacyRequest('ACK_EXPORT'):request('ACK_EXPORT')).catch(() => {})
  return true
}
export const format = (p: Property | null | undefined) => p?.final ?? p?.value ?? '—'
