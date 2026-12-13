import type { Profile, Summary } from './contract.js'

export const grades = ['seconde', 'premiere', 'technologique'] as const
export const languages = ['LVA', 'LVB', 'LVC'] as const
export const skills = ['CE', 'CO', 'EOC', 'EOI', 'EE', 'MED'] as const
export const media = ['Texte', 'Image', 'Audio', 'Vidéo', 'Document'] as const
export const docKinds = ['teacher', 'student', 'assessment'] as const
export type Grade = typeof grades[number]
export type Language = typeof languages[number]
export type Skill = typeof skills[number]
export type DocKind = typeof docKinds[number]

export const gradeName = { seconde: 'Seconde', premiere: 'Première', technologique: 'Première techno' }
export const skillName: Record<Skill, string> = {
  CE: 'Compréhension écrite', CO: 'Compréhension orale', EOC: 'Expression orale en continu',
  EOI: 'Interaction orale', EE: 'Expression écrite', MED: 'Médiation'
}
export const docName = { teacher: 'Fiche professeur', student: 'Fiche élève', assessment: 'Évaluation' }
export const references = [
  { title: 'BO n° 22 du 29 mai 2025 · Arrêté du 5 mai 2025, art. 4', url: 'https://www.education.gouv.fr/bo/2025/Hebdo22/MENE2504621A' },
  { title: 'Annexe 4 · Programme d’anglais du lycée général et technologique', url: 'https://www.education.gouv.fr/sites/default/files/annexe-4-programme-d-anglais-pour-les-classes-de-lyc-e-g-n-ral-et-technologique-440361.pdf' },
  { title: 'Éduscol · Ressources et accompagnement', url: 'https://eduscol.education.fr/1726/programmes-et-ressources-en-langues-vivantes-voie-gt' }
]

const seconde = [
  { title: 'Représentation de soi et rapport à autrui', examples: ['La revendication d’identités multiples à travers les arts', 'La mode comme outil de revendication'] },
  { title: 'Vivre entre générations', examples: ['Les relations intergénérationnelles dans la diaspora indienne', 'L’écologie : une fracture générationnelle ?'] },
  { title: 'Le passé dans le présent', examples: ['La culture aborigène dans l’Australie contemporaine', 'Architecture et sculptures, témoins d’une époque'] },
  { title: 'Défis et transitions', examples: ['Transports et (re)structuration des espaces', 'Les formes de mobilisation populaire : des trade unions au hashtag'] },
  { title: 'Créer et recréer', examples: ['Les réinterprétations d’un conte ou d’une légende', 'Évolution d’un mythe : le cowboy'] },
  { title: 'Les pays du Commonwealth : héritages, unité, diversité', examples: ['De l’empire aux indépendances : transitions postcoloniales', 'Représenter le Commonwealth de sa conception à aujourd’hui'] }
]
const premiere = [
  { title: 'Identités et échanges', examples: ['La Windrush generation et sa contribution à la société du Royaume-Uni', 'Migrations et politiques d’accueil : le cas du Canada'] },
  { title: 'Diversité et inclusion', examples: ['La Cour suprême des États-Unis : matrice d’inclusion et d’exclusion', 'Logement et mixité sociale'] },
  { title: 'Art et pouvoir', examples: ['L’art comme vecteur de résistance ou de reconnaissance', 'Dessins, caricatures et photojournalisme'] },
  { title: 'Innovations scientifiques et responsabilité', examples: ['À qui appartient l’espace ?', 'Énergies d’hier et de demain : l’exemple de l’Écosse'] },
  { title: 'L’être humain et la nature', examples: ['Les parcs nationaux, outils de préservation de la nature', 'Vivre avec et vivre de la nature'] },
  { title: 'Les aires anglophones américaines', examples: ['Les Caraïbes dans les Amériques et le monde', 'Le pôle d’attraction nord-américain'] }
]

const outcomes = {
  'A1+': {
    reception: 'Relier des expressions isolées à un thème familier, dans un énoncé très court et concret.',
    production: 'Décrire brièvement une personne, un lieu ou un objet en reliant quelques éléments simples.',
    interaction: 'Poser des questions simples et y répondre dans un échange préparé ; transmettre une information élémentaire.'
  },
  A2: {
    reception: 'Repérer des informations simples et prévisibles dans une histoire ou un message courant.',
    production: 'Décrire une activité, une personne ou un projet proche avec un vocabulaire quotidien.',
    interaction: 'Échanger des renseignements familiers dans une tâche simple et les transmettre à un pair.'
  },
  'A2+': {
    reception: 'Repérer les informations principales d’un document sur un sujet familier à partir d’un vocabulaire fréquent.',
    production: 'Présenter son environnement, des habitudes ou des activités passées en reliant des phrases simples.',
    interaction: 'Participer à un échange structuré, demander une précision et relayer les idées essentielles.'
  },
  B1: {
    reception: 'Comprendre les points principaux et les détails descriptifs d’un texte factuel ou d’une intervention en langue courante.',
    production: 'Raconter un évènement, exprimer un sentiment et en expliquer les raisons.',
    interaction: 'Prendre part à une conversation sur un sujet connu, faire préciser et reformuler les points principaux.'
  },
  'B1+': {
    reception: 'Distinguer les idées principales des détails qui les étayent dans une présentation ou un texte sur un sujet familier.',
    production: 'Développer un récit précis, expliciter son ressenti et justifier un point de vue avec des exemples.',
    interaction: 'Engager et relancer une conversation, réagir à un avis et faciliter la compréhension entre interlocuteurs.'
  }
}

export const effectiveFrom = (grade: Grade) => grade === 'seconde' ? 2025 : 2026
export const yearLabel = (year: number) => `${year}–${year + 1}`
export function defaultProfile(date = new Date()) {
  return {
    grade: 'seconde' as Grade, language: 'LVA' as Language,
    year: Math.max(2026, date.getFullYear() - Number(date.getMonth() < 8)),
    group: '', count: 4, minutes: 55
  }
}

export function curriculum({ grade, language, year }: Pick<ReturnType<typeof defaultProfile>, 'grade' | 'language' | 'year'>) {
  const tech = grade === 'technologique'
  const second = grade === 'seconde'
  const levels: Record<Language, keyof typeof outcomes> = second
    ? { LVA: 'B1+', LVB: 'A2+', LVC: 'A1+' }
    : { LVA: 'B1+', LVB: 'B1', LVC: 'A2' }
  const lvc = language === 'LVC'
  return {
    subject: 'Anglais · Lycée général et technologique · Hors spécialité',
    grade: gradeName[grade], year: yearLabel(year), language, levels, target: levels[language],
    targetNote: 'Cible de fin d’année. Le signe + indique que le niveau supérieur est atteint dans au moins une activité langagière.',
    effectiveFrom: effectiveFrom(grade),
    checkedOn: '2026-12-13',
    annex: `${references[1].url}#page=${second ? 6 : 20}`,
    outcomes: outcomes[levels[language]],
    outcomesSource: `${references[1].url}#page=${second ? lvc ? 16 : 8 : lvc ? 29 : 21}`,
    axes: (second ? seconde : premiere).map((axis, index) => ({ number: index + 1, ...axis })),
    requiredAxes: tech ? 3 : 5,
    axisSixRequired: !tech,
    annualRule: tech
      ? 'Au moins trois axes sur l’année. L’axe 6 est vivement recommandé.'
      : 'Cinq axes sur six sur l’année, dont obligatoirement l’axe 6.',
    sequenceRule: 'Un axe ou deux reliés par une problématique commune. Au moins un objet d’étude par axe, ancré dans la réalité culturelle anglophone. Les exemples sont indicatifs.',
    supportRule: 'Privilégier des documents authentiques et variés, adaptés à l’âge et au niveau. Contextualiser et sourcer les supports.',
    references
  }
}

export type Programme = ReturnType<typeof curriculum> & { prepared: number[] }

export function preparedAxes(items: Summary[], profile: Profile) {
  const axes = items.filter(c => !c.archived && c.stage === 'Cours' && c.profile.year === profile.year &&
    c.profile.group === profile.group && c.profile.language === profile.language && c.profile.grade === profile.grade)
    .flatMap(c => c.axes)
  return [...new Set(axes)].sort()
}
