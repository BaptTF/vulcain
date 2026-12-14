import type { Course, Lesson, LessonDetails, Plan, Profile, Support } from './contract.js'
import { collegeDetails, collegePlan, collegeReply } from './college-guided.js'
import { curriculum, gradeLevel, gradeName, isCollege, programmeKey, type Grade, type Skill } from './curriculum.js'
import { fold, topicFor } from './topics.js'

const lessonNumbers = ['une', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix']
const collegeNames: Record<string, Grade> = {
  6: 'sixieme', sixieme: 'sixieme', 5: 'cinquieme', cinquieme: 'cinquieme',
  4: 'quatrieme', quatrieme: 'quatrieme', 3: 'troisieme', troisieme: 'troisieme'
}

export function detectProfile(text: string, currentGrade?: Profile['grade']): Partial<Profile> {
  const words = fold(text)
  const result: Partial<Profile> = {}
  // Keep clause boundaries: "6e, séance sur…" names a class; "la 6e séance" does not.
  const classes = text.split(/[.,;:!?\n–—]/).map(fold).join(' / ')
    .replace(/\b(premieres?|1ere|1re|secondes?|2n?des?|(?:six|cinqu|quatr|trois)iemes?|[3-6]e(?:me)?s?) (?=seance|activite|etape|fois|partie|idee|question|personne|guerre|document|support|exercice|chapitre|jour|semaine|lecon|paragraphe|axe|theme|place|avenue)/g, '')
    .replace(/\b(tache|activite|evaluation|production|phase|etape)s? terminales?\b/g, '')
  const college = classes.match(/\b(?:([3-6])e(?:me)?(?:[a-z]|\d{1,2})?|((?:six|cinqu|quatr|trois)ieme)s?)\b/)
  const series = classes.match(/\b(t?)(?:stmg|sti2d|st2s|stl|std2a|sthr|s2tmd|stav)\b/)
  const tech = series || /\b(technologique|techno)\b/.test(classes)
  const audience = classes.replace(/\b(support|document|texte|extrait|video|audio)s? (de |en )?(niveau )?b2\b/g, '')
  const b2 = /(?:^|\b(niveau|cecrl|sequence|cours|classe|groupe|objectif|mes|en|terminales?|tles?) )b2\b/.test(audience)
  if (college) result.grade = collegeNames[college[1] || college[2]]
  else if (series?.[1] || /\b(terminales?|tles?)\b/.test(classes)) result.grade = tech ? 'terminale_technologique' : 'terminale'
  else if (tech) result.grade = 'technologique'
  else if (/\b(premieres?|1ere|1re)\b/.test(classes)) result.grade = 'premiere'
  else if (/\b2n?des?\b|(?:^|\b(?:en|de|pour|niveau|classe|mes|les|des|aux|nos) )secondes?\b/.test(classes)) result.grade = 'seconde'
  else if (b2) result.grade = currentGrade && gradeLevel(currentGrade) !== currentGrade ? 'terminale_technologique' : 'terminale'
  const rank = words.match(/\blv ?([abc12])\b/)
  if (rank) result.language = rank[1] === '1' ? 'LVA' : rank[1] === '2' ? 'LVB' : `LV${rank[1].toUpperCase()}` as Profile['language']
  else if (b2 && result.grade && gradeLevel(result.grade) === 'terminale') result.language = 'LVA'
  const schoolYear = words.match(/\b(?:rentree|annee scolaire) (?:de )?(20\d{2})\b/)
  if (schoolYear && +schoolYear[1] >= 2025) result.year = +schoolYear[1]
  for (const [, word] of words.matchAll(/\b(10|[1-9]|[a-z]+) seances?\b(?! par\b)/g)) {
    const count = Number(word) || lessonNumbers.indexOf(word) + 1
    if (count) result.count = count
  }
  const schedule = words.replace(/\b(audio|video|film|extrait|podcast|documentaire|enregistrement)( de)? \d+ ?min(ute)?s?\b/g, '')
  const minutes = schedule.match(/\b(\d{2,3}) ?min(?:ute)?s?\b/)
  if (minutes && +minutes[1] >= 25 && +minutes[1] <= 120) result.minutes = +minutes[1]
  return result
}

export function shortTitle(brief: string, profile: Profile) {
  const compact = brief.replace(/\s+/g, ' ').trim()
  return topicFor(brief, profile)?.title ?? (compact.length > 65 ? `${compact.slice(0, 62)}…` : compact)
}

function project(messages: string[], fallback: string, college: boolean) {
  const choices: [RegExp, string, string, Skill][] = [
    [/\b(podcast|audio|radio)\b/, 'Record a short podcast for the school radio. Open with the question, explain two pieces of evidence and end with your own answer.', 'Record a short podcast for our class radio.', 'EOC'],
    [/\b(debat|debate|joute|reunion|dialogue|interview)\b/, 'Hold a class debate. Use two details from the documents, respond to a different view and agree on a closing statement.', 'Talk to a partner. Ask a question and listen. Swap roles.', 'EOI'],
    [/\b(affiche|poster|exposition)\b/, 'Design a poster for our school exhibition. Write a headline, two evidence-based captions and a question for the audience.', 'Make a poster for our class. Add a title and labels.', 'EE'],
    [/\b(article|lettre|journal|ecrit|ecrite)\b/, 'Write a column for our English-language school magazine. Introduce the issue, contrast two views and justify your conclusion.', 'Write a short message for our partner class.', 'EE'],
    [/\b(oral|orale|expose|speech)\b/, 'Give a short talk to your exchange partners. Use two details from a source, explain your point of view and answer a question.', 'Give a short talk to our partner class.', 'EOC']
  ]
  for (const words of messages.map(fold)) {
    const selected = choices.find(([pattern]) => pattern.test(words))
    if (selected) return { task: selected[college ? 2 : 1], skill: selected[3] }
  }
  const skill: Skill = /meeting|interview/i.test(fallback) ? 'EOI' : /write|label|panel|captions|card/i.test(fallback) ? 'EE' : 'EOC'
  return { task: fallback, skill }
}

const cue: Record<Support['kind'], string> = {
  Image: 'Hide the caption. Describe the foreground and a detail in the background. What changes when you read the caption?',
  Texte: 'Scan the title and opening lines. Underline three related words and explain what they tell you about the author’s purpose.',
  Audio: 'Listen once for the speaker and topic. Listen again for two key words. Compare your notes with a partner.',
  Vidéo: 'Watch without sound and predict the message. Watch again with sound. Which two clues confirm or challenge your prediction?',
  Document: 'Identify the source, audience and purpose. Select one detail that helps you answer the key question.'
}

function lessonSeries(course: Course, finalSkill: Skill, question: string): Lesson[] {
  const { count } = course.profile
  const rows: Lesson[] = []
  const add = (title: string, goal: string, activity: string, skills: Skill[], support?: Support) =>
    rows.push({ title, goal, activity, skills, supportId: support?.id ?? '' })
  const input = (s?: Support): Skill => s?.kind === 'Audio' || s?.kind === 'Vidéo' ? 'CO' : 'CE'
  const [first, second] = course.supports
  if (count > 1) add('First impressions', 'Formuler des hypothèses et justifier une première lecture.',
    `Révéler le support progressivement. Classer les indices en deux colonnes : “I notice” et “I wonder”. Poser la question : ${question}`, [input(first), 'EOI'], first)
  const practice: [string, string, string, Skill[]][] = [
    ['Read between the lines', 'Prélever des indices et en déduire un point de vue.', 'Par deux, relier trois indices à l’intention de l’auteur. Faire justifier une interprétation concurrente.', [input(second ?? first), 'MED']],
    ['Another perspective', 'Reformuler pour un camarade qui n’a pas vu le document.', 'En groupes experts, préparer une explication sans reprendre les mots de la source, puis confronter les interprétations.', ['MED', 'EOI']],
    ['The language lab', 'S’approprier les outils de langue du projet.', 'Repérer deux tournures dans le corpus et modifier un paramètre : époque, locuteur ou destinataire. Lire les deux versions à voix haute.', ['EE', 'EOC']],
    ['Whose voice is missing?', 'Mettre à distance le point de vue d’un auteur.', 'Identifier un acteur peu représenté. Rédiger une question à son intention et distinguer ce que le document permet ou non d’affirmer.', ['CE', 'EE']],
    ['A minute to convince', 'Construire un argument en temps limité.', 'Tirer une objection au sort. Préparer un argument étayé et réagir à la reformulation d’un pair.', ['EOI', 'EOC']],
    ['Fact or opinion?', 'Distinguer faits et jugements.', 'Trier les affirmations du groupe. Rattacher chaque fait à une source et nuancer deux jugements.', ['CE', 'MED']],
    ['The editorial meeting', 'Hiérarchiser les idées du groupe.', 'Confronter trois titres possibles et négocier la sélection de deux indices décisifs pour le public visé.', ['EE', 'EOI']],
    ['Peer review', 'Améliorer la précision de sa production.', 'Échanger les brouillons et signaler une réussite et une ambiguïté. Corriger la formulation puis expliquer le changement.', ['MED', 'EE']]
  ]
  for (let i = 1; i < count - 1; i++) {
    const support = course.supports[i]
    if (i === count - 2 && count >= 4) {
      add('From evidence to a draft', 'Préparer la tâche finale à partir des documents.', 'Organiser deux idées et deux indices. Tester une première version en binôme ; préciser une référence et améliorer une transition.', [finalSkill, 'MED'])
    } else add(...practice[i - 1], support)
  }
  add(count === 1 ? 'From clues to a conclusion' : 'Your turn', 'Répondre à la problématique en autonomie.',
    'Faire présenter la production au public prévu. Les pairs relèvent une preuve convaincante et posent une question. Terminer par une autoévaluation.', [finalSkill, 'MED'], count === 1 ? first : count === 2 ? second : undefined)
  return rows
}

export function guidedPlan(course: Course, instruction = ''): Plan {
  const { title, profile, brief, messages } = course
  const guide = curriculum(profile)
  const topic = topicFor(`${title} ${brief}`, profile)
  const latest = [instruction, ...messages.filter(m => m.role === 'user').reverse().map(m => m.text), brief]
  const namedAxis = latest.map(t => fold(t).match(/\b(?:axe|theme) ([1-6])\b/)).find(Boolean)
  const axis = namedAxis && +namedAxis[1] <= guide.axes.length
    ? +namedAxis[1] : topic?.axes[programmeKey(profile.grade, profile.year)] ?? 1
  const matched = topic && topic.sources.slice(0, 2).every(id => course.supports.some(s => s.id === id))
  if (isCollege(profile.grade)) {
    const fallback = matched ? topic.task : 'Show our partner class one thing you learned. Use a picture or a word card.'
    const { task, skill } = project(latest, fallback, true)
    return collegePlan(course, topic, axis, task, skill)
  }
  const fallback = matched ? topic.task : `Present “${title}” at your school’s English club. Select two pieces of evidence and explain how they have changed your point of view.`
  const { task, skill } = project(latest, fallback, false)
  const question = topic?.question ?? `What different stories can we tell about “${title}”?`
  const result: Plan = {
    question, finalTask: task, angles: [{ axis, focus: topic?.focus ?? title.slice(0, 400) }],
    vocabulary: topic?.vocabulary ?? 'a point of view, evidence, to suggest, to contrast, to challenge, a bias',
    grammar: topic?.grammar ?? 'Justifier avec because, nuancer avec might, opposer deux idées avec whereas.',
    pronunciation: topic?.pronunciation ?? 'Accentuer les mots porteurs de sens et marquer une pause entre les arguments.',
    lessons: lessonSeries(course, skill, question)
  }
  if (guide.target === 'B2') {
    result.grammar += ' Introduire une concession avec although ou even if, puis préciser la portée de son argument.'
    result.finalTask += ' Weigh the evidence, address a counterargument and explain how it affects your conclusion.'
  } else if (guide.target === 'A2+ / B1') {
    result.finalTask += ' Link your ideas with a reason and an example. Rephrase one point for a classmate.'
  } else if (guide.target.startsWith('A')) {
    result.vocabulary = result.vocabulary.split(',').slice(0, 4).join(',')
    result.grammar = 'Relier des phrases courtes avec and, but et because. Poser une question simple à un pair.'
    result.finalTask += ' Use short sentences and the word bank.'
    if (guide.target === 'A1+') result.finalTask = 'Show a partner a detail from a document. Name it and describe it in three short sentences. Ask one simple question.'
  }
  return result
}

export function guidedReply(course: Course, message: string) {
  const proposal = guidedPlan(course, message)
  if (isCollege(course.profile.grade)) return collegeReply(course, proposal, message)
  const guide = curriculum(course.profile)
  const { axis, focus } = proposal.angles[0]
  const doc = course.supports[0]
  const context = `${gradeName[course.profile.grade]} ${course.profile.language} · cible annuelle ${guide.target}`
  const support = doc ? `**${doc.title}** — ${doc.note}` : 'Je n’ai pas de document sélectionné. Choisissez un support anglophone ou ajoutez votre propre extrait.'
  const words = fold(message)
  if (/\b(differencier|differenciation|difficultes?|fragiles?|heterogenes?)\b/.test(words)) {
    return `**Deux niveaux d’aide** pour « ${course.title} » :\n\n- Donner une banque de mots (${proposal.vocabulary}) et l’amorce « I notice … so I think … ».\n- Pour aller plus loin, faire nuancer le même argument avec « Yet … » et chercher une limite du document.\n\nSouhaitez-vous terminer par un oral ou une production écrite ?`
  }
  if (/\b(support|supports|sources|documents|video|photo)\b/.test(words) && course.messages.length) {
    return `${support}\n\nPour différencier, montrez d’abord le titre seul. Demandez ensuite : *Which detail made you change your mind?*`
  }
  if (course.messages.length) return `**Tâche possible** · ${proposal.finalTask}\n\nPour l’entraînement, je propose : ${proposal.lessons[Math.max(0, proposal.lessons.length - 2)].activity}\n\nLe plan reste modifiable avant de construire les fiches.`
  const framing = topicFor(course.brief, course.profile) ? `**Axe ${axis} · ${guide.axes[axis - 1].title}**\n\n${focus}` : `**Sujet à préciser** · ${course.title}\n\nChoisissez un lieu, une époque ou une voix du monde anglophone et vérifiez l’axe proposé dans le plan.`
  return `${context}\n\n${framing}\n\n*${proposal.question}*\n\n${support}\n\nPour la tâche finale, préférez-vous un podcast, un débat ou une production écrite ?`
}

export function guidedDetails(course: Course, plan: Plan): LessonDetails {
  if (isCollege(course.profile.grade)) return collegeDetails(course, plan)
  const { target } = curriculum(course.profile)
  const basic = target.startsWith('A')
  const advanced = target === 'B2'
  const frames = advanced
    ? ['The author implies …, as shown by …', 'Whereas … stresses …, … downplays …', 'Admittedly …, yet the evidence suggests …']
    : ['I can see … / I think … because …', 'According to …, … / This suggests …', 'I agree with …, but … / In contrast, …']
  const coherence = advanced
    ? 'Hiérarchiser les arguments, reformuler une objection et y répondre en nuançant sa conclusion.'
    : basic ? 'Relier des énoncés simples et compréhensibles avec and, but ou because.' : 'Articuler le propos, développer un exemple et nuancer un point de vue.'
  const count = plan.lessons.length
  return {
    lessons: plan.lessons.map((lesson, i) => {
      const source = course.supports.find(s => s.id === lesson.supportId)
      const final = i === count - 1
      const previous = plan.lessons[i - 1]?.title
      const starters = [
        `Écrire « ${course.title} » au tableau. Chaque élève propose deux mots et une question, puis compare avec un voisin.`,
        `Sans notes, reconstituer trois mots de « ${previous} » et les réutiliser dans une phrase.`,
        `Donner 30 secondes pour reformuler la question « ${plan.question} » à un pair. Recueillir deux réponses provisoires.`
      ]
      const prompt = source?.studentPrompt ?? (source ? cue[source.kind] : '')
      const practice = [
        'Choose one piece of evidence from your notes. Say where it came from and what it suggests.',
        'Sort three pieces of evidence into facts and opinions. Justify one choice.',
        'Explain one source to a partner who has not seen it. Ask them to repeat the main point in their own words.',
        `Use two expressions from the word bank to rewrite a sentence. Explain what changed.`,
        'Identify someone whose voice is missing. Write a question for them.',
        'Ask a partner to challenge your claim. Respond with an example from the documents.',
        'Trade two statements with a classmate. Which can you check in a source? How can you soften the other?',
        'Suggest three headlines. Agree on one with a partner and justify your choice.'
      ]
      const challenge = [
        'Suggest another interpretation of one clue. What would you need to check?',
        'Compare this source with the first one. Which idea has changed?',
        'Give an example of a detail that is easy to misunderstand. Clarify it.',
        'Try two ways of linking your ideas. Which sounds more convincing?'
      ]
      const rehearsal = i === count - 2 && count >= 4
      const task = rehearsal
        ? 'Outline your final project. Link two points to specific clues. Test your first version with a partner and improve one transition.'
        : practice[i] ?? 'Read your partner’s draft. Name a strength and suggest a more precise phrase.'
      const instructions = final ? `${prompt ? `${prompt} ` : ''}${plan.finalTask}` : prompt || task
      return {
        starter: final && i > 0 ? 'Annoncer les critères. En binôme, donner un argument et nommer la source qui permet de l’étayer.' : starters[i % starters.length],
        steps: source?.note ?? (final ? 'Distribuer la grille de réussite. Prévoir un premier essai puis une reprise après retour d’un pair.' : 'Attribuer les rôles de rapporteur et de vérificateur. Les inverser pour la deuxième proposition.'),
        instructions,
        answer: source?.teacherKey ?? (final
          ? `Attendre une prise de position sur « ${plan.question} », un indice attribué et une explication du lien entre les deux. Accepter les lectures divergentes si elles sont étayées.`
          : `Distinguer observation et hypothèse. Faire citer un indice précis${source ? ` de « ${source.title} »` : ''} ; refuser une intention prêtée sans justification.`),
        help: `Proposer cette amorce : ${frames[i % frames.length]} ${basic ? 'Autoriser un lexique illustré et un essai à deux.' : 'Accorder une minute de préparation avec cinq mots-clés.'}`,
        challenge: final ? 'Respond to one question from your audience. Explain what you would improve.' : challenge[i % challenge.length],
        takeaway: final ? 'I used to think … Now I think … because …' : `${frames[i % frames.length]} Write one sentence using a new word.`
      }
    }),
    criteria: [
      `Respecter le format, le destinataire et répondre à « ${plan.question} ».`,
      'Appuyer la réponse sur des indices précis, sourcés et replacés dans leur contexte culturel.',
      coherence,
      `Réinvestir le lexique et les formes travaillées. ${plan.lessons.at(-1)?.skills.includes('EE') ? 'Soigner la lisibilité, la ponctuation et les accords.' : 'Rendre le message intelligible par le rythme et l’accentuation.'}`
    ]
  }
}
