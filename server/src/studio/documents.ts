import MarkdownIt from 'markdown-it'
import type { Course, Documents, LessonDetails, Plan, Support } from './contract.js'
import { curriculum, docKinds, docName, skillName, type DocKind } from './curriculum.js'
import { materials } from './materials.js'

export const sheetMarkdown = new MarkdownIt({ html: false, breaks: true }).disable('image')
export const docxMime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
export const copyName = (kind: DocKind, ext: 'md' | 'docx') => `${docKinds.indexOf(kind) + 1} - ${docName[kind]}.${ext}`
export const sheetLabel = (kind: DocKind) => kind === 'student' ? 'ENGLISH    /    WORKSHEET' : `ANGLAIS    /    ${docName[kind].toUpperCase()}`

function line(value: string) {
  return value.replace(/\s+/g, ' ').trim().replace(/([\\`*_{}[\]<>#|!])/g, '\\$1')
}

function credit(source: Support) {
  const title = line(source.title)
  const name = source.url ? `[${title}](<${source.url}>)` : title
  return [name, source.locator && line(source.locator), line(source.publisher), source.date && line(source.date)].filter(Boolean).join(' · ')
}

export function documents(course: Course, plan: Plan, details: LessonDetails): Documents {
  const { title, profile, supports } = course
  const { minutes, count } = profile
  const guide = curriculum(profile)
  const warm = Math.round(minutes * 0.12)
  const study = Math.round(minutes * 0.38)
  const exit = Math.round(minutes * 0.1)
  const practice = minutes - warm - study - exit
  const label = `${guide.grade} ${profile.language} ${line(profile.group)} · ${guide.year} · ${guide.targetLabel} ${guide.target}`
  const axes = plan.angles.map(({ axis, focus }) => `- ${guide.axisLabel} ${axis} · ${guide.axes[axis - 1].title} : ${line(focus)}`)
  const project = line(plan.finalTask)
  const question = line(plan.question)
  const teacher = [
    `# ${line(title)}`, `${label} · ${count} × ${minutes} min`,
    `## ${question}`, ...axes, `**Tâche finale** · ${project}`,
    '## Objectifs linguistiques', `- Lexique : ${line(plan.vocabulary)}`, `- Grammaire : ${line(plan.grammar)}`,
    `- Phonologie : ${line(plan.pronunciation)}`, `## Repères par activité · ${guide.target}`, guide.targetNote,
    `- Réception : ${guide.outcomes.reception}`, `- Production : ${guide.outcomes.production}`,
    `- Médiation et interaction : ${guide.outcomes.interaction}`, '## Corpus à préparer',
    ...supports.map(s => `- ${s.kind} · ${credit(s)} · ${line(s.note)}${s.rights ? ` ${line(s.rights)}` : ''}`),
    supports.length ? 'Vérifier les extraits, les conditions de diffusion et l’accessibilité avant le cours.' : 'Les exemples de langue sont créés pour la classe, sans attribution à une source authentique.'
  ]
  const student = [
    `# ${line(title)}`, 'Name: ..............................................     Class: ..................     Date: ..................',
    `## ${question}`, `**Your project** · ${project}`, `**Word bank** · ${line(plan.vocabulary)}`
  ]
  const printed = new Set<string>()
  const media = { Vidéo: 'Video', Image: 'Image', Audio: 'Audio', Texte: 'Text', Document: 'Document' }
  function handout(s: Support) {
    student.push(`**${media[s.kind]}** · ${credit(s)}`)
    if (s.excerpt && !printed.has(s.id)) student.push(s.excerpt.split('\n').map(p => `> ${line(p)}`).join('\n'))
    printed.add(s.id)
  }
  plan.lessons.forEach((lesson, i) => {
    const d = details.lessons[i]
    const resources = materials(lesson, supports)
    teacher.push(
      `## Séance ${i + 1} · ${line(lesson.title)}`,
      `${minutes} min · ${lesson.skills.map(s => skillName[s]).join(' · ')}`,
      `**Objectif de langue** · ${line(lesson.goal)}`,
      ...resources.map((s, index) => `**${index + 1}. ${s.kind}** · ${credit(s)}`),
      lesson.input ? `**Exemple créé pour la classe${lesson.skills.includes('CO') ? ' · à lire à voix haute' : ''}** · ${line(lesson.input)}` : '',
      `- ${warm} min · Mise en route : ${line(d.starter)}`,
      `- ${study} min · Exploration : ${line(d.steps)}`,
      `- ${practice} min · Mise en pratique : ${line(lesson.activity)}`,
      `- ${exit} min · Trace de sortie : ${line(d.takeaway)}`,
      `**Consigne** · ${line(d.instructions)}`, `**Corrigé indicatif** · ${line(d.answer)}`,
      `**Étayage** · ${line(d.help)}`, `**Prolongement** · ${line(d.challenge)}`
    )
    student.push(`## ${i + 1}. ${line(lesson.title)}`)
    resources.forEach(handout)
    if (lesson.input) student.push(`**Classroom example**\n\n> ${line(lesson.input)}`)
    student.push(
      line(d.instructions), `**Go further** · ${line(d.challenge)}`,
      `**Exit ticket** · ${line(d.takeaway)}`, '.......................................................................................................................'
    )
  })
  const extra = supports.filter(s => s.excerpt && !printed.has(s.id))
  if (extra.length) {
    student.push('## Additional reading')
    extra.forEach(handout)
  }
  teacher.push('## Repères officiels', guide.annualRule, ...guide.references.map(r => `- [${r.title}](${r.url})`),
    `[Activités langagières · ${guide.grade} ${guide.language}](${guide.outcomesSource})`)
  const assessment = [
    `# Évaluation · ${line(title)}`, label, 'Nom : ..............................................     Date : ..................',
    `## ${question}`, project, '## Grille proposée · 20 points',
    'Pour chaque critère : 0 non observable · 1 très partiel · 2 fragile · 3 satisfaisant · 4 solide · 5 maîtrisé avec autonomie.',
    [
      '| Critère | Points |', '| --- | ---: |',
      ...details.criteria.map((item, i) => `| **${i + 1}.** ${line(item)} | ….. / 5 |`),
      '| **Total** | **….. / 20** |'
    ].join('\n'),
    '## Retour individuel', 'Point fort : ..................................................................................................',
    'Prochaine étape : .......................................................................................',
    'Barème pédagogique modifiable. Cette note ne constitue pas une certification du CECRL.'
  ]
  const join = (parts: string[]) => parts.filter(Boolean).join('\n\n')
  return { teacher: join(teacher), student: join(student), assessment: join(assessment) }
}
