import { builtinNames } from './builtinNames'

export type ViewerRoute = { demo: boolean; characterId?: number; party?: (number|null)[] }

function characterSlug(id: number) {
  if(id===10000005)return 'aether'
  if(id===10000007)return 'lumine'
  return builtinNames.characters[id]?.[1].toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'') ?? String(id)
}

export function readRoute():ViewerRoute {
  const url=new URL(location.href)
  const route:ViewerRoute={demo:url.searchParams.get('mode')==='demo'}
  const path=url.pathname.replace(/\/$/,'')
  if(path==='/character'){
    const slug=url.searchParams.get('name')
    const id=Object.keys(builtinNames.characters).map(Number).find(id=>characterSlug(id)===slug) ?? Number(slug)
    if(Number.isSafeInteger(id)&&id>0)route.characterId=id
  }else if(path==='/dps-measurement'){
    const ids=(url.searchParams.get('party')??'').split(',').slice(0,4).map(value=>Number(value)||null)
    const members=ids.filter(id=>id!==null)
    route.party=members.length&&members.every(id=>Number.isSafeInteger(id)&&id>0)&&new Set(members).size===members.length?ids:[]
  }
  return route
}

export function routeHref(route:ViewerRoute) {
  const params=new URLSearchParams()
  if(route.characterId!==undefined)params.set('name',characterSlug(route.characterId))
  if(route.party?.length)params.set('party',route.party.map(id=>id??'').join(','))
  if(route.demo)params.set('mode','demo')
  const path=route.characterId!==undefined?'/character/':route.party?'/dps-measurement/':'/'
  return path+(params.size?'?'+params:'')
}
