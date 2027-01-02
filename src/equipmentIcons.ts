import icons from './equipmentIcons.json'
import { artifactSetId } from './gcsim'

// Game item icon URLs from genshin-db 5.2.18, verified against the image hosts.
const weapons:Record<number,string>=icons.weapons
const artifacts:Record<number,Record<number,string>>=icons.artifacts

export function weaponIcon(id:number):string|undefined {
  return weapons[id]
}

export function artifactIcon(setId:number|undefined,pos:number):string|undefined {
  return setId===undefined?undefined:artifacts[artifactSetId(setId)]?.[pos]
}
