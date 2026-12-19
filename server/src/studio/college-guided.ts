import type { Course, Lesson, LessonDetails, Plan, Support } from './contract.js'
import { curriculum, type Skill } from './curriculum.js'
import { fold, topicFor, type Topic } from './topics.js'
import { languageDetails, languageLessons, situation } from './language.js'
import { exploration, groupMaterials, lessonSources, materials } from './materials.js'

function scaffolding(target: string) {
  if (target === 'A1') return {
    task: 'Use the word bank. Give two short sentences.',
    grammar: 'Reprendre une phrase modèle en changeant un mot.',
    frame: 'This is … / It is …', challenge: 'Ask: “What is it?”',
    help: 'Montrer une image par mot. Faire écouter, pointer, répéter ensemble, puis essayer à deux.',
    criterion: 'Produire deux énoncés très courts, même séparés par des pauses, à partir du modèle.'
  }
  if (target === 'A1+') return {
    task: 'Use three short sentences. Join two ideas with “and”.',
    grammar: 'Associer deux informations avec and et poser une question courte.',
    frame: 'I can see … and … / What about you?', challenge: 'Add a detail. Ask your partner a question.',
    help: 'Associer images et mots, répéter en écho, puis cacher une étiquette à chaque essai en binôme.',
    criterion: 'Donner trois informations simples et en relier deux avec and.'
  }
  if (target === 'A2') return {
    task: 'Link your ideas with “and” or “but”. Give one reason with “because”.',
    grammar: 'Relier les phrases avec and et but, puis donner une raison avec because.',
    frame: 'First … Then … / I chose … because …', challenge: 'Ask a classmate a question. Tell us their answer.',
    help: 'Distribuer des cartes de mots et de connecteurs. Faire ordonner les idées puis tester le message en binôme.',
    criterion: 'Relier des phrases simples et donner une raison compréhensible.'
  }
  if (target === 'A2+') return {
    task: 'Compare two details. Explain one difference to a partner in your own words.',
    grammar: 'Comparer avec both et unlike ; organiser un court récit avec first, then et finally.',
    frame: 'Both … and … / Unlike …, …', challenge: 'Ask for more information. Explain it to another group.',
    help: 'Donner un tableau à deux colonnes puis le retirer progressivement. Faire reformuler un détail par le partenaire.',
    criterion: 'Comparer deux éléments et en reformuler clairement la différence pour un pair.'
  }
  return {
    task: 'Tell the story in your own words. Give your opinion and support it with a detail from the source.',
    grammar: 'Raconter au passé, distinguer fait et opinion et justifier avec because ou for example.',
    frame: 'At first … Later … / In my view … because …', challenge: 'Summarise a different view. How would you respond?',
    help: 'Faire préparer trois mots-clés, puis relancer sans texte rédigé. Distinguer observation et point de vue.',
    criterion: 'Organiser un court récit et expliquer un point de vue personnel à partir d’un exemple.'
  }
}

const stages = [
  ['First clues', 'Repérer le thème et des mots connus.', 'Révéler un indice à la fois. Montrer ou mimer un mot ; chacun l’associe à une image puis le répète.', 'Pick two words. Draw them and say them aloud.'],
  ['Find a match', 'Associer un mot, une image et une information.', 'Distribuer des cartes à apparier. Modéliser une question. Faire demander la carte manquante à un partenaire.', 'Match a word to a picture. Ask your partner for the missing card.'],
  ['Tell a friend', 'Transmettre une information à un camarade.', 'En binôme, A décrit un détail, B le dessine. Comparer et inverser les rôles.', 'Describe one detail. Your partner draws it. Swap roles.'],
  ['Sound check', 'Rendre les mots-clés intelligibles.', 'Modéliser les groupes rythmiques. Faire scander les syllabes fortes puis répéter par deux.', 'Listen and repeat. Clap on the strong beat.'],
  ['In order', 'Ordonner des éléments simples.', 'Donner trois étiquettes à ordonner. Faire verbaliser un choix puis reconstruire la suite à deux.', 'Put three cards in order. Say what comes first.'],
  ['A new detail', 'Enrichir la description.', 'Faire compléter une phrase modèle avec un détail du support. Tester la nouvelle version en binôme.', 'Choose one sentence. Add a new word. Read it to a friend.'],
  ['Ask me', 'Demander une précision.', 'Préparer une carte-question par binôme. La faire circuler et recueillir deux réponses.', 'Write one question. Ask two people.'],
  ['Memory game', 'Réactiver le lexique sans modèle.', 'Masquer trois cartes. Faire retrouver les mots manquants puis employer chacun dans une phrase.', 'Close your notebook. Can you name the three missing words?']
]
const rehearsal = ['Try it out', 'S’entraîner à la tâche finale.', 'Donner les critères. Tester une première version à deux, faire repérer une réussite et améliorer un détail.', 'Try your project with a partner. Change one thing and try again.']
const finish = ['Your turn', 'Réaliser la tâche pour un destinataire.', 'Présenter la production. Un pair montre ou reformule un élément compris. Autoriser une reprise après son retour.', '']

function stage(index: number, count: number) {
  if (index === count - 1) return finish
  if (count >= 3 && index === count - 2) return rehearsal
  return stages[index]
}

function followUp(index: number, count: number, target: string) {
  const beginner = target.startsWith('A1')
  const { frame, challenge } = scaffolding(target)
  if (index === count - 1) return {
    challenge: beginner ? 'Show your work to a friend. Ask: “Do you like it?”' : 'Answer a question from your audience without reading your notes.',
    takeaway: beginner ? 'Finish: “Now I can say …”' : 'Finish: “One thing I can now explain is …”'
  }
  if (index === 0) return {
    challenge: beginner ? 'Hide the word bank. Say two words again.' : 'Pick a second detail. How does it change your first idea?',
    takeaway: beginner ? 'Draw one thing. Write its name.' : 'Write one fact and one question.'
  }
  if (stage(index, count) === rehearsal) return {
    challenge: beginner ? 'Try again without the word bank.' : 'Explain your idea to a new partner. What needs to be clearer?',
    takeaway: beginner ? 'Say one sentence from your project.' : 'Write one sentence you want to improve.'
  }
  return { challenge, takeaway: `Complete: ${frame}` }
}

export function collegePlan(course: Course, topic: Topic | undefined, axis: number, task: string, finalSkill: Skill, scene: ReturnType<typeof situation>): Plan {
  const { count } = course.profile
  const { target } = curriculum(course.profile)
  const support = scaffolding(target)
  const lessons = course.supports.length ? groupMaterials(course.supports, count).map((group, i): Lesson => {
    const step = stage(i, count)
    const [title, goal, activity] = step
    const skills: Skill[] = step === finish || step === rehearsal ? [finalSkill, 'MED']
      : [i === 2 ? 'MED' : 'EOI', i === 6 ? 'EE' : 'EOC']
    const start = group.length ? `Dans l’ordre, ${exploration(group)}. ` : ''
    return { title, goal: `${goal} ${support.grammar}`, activity: `${start}${activity}`, ...lessonSources(group, skills) }
  }) : languageLessons(course, scene, finalSkill)
  const vocabulary = topic?.vocabulary ?? 'a place, a name, a picture, a word, a detail, a story'
  return {
    angles: [{ axis, focus: topic?.focus ?? course.title }],
    question: topic?.question ?? (course.supports.length ? 'What can we show our partner class?' : scene.question),
    finalTask: `${task} ${support.task}`,
    vocabulary: target === 'A1' ? vocabulary.split(', ').slice(0, 4).join(', ') : vocabulary,
    grammar: [topic?.grammar, support.grammar].filter(Boolean).join(' '),
    pronunciation: topic?.pronunciation ?? 'Faire entendre puis reproduire la syllabe accentuée des mots-clés.',
    lessons
  }
}

const cues: Record<Support['kind'], string> = {
  Image: 'Look. Point to two things you know. Name them.',
  Texte: 'Read the title. Circle two words you know.',
  Document: 'Find a name or a number. Say it to a partner.',
  Audio: 'Listen twice. Say one word you hear.',
  Vidéo: 'Watch. Point to one thing you know. Watch again and listen.'
}

function prompt(source: Support, target: string) {
  if (source.id === 'tube') return 'Find Westminster and London Bridge. Trace the line. Count the stops.'
  if (source.id === 'ellis') return 'Who is sitting? Who is standing? Find the desk and the queue.'
  if (source.id === 'march') return 'Find the crowd and the child. What is she holding?'
  if (target.startsWith('A1') && source.id === 'liffey') return 'Find the word “Bridge”. Point to the river. Say its name.'
  if (target.startsWith('A1') && source.id === 'gaa') return 'Find the number of players. Draw a ball and a stick.'
  if (target.startsWith('A1') && source.id === 'kids-work') return 'Find the word “messenger”. How old is he?'
  if (target.startsWith('A') && source.level?.startsWith('B')) return cues[source.kind]
  return source.studentPrompt || cues[source.kind]
}

export function collegeReply(course: Course, plan: Plan, message: string) {
  const guide = curriculum(course.profile)
  const { focus, axis } = plan.angles[0]
  const source = course.supports[0]
  const support = scaffolding(guide.target)
  const context = `**${guide.grade} ${guide.language} · ${guide.targetLabel.toLowerCase()} ${guide.target}**`
  if (/\b(differencier|differenciation|aide|difficultes?|fragiles?|heterogenes?)\b/.test(fold(message))) {
    return `${context}\n\n${support.help}\n\n- Amorce : *${support.frame}*\n- Pour aller plus loin : *${support.challenge}*`
  }
  const intro = source ? `**${source.title}** · ${source.publisher}\n\n*${prompt(source, guide.target)}*`
    : `Exemple créé pour la classe : *${plan.lessons[0].input}*`
  return `${context}\n\n${guide.axisLabel} ${axis} · ${guide.axes[axis - 1].title} — ${focus}\n\n${intro}\n\n${support.help}\n\n**Tâche possible** · ${plan.finalTask}\n\nPréférez-vous une production orale ou écrite ?`
}

export function collegeDetails(course: Course, plan: Plan): LessonDetails {
  const { target } = curriculum(course.profile)
  const scene = situation(course, topicFor(`${course.title} ${course.brief}`, course.profile))
  const support = scaffolding(target)
  const written = plan.lessons.at(-1)?.skills.includes('EE')
  return {
    lessons: plan.lessons.map((lesson, i) => {
      const resources = materials(lesson, course.supports)
      const [source] = resources
      if (!source && lesson.input) return languageDetails(plan, i, target, scene)
      const final = i === plan.lessons.length - 1
      const practice = stage(i, plan.lessons.length)[3]
      const instruction = final ? plan.finalTask : practice
      return {
        starter: i === 0 ? `Montrer le support ou une image liée à « ${course.title} ». Modéliser deux mots du lexique et les faire retrouver.`
          : final ? 'Dire la première phrase de sa production à un partenaire. Repérer ensemble un mot à accentuer.'
          : 'Réactiver deux mots de la séance précédente sans le cahier, puis vérifier à deux.',
        steps: source?.note ?? (final ? 'Relire les critères. Laisser un essai avant le passage ou la remise du travail.'
          : `Modéliser un exemple au tableau : ${support.frame} Faire reformuler la consigne par un binôme.`),
        instructions: [...resources.map(s => prompt(s, target)), instruction].join(' '),
        answer: [...resources.map(s => s.teacherKey), final ? `Vérifier le lien avec « ${plan.question} ». ${support.criterion}`
          : !source?.teacherKey ? 'Accepter toute information vérifiable dans le support ou les notes. Faire montrer l’indice au partenaire.' : ''].filter(Boolean).join(' '),
        help: final ? 'Laisser choisir deux mots-clés à garder sous les yeux. En cas de blocage, autoriser une reprise avec le modèle.'
          : i === 0 ? support.help : `Faire compléter en binôme, puis reprendre individuellement : ${support.frame}`,
        ...followUp(i, plan.lessons.length, target)
      }
    }),
    criteria: [
      'Réaliser la tâche dans le format demandé pour le destinataire prévu.',
      'Donner un détail exact sur le lieu, les personnes ou la culture étudiés.',
      support.criterion,
      written ? 'Réutiliser les mots travaillés dans des phrases lisibles et ponctuées.'
        : 'Réutiliser les mots travaillés en les prononçant de façon compréhensible.'
    ]
  }
}
