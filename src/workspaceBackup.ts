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

export async function restoreWorkspaceBackup(input:unknown){
  const backup=workspaceBackupSchema.parse(input)
  const previousCycles=new Map<string,string|null>()
  try{
    await db.transaction('rw',db.snapshots,db.catalogs,db.edits,db.characterPresets,async()=>{
      const existing=await db.catalogs.get('current')
      const catalogs=mergeCatalogs(existing?.catalogs??{},backup.snapshot?legacyCatalogs(backup.snapshot):{},backup.catalogs)
      await db.catalogs.put({key:'current',catalogs})
      if(backup.snapshot)await db.snapshots.put({key:'current',data:backup.snapshot})
      await db.edits.bulkPut(backup.edits)
      await db.characterPresets.bulkPut(backup.partyPresets)
      // Restore localStorage before IndexedDB commits, so a storage error aborts the transaction.
      for(const [key,value] of Object.entries(backup.partyCycles)){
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
  if(snapshot)useViewer.getState().setData(snapshot.data)
  if(catalogs)useViewer.getState().setCatalogs(catalogs.catalogs)
  return edits
}
