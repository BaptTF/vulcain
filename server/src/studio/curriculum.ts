import type { Profile, Summary } from './contract.js'

export const collegeGrades = ['sixieme', 'cinquieme', 'quatrieme', 'troisieme'] as const
export const lyceeGrades = ['seconde', 'premiere', 'technologique', 'terminale', 'terminale_technologique'] as const
export const grades = [...collegeGrades, ...lyceeGrades] as const
export const languages = ['LVA', 'LVB', 'LVC'] as const
export const skills = ['CE', 'CO', 'EOC', 'EOI', 'EE', 'MED'] as const
export const media = ['Texte', 'Image', 'Audio', 'Vidéo', 'Document'] as const
export const maxSupports = 24
export const maxExcerptLength = 10000
export const maxSourceLength = 40000
export const maxCorpusText = 120000
export const maxFileMB = 10
export const docKinds = ['teacher', 'student', 'assessment'] as const
export type Grade = typeof grades[number]
export type CollegeGrade = typeof collegeGrades[number]
export const isCollege = (grade: Grade): grade is CollegeGrade => (collegeGrades as readonly Grade[]).includes(grade)
export type Language = typeof languages[number]
export type Skill = typeof skills[number]
export type DocKind = typeof docKinds[number]

export const gradeName: Record<Grade, string> = {
  sixieme: 'Sixième', cinquieme: 'Cinquième', quatrieme: 'Quatrième', troisieme: 'Troisième',
  seconde: 'Seconde', premiere: 'Première', technologique: 'Première techno',
  terminale: 'Terminale', terminale_technologique: 'Terminale techno'
}
export function gradeLevel(grade: Grade) {
  if (grade === 'technologique') return 'premiere'
  if (grade === 'terminale_technologique') return 'terminale'
  return grade
}
export const skillName: Record<Skill, string> = {
  CE: 'Compréhension écrite', CO: 'Compréhension orale', EOC: 'Expression orale en continu',
  EOI: 'Interaction orale', EE: 'Expression écrite', MED: 'Médiation'
}
export const docName = { teacher: 'Fiche professeur', student: 'Fiche élève', assessment: 'Évaluation' }
const calendar = { title: 'BO n° 22 du 29 mai 2025 · Arrêté du 5 mai 2025, art. 4', url: 'https://www.education.gouv.fr/bo/2025/Hebdo22/MENE2504621A' }
const lyceeReferences = [
  calendar,
  { title: 'Annexe 4 · Programme d’anglais du lycée général et technologique', url: 'https://www.education.gouv.fr/sites/default/files/annexe-4-programme-d-anglais-pour-les-classes-de-lyc-e-g-n-ral-et-technologique-440361.pdf' },
  { title: 'Éduscol · Ressources et accompagnement', url: 'https://eduscol.education.fr/1726/programmes-et-ressources-en-langues-vivantes-voie-gt' }
]
const collegeReferences = [
  calendar,
  { title: 'Annexe 3 · Programme d’anglais du collège', url: 'https://www.education.gouv.fr/sites/default/files/annexe-3-programme-d-anglais-pour-les-classes-de-coll-ge-440358.pdf' },
  { title: 'Éduscol · Langues vivantes au collège', url: 'https://eduscol.education.gouv.fr/4758/ressources-d-accompagnement-pour-les-langues-vivantes-etrangeres-et-regionales-au-college' }
]
const cycleReferences = [
  { title: 'BO n° 31 du 30 juillet 2020 · Cycle 4', url: 'https://www.education.gouv.fr/bo/20/Hebdo31/MENE2018714A.htm' },
  { title: 'Annexe 3 · Langues vivantes au cycle 4', url: 'https://eduscol.education.gouv.fr/sites/default/files/document/programme-d-enseignement-du-cycle-4-67722.pdf' },
  calendar, collegeReferences[2]
]

const cycle4 = [
  { title: 'Langages', examples: ['La presse et la publicité aux États-Unis', 'Les symboles du pays de Galles'] },
  { title: 'École et société', examples: ['Les rythmes scolaires à Londres', 'Le travail des enfants aux États-Unis'] },
  { title: 'Voyages et migrations', examples: ['L’arrivée à Ellis Island', 'Un voyage scolaire à Dublin'] },
  { title: 'Rencontres avec d’autres cultures', examples: ['Le hurling en Irlande', 'Les parcs nationaux américains : Yosemite'] }
]
const sixieme = [
  { title: 'Personnes et personnages', examples: ['Les animaux à l’origine de leçons de vie dans les fictions', 'Masques et costumes'] },
  { title: 'Le quotidien : vivre, jouer, apprendre', examples: ['L’école et son organisation', 'Sports populaires et traditionnels'] },
  { title: 'Pays et paysages', examples: ['Les Highlands en Écosse', 'Les parcs nationaux du Kenya, avec leur faune et flore'] },
  { title: 'Imaginaire, contes et légendes', examples: ['L’image du dragon', 'L’Irlande, terre de mythes et de légendes'] },
  { title: 'Arts et expression des sentiments', examples: ['Le pouvoir évocateur de la musique', 'L’imagerie des fêtes de fin d’année'] }
]
const cinquieme = [
  { title: 'Portrait, autoportrait', examples: ['Les yearbooks et la valorisation des talents des élèves', 'Les familles présidentielles américaines'] },
  { title: 'Le quotidien : lieux, rythmes, saisons', examples: ['Rythmes de vie : les moyens de déplacement', 'Autour de la table'] },
  { title: 'Le réel et l’imaginaire', examples: ['L’imaginaire pour penser le réel dans la littérature fantastique', 'Rêveries initiatiques (naviguer avec Mark Twain)'] },
  { title: 'École et loisirs', examples: ['Les clubs à l’école', 'Découvrir des formes scolaires inhabituelles'] },
  { title: 'Des langues, des lieux, des histoires', examples: ['Migrations : lieux de passage, lieux de mémoire', 'Écrire sur la ville, écrire dans la ville'] },
  { title: 'Le Royaume-Uni', examples: ['Du Nord au Sud : un Royaume-Uni aux multiples identités', 'La BBC, une institution dans la vie des familles britanniques'] }
]
const quatrieme = [
  { title: 'Sport et société', examples: ['Le hockey sur glace : une institution au Canada', 'Le cricket dans les pays du Commonwealth'] },
  { title: 'Voyages et explorations', examples: ['Ernest Shackleton et l’Endurance', 'La conquête spatiale : l’espace de tous les possibles'] },
  { title: 'Villes, villages, quartiers', examples: ['Melbourne, the Garden City', 'Poundbury, Dorset : ville nouvelle'] },
  { title: 'Inventer, innover, créer', examples: ['Révolution numérique et évolution sociale', 'La création artistique pour sensibiliser notre regard'] },
  { title: 'Langages et messages artistiques', examples: ['La musique, langage artistique et politique', 'La mécanique du gag'] },
  { title: 'L’Irlande', examples: ['Les traditions irlandaises à l’heure de la modernité', 'The Wild Atlantic Way : une route source d’inspiration'] }
]
const troisieme = [
  { title: 'À la rencontre de l’autre', examples: ['La rencontre dans les œuvres de fiction ou les œuvres d’art', 'Les couples célèbres'] },
  { title: 'Travailler hier, aujourd’hui, demain', examples: ['Le travail des enfants a-t-il vraiment disparu dans tous les pays de l’aire anglophone ?', 'Teen jobs : les petits boulots des adolescents américains hier et aujourd’hui'] },
  { title: 'Voyages et migrations', examples: ['Migrations internes aux États-Unis', 'Migration vers l’Australie'] },
  { title: 'Langages et médias', examples: ['Grands discours, grands orateurs', 'La publicité, entre communication et soft power'] },
  { title: 'Formes de l’engagement', examples: ['L’engagement politique pour les droits des femmes ou des minorités', 'L’engagement individuel au service de la communauté'] },
  { title: 'Les États-Unis', examples: ['L’expédition de Lewis et Clark', 'Chicago, ville représentative des États-Unis ?'] }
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
const terminale = [
  { title: 'Espace privé et espace public', examples: ['Les chasses aux sorcières, de Salem à Hollywood, tribunal médiatique et procès d’intentions', 'Les espaces de travail, privés ou publics'] },
  { title: 'Territoire et mémoire', examples: ['Histoire et mémoire de l’esclavage et de la colonisation dans les sociétés du monde anglophone', 'Les commémorations au sein du Commonwealth'] },
  { title: 'Fictions et réalités', examples: ['La dystopie, une catharsis sociétale ?', 'Le rêve américain à travers la fiction : le questionnement d’un mythe'] },
  { title: 'Enjeux et formes de la communication', examples: ['Chacun sa vérité ? Le défi du complotisme', 'Forme et portée du discours politique, de Winston Churchill aux réseaux sociaux'] },
  { title: 'Citoyenneté et mondes virtuels', examples: ['La vie connectée est-elle synonyme de vie exposée ?', 'Nouvelles modalités d’apprentissage à l’heure de l’intelligence artificielle dans le monde éducatif anglophone'] },
  { title: 'Le Royaume-Uni et ses nations', examples: ['Un Royaume toujours uni ?', 'La BBC, vecteur de soft power britannique ?', 'Glasgow et Édimbourg : deux visages de l’Écosse en mutation', 'L’Irlande du Nord : identités plurielles ?'] }
]

const outcomes = {
  A1: {
    reception: 'Reconnaître des mots familiers et des informations très simples avec des images, des gestes ou une écoute lente et répétée.',
    production: 'Nommer et décrire très simplement un personnage, un lieu ou un objet avec un modèle.',
    interaction: 'Saluer, poser une question courte, y répondre avec de l’aide et transmettre un nom ou un nombre.'
  },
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
  'A2+ / B1': {
    reception: 'Repérer les points principaux et quelques détails d’un document factuel sur un sujet familier en langue claire.',
    production: 'Raconter un évènement et justifier brièvement une opinion en reliant des phrases simples.',
    interaction: 'Prendre des initiatives dans un échange familier, faire préciser et résumer des informations pour un pair.'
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
  },
  B2: {
    reception: 'Suivre un document complexe sur un sujet assez familier, distinguer faits et points de vue, repérer le ton, l’intention et la structure de l’argumentation.',
    production: 'Développer une argumentation claire, détaillée et cohérente, hiérarchiser les preuves et adapter son propos au public.',
    interaction: 'Réagir avec précision aux arguments d’autrui, relancer spontanément un échange et synthétiser des points de vue issus de plusieurs sources.'
  }
}

const programmes = {
  sixieme: { axes: sixieme, levels: { LVA: 'A1+', LVB: 'A1' }, page: 5, activities: 7 },
  cinquieme: { axes: cinquieme, levels: { LVA: 'A2', LVB: 'A1+' }, page: 13, activities: 14 },
  quatrieme: { axes: quatrieme, levels: { LVA: 'A2+', LVB: 'A1+' }, page: 20, activities: 21 },
  troisieme: { axes: troisieme, levels: { LVA: 'B1', LVB: 'A2' }, page: 28, activities: 29 },
  seconde: { axes: seconde, levels: { LVA: 'B1+', LVB: 'A2+', LVC: 'A1+' }, page: 6, activities: 8, lvc: 16 },
  premiere: { axes: premiere, levels: { LVA: 'B1+', LVB: 'B1', LVC: 'A2' }, page: 20, activities: 21, lvc: 29 },
  terminale: { axes: terminale, levels: { LVA: 'B2', LVB: 'B1', LVC: 'A2+ / B1' }, page: 33, activities: 35, lvc: 35 }
} as const

// Until the staged rollout, the cycle programme and the annual Eduscol
// descriptors apply together. The latter are not uniform end-of-cycle minima.
const cycleDescriptors = {
  cinquieme: { LVA: 'A2', LVB: 'A1', file: 'anglais5eattenduspdf-99816.pdf' },
  quatrieme: { LVA: 'A2+', LVB: 'A1+', file: 'anglais4eattendusv3pdf-102249.pdf' },
  troisieme: { LVA: 'B1', LVB: 'A2', file: 'lv-anglais3eattenduspdf-97281.pdf' }
} as const
const rollout = { sixieme: 2025, cinquieme: 2026, quatrieme: 2027, troisieme: 2028, seconde: 2025, premiere: 2026, terminale: 2026 }
export const newProgrammeFrom = (grade: Grade) => rollout[gradeLevel(grade)]
export const firstSchoolYear = (grade: Grade) => isCollege(grade) ? 2025 : newProgrammeFrom(grade)
export function programmeKey(grade: Grade, year: number) {
  return isCollege(grade) && year < newProgrammeFrom(grade) ? 'cycle4' : gradeLevel(grade)
}
export const languagesFor = (grade: Grade) => isCollege(grade) ? languages.slice(0, 2) : languages
export const yearLabel = (year: number) => `${year}–${year + 1}`
export function defaultProfile(date = new Date()) {
  return {
    grade: 'seconde' as Grade, language: 'LVA' as Language,
    year: Math.max(2026, date.getFullYear() - Number(date.getMonth() < 8)),
    group: '', count: 4, minutes: 55
  }
}

export function curriculum({ grade, language, year }: Pick<ReturnType<typeof defaultProfile>, 'grade' | 'language' | 'year'>) {
  const level = gradeLevel(grade)
  const tech = grade !== level
  const college = isCollege(grade)
  const cycle = programmeKey(grade, year) === 'cycle4' && isCollege(level) && level !== 'sixieme' ? cycleDescriptors[level] : undefined
  const spec = programmes[level]
  const axes = cycle ? cycle4 : spec.axes
  const levels: { LVA: keyof typeof outcomes; LVB: keyof typeof outcomes; LVC?: keyof typeof outcomes } =
    cycle ? { LVA: cycle.LVA, LVB: cycle.LVB } : spec.levels
  const target = levels[language] ?? levels.LVA
  const references = cycle ? cycleReferences : college ? collegeReferences : lyceeReferences
  const page = cycle ? 44 : spec.page
  const activities = language === 'LVC' && 'lvc' in spec ? spec.lvc : spec.activities
  const cycleGoal = language === 'LVB'
    ? 'En LV2, le niveau A2 est attendu dans au moins deux activités langagières en fin de cycle.'
    : 'En LV1, au moins A2 est attendu dans les cinq activités langagières en fin de cycle ; les activités permettent d’atteindre B1 dans plusieurs d’entre elles.'
  const targetNote = target === 'A2+ / B1'
    ? 'Cible de fin d’année en LVC : le niveau B1 est visé au moins partiellement selon les activités langagières.'
    : target.endsWith('+')
      ? 'Cible de fin d’année. Le signe + indique que le niveau supérieur est atteint dans au moins une activité langagière.'
      : 'Cible de fin d’année. Adaptez les objectifs de chaque séquence à la progression de la classe.'
  return {
    subject: college ? `Anglais · Collège · Cycle ${grade === 'sixieme' ? 3 : 4}` : 'Anglais · Lycée général et technologique · Hors spécialité',
    grade: gradeName[grade], year: yearLabel(year), language, levels, target,
    targetLabel: cycle ? 'Repère de progression' : 'Cible annuelle',
    targetNote: cycle ? `Repère de travail ${target} d’après les attendus Éduscol. ${cycleGoal}` :
      grade === 'sixieme' && language === 'LVB' ? `LVB en dispositif bilangue. ${targetNote}` : targetNote,
    effectiveFrom: cycle ? 2020 : newProgrammeFrom(grade),
    newProgrammeFrom: newProgrammeFrom(grade),
    checkedOn: '2026-12-14',
    annex: `${references[1].url}#page=${page}`,
    outcomes: outcomes[target],
    outcomesSource: cycle ? `https://eduscol.education.gouv.fr/sites/default/files/document/${cycle.file}` : `${references[1].url}#page=${activities}`,
    axisLabel: cycle ? 'Thème' : 'Axe',
    axes: axes.map((axis, index) => ({ number: index + 1, ...axis })),
    requiredAxes: cycle ? null : tech ? 3 : 5,
    axisSixRequired: !tech && axes.length === 6,
    annualRule: cycle ? `Quatre thèmes culturels sur le cycle, sans quota annuel. Les nouveaux axes de ${gradeName[grade].toLowerCase()} s’appliquent à la rentrée ${newProgrammeFrom(grade)}.`
      : grade === 'sixieme' ? 'Les cinq axes sont obligatoires sur l’année de sixième.' : tech
      ? 'Au moins trois axes sur l’année. L’axe 6 est vivement recommandé.'
      : 'Cinq axes sur six sur l’année, dont obligatoirement l’axe 6.',
    sequenceRule: cycle ? 'Ordre et approche au choix du professeur. Ancrer les thèmes dans les cultures anglophones. Les pistes sont indicatives.'
      : 'Un axe ou deux reliés par une problématique commune. Au moins un objet d’étude par axe, ancré dans la réalité culturelle anglophone. Les exemples sont indicatifs.',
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
