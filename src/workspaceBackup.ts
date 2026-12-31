import {z} from 'zod'
import {characterEditSchema,db,snapshotSchema,useViewer} from './data'
import {catalogSchema,legacyCatalogs,mergeCatalogs} from './localization'
import {exportPartyCycles,partyCycleBackupSchema} from './partyCycleStorage'

const scope=z.enum(['personal','demo'])
const savedEdit=z.object({key:z.string(),scope,character:characterEditSchema})
const presetMember=z.object({characterId:z.number(),element:z.string(),character:characterEditSchema})
const partyPreset=z.object({key:z.string(),scope,name:z.string().min(1),members:z.array(presetMember).min(1).max(4)})

const workspaceBackupSchema=z.object({
  type:z.literal('teytey-backup'),
  version:z.literal(1),
  exportedAt:z.string().datetime(),
  snapshot:snapshotSchema.nullable(),
  catalogs:catalogSchema,
  edits:z.array(savedEdit),
  partyPresets:z.array(partyPreset),
  partyCycles:partyCycleBackupSchema,
})

export const workspaceBackupSections=['snapshot','catalogs','edits','partyPresets','partyCycles'] as const
export type WorkspaceBackupSection=typeof workspaceBackupSections[number]
export type WorkspaceBackup=z.infer<typeof workspaceBackupSchema>

export function parseWorkspaceBackup(input:unknown):WorkspaceBackup {
  return workspaceBackupSchema.parse(input)
}

export async function exportWorkspaceBackup(){
  return db.transaction('r',db.snapshots,db.catalogs,db.edits,db.characterPresets,async()=>{
    const [snapshot,catalogs,edits,partyPresets]=await Promise.all([
      db.snapshots.get('current'),db.catalogs.get('current'),db.edits.toArray(),db.characterPresets.toArray(),
    ])
    return workspaceBackupSchema.parse({
      type:'teytey-backup',version:1,exportedAt:new Date().toISOString(),
      snapshot:snapshot?.data??null,catalogs:catalogs?.catalogs??{},edits,partyPresets,partyCycles:exportPartyCycles(),
    })
  })
}

export async function restoreWorkspaceBackup(input:unknown,sections:readonly WorkspaceBackupSection[]=workspaceBackupSections){
  const backup=parseWorkspaceBackup(input)
  const previousCycles=new Map<string,string|null>()
  try{
    await db.transaction('rw',db.snapshots,db.catalogs,db.edits,db.characterPresets,async()=>{
      if(sections.includes('catalogs')){
        const existing=await db.catalogs.get('current')
        const catalogs=mergeCatalogs(existing?.catalogs??{},backup.snapshot?legacyCatalogs(backup.snapshot):{},backup.catalogs)
        await db.catalogs.put({key:'current',catalogs})
      }
      if(sections.includes('snapshot')&&backup.snapshot)await db.snapshots.put({key:'current',data:backup.snapshot})
      if(sections.includes('edits'))await db.edits.bulkPut(backup.edits)
      if(sections.includes('partyPresets'))await db.characterPresets.bulkPut(backup.partyPresets)
      // Restore localStorage before IndexedDB commits, so a storage error aborts the transaction.
      if(sections.includes('partyCycles'))for(const [key,value] of Object.entries(backup.partyCycles)){
        const previous=localStorage.getItem(key)
        localStorage.setItem(key,JSON.stringify(value))
        previousCycles.set(key,previous)
      }
    })
  }catch(error){
    // Restore the previous cycles if an IndexedDB or localStorage write failed.
    for(const [key,value] of [...previousCycles].reverse()){
      if(value===null)localStorage.removeItem(key)
      else localStorage.setItem(key,value)
    }
    throw error
  }
  const [snapshot,catalogs,edits]=await Promise.all([
    db.snapshots.get('current'),db.catalogs.get('current'),db.edits.toArray(),
  ])
  if(sections.includes('snapshot')&&backup.snapshot&&snapshot)useViewer.getState().setData(snapshot.data)
  if(sections.includes('catalogs')&&catalogs)useViewer.getState().setCatalogs(catalogs.catalogs)
  return edits
}
