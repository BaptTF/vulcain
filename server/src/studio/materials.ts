import type { Lesson, Support } from './contract.js'
import type { Skill } from './curriculum.js'

export function pdfPage(url: string) {
  const page = new URLSearchParams(new URL(url).hash.slice(1)).get('page')
  return page && /^[1-9]\d{0,5}$/.test(page) ? Number(page) : undefined
}

export function supportIds(lesson: Lesson) {
  return lesson.supportId ? [lesson.supportId, ...lesson.additionalSupportIds ?? []] : []
}

export function references([supportId = '', ...rest]: string[]) {
  return { supportId, additionalSupportIds: rest.length ? rest : undefined }
}

export function materials(lesson: Lesson, supports: Support[]) {
  return supportIds(lesson).flatMap(id => supports.filter(s => s.id === id))
}

const normLocator = (value?: string) =>
  value?.trim().toLowerCase().replace(/^(?:pages?|p\.)\s*/i, 'p. ').replace(/\s+/g, ' ')

export function pageGroups(supports: Support[]) {
  const groups: Support[][] = []
  for (const item of supports) {
    const last = groups.at(-1)
    const locator = normLocator(item.locator)
    if (last && locator && normLocator(last[0].locator) === locator && last[0].publisher === item.publisher && last[0].sourceUrl === item.sourceUrl) last.push(item)
    else groups.push([item])
  }
  return groups
}

export function groupMaterials(supports: Support[], count: number) {
  const groups = pageGroups(supports)
  const slots = Math.min(groups.length, count)
  return Array.from({ length: count }, (_, i) => i < slots
    ? groups.slice(Math.ceil(i * groups.length / slots), Math.ceil((i + 1) * groups.length / slots)).flat()
    : [])
}

export function lessonSources(group: Support[], skills: Skill[]) {
  const reception = group.map((s): Skill => ['Audio', 'Vidéo'].includes(s.kind) ? 'CO' : 'CE')
  return { skills: [...new Set([...reception, ...skills])], ...references(group.map(s => s.id)) }
}

export function exploration(group: Support[]) {
  const verbs = { Audio: 'écouter l’audio', Vidéo: 'visionner la vidéo', Texte: 'lire le texte', Image: 'observer l’image', Document: 'parcourir le document' }
  return group.map((s, i) => `${verbs[s.kind]} ${i + 1}`).join(', puis ')
}
