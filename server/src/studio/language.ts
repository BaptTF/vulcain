import type { Course, Lesson, LessonDetails, Plan } from './contract.js'
import { curriculum, type Skill } from './curriculum.js'
import { exploration, groupMaterials, lessonSources } from './materials.js'
import { fold, type Topic } from './topics.js'

const scenes: Record<string, [string, string]> = {
  london: ['The Tube is faster than the bus.', 'The bus stops right outside my school.'],
  liberty: ['I can see New York from the ship.', 'We still have to wait in line on Ellis Island.'],
  yosemite: ['I want to see a bear in Yosemite.', 'Wild animals need space.'],
  rights: ['The law has changed.', 'We still march for equal rights in Washington.'],
  scotland: ['My family feels Scottish.', 'We disagree about independence.'],
  windrush: ['The passenger list gives us a name.', 'It tells us nothing about the journey to Britain.'],
  space: ['Earth looks small from the Moon.', 'I can see blue and white above the grey rocks.'],
  literacy: ['A computer suggested the first line.', 'I wrote the rest myself.'],
  art: ['I see a painting on a wall in Bristol.', 'My friend sees a protest.'],
  wonderland: ['I want to follow the rabbit.', 'I do not know the way back.'],
  family: ['My grandmother keeps a recipe book.', 'Each dish reminds her of home.'],
  portraits: ['I look confident in my portrait.', 'I was nervous that day.'],
  commonwealth: ['Our countries share a history.', 'We remember it differently.'],
  dragon: ['The Welsh dragon is red.', 'It is on a green and white flag.'],
  school: ['My school in London starts at nine.', 'We have lunch at twelve.'],
  portrait: ['She is wearing a dress.', 'She is holding a flower.'],
  dublin: ['We are in Dublin.', 'We can cross the river on foot.'],
  hurling: ['I play hurling in Ireland.', 'I need a stick and a ball.'],
  newsboys: ['I sold newspapers before school.', 'I was often late for class.']
}

export function situation(course: Course, topic?: Topic) {
  const words = fold([course.brief, ...course.supports.map(s => s.title)].join(' '))
  const news = /\b(rumeurs?|rumou?rs?|complot\w*|conspirac\w*|fake news|desinformation|fact checking)\b/.test(words)
  const past = /\b(preterit|past simple|simple past|au passe|souvenirs?|conte|halloween)\b/.test(words)
  if (past) return {
    first: 'Last night I was alone in Dublin.', second: 'I heard a knock, but nobody was there.',
    question: 'How can we make a listener want to hear the end of a story?', focus: 'Raconter une rencontre inattendue à Dublin',
    task: 'Tell a partner what happened next. Give the setting, two events and a surprising ending.',
    grammar: 'Installer le décor avec was ou were, enchaîner deux actions au prétérit avec then et suddenly.',
    vocabulary: 'last night, alone, a knock, suddenly, to hear, to turn around', past, news
  }
  if (news) return {
    first: 'Everyone at our school in Leeds is sharing the same photo.', second: 'Nobody knows when it was taken.',
    question: 'When is a story worth sharing?', focus: 'Vérifier une information avant de la diffuser dans une radio scolaire anglaise',
    task: 'Record a message for our school radio. Explain what you heard, what you doubt and what you would check before sharing it.',
    grammar: 'Distinguer fait et hypothèse avec might, rapporter une affirmation avec according to et nuancer avec although.',
    vocabulary: 'a claim, a source, to doubt, to check, reliable, to challenge', past, news
  }
  const [first, second] = topic && scenes[topic.id] || ['Our English club in Bristol can only pick one idea.', 'I want to hear a different point of view.']
  return {
    first, second, past, news,
    question: topic?.question ?? 'Which idea should we share with our partner class in Bristol?',
    focus: topic?.focus ?? course.title, vocabulary: topic?.vocabulary ?? 'a choice, to prefer, a reason, to agree, to explain',
    grammar: topic?.grammar ?? 'Justifier avec because, comparer avec whereas et nuancer avec might.',
    task: 'Answer the question for our partner class. Explain your choice using two details from today’s examples.'
  }
}

type Situation = ReturnType<typeof situation>
type Exercise = [title: string, goal: string, model: string, instruction: string, frame: string]

function exercises(scene: Situation, level: string): Exercise[] {
  const { first, second } = scene
  if (level.startsWith('A1')) return [
    ['Listen and say', 'Identifier puis nommer avec This is…', first, 'Say two words. Use one in a sentence.', 'This is …'],
    ['Ask a friend', 'Poser une question avec is et répondre brièvement.', `${second} Is that right? — Yes, it is.`, 'Ask your partner a yes/no question.', 'Is it …?'],
    ['Two details', 'Relier deux détails avec and.', `${first} ${second}`, 'Join two details with “and”.', '… and …'],
    ['My choice', 'Exprimer une préférence avec I like.', `${first} I like this idea.`, 'Say what you like. Ask a friend.', 'I like …']
  ]
  const start: Exercise = scene.past
    ? ['What happened?', 'Raconter deux actions au prétérit en les ordonnant avec then.', `${first} ${second} Then I went outside.`, 'Circle the past verbs. Tell the story again with a different ending.', 'First I … Then I …']
    : scene.news
      ? ['Spot the doubt', 'Distinguer certitude et hypothèse avec might.', `${first} ${second} It might be an old photo.`, 'Underline the guess. Give a different explanation.', 'It might …']
      : ['Explain a choice', 'Donner un avis et le justifier avec because.', `${first} ${second} — I chose the second point because it surprised me.`, 'Pick one detail. Tell a partner why it matters.', 'I chose … because …']
  return [
    start,
    ['Ask for details', 'Demander une précision avec une question en wh-.', `${first} — What makes you say that?`, 'Ask two questions about the first statement. Swap roles.', 'What makes you …?'],
    ['Pass it on', 'Reformuler pour un tiers en attribuant le propos avec according to.', `Sam: ${second} — According to Sam, this is important.`, 'Report the point to a partner. Say whose view it is.', 'According to …'],
    ['Two perspectives', 'Mettre en relief un contraste avec whereas.', `${first} ${second} — I picked the first detail, whereas Jo picked the second.`, 'Stress the words that differ. Compare your choices.', '… whereas …'],
    ['What comes next?', 'Anticiper une conséquence avec if et will.', `${first} If we change one detail, will your answer change?`, 'Change a detail. Predict the result.', 'If …, … will …'],
    ['Make a suggestion', 'Conseiller avec should et justifier son conseil.', `${second} — You should explain that point first.`, 'Give your partner one suggestion and a reason.', 'You should …'],
    ['A fresh angle', 'Proposer une interprétation prudente avec seems to.', `${first} This seems to be only part of the story.`, 'Suggest another reading. Avoid claiming certainty.', 'It seems to …'],
    ['Listen and respond', 'Rebondir sur une objection avec yet.', `${second} — I see your point, yet I have a question.`, 'Respond to a different view. Ask a follow-up question.', 'I agree, yet …'],
    ['Make a concession', 'Nuancer une prise de position avec although.', `${first} Although I agree, I would add one detail.`, 'Acknowledge one point and add a reservation.', 'Although …, …'],
    ['Have your say', 'Défendre un choix puis le nuancer avec but.', `${first} ${second} — Both points matter, but I would start with the first.`, 'Give your view. Answer one objection.', 'I think …, but …']
  ]
}

export function languageLessons(course: Course, scene: Situation, finalSkill: Skill): Lesson[] {
  const { count } = course.profile
  const rows = exercises(scene, curriculum(course.profile).target)
  return groupMaterials(course.supports, count).map((group, i) => {
    const final = i === count - 1
    const [title, goal, model, , frame] = rows[final && count > 1 ? rows.length - 1 : i % rows.length]
    const observe = group.length ? `Dans l’ordre, ${exploration(group)}. Relever un indice par support.`
      : 'Lire l’exemple à deux voix et souligner les mots utiles.'
    return {
      title, goal, input: group.length ? undefined : model,
      ...lessonSources(group, group.length ? [final ? finalSkill : 'EOI'] : ['CE', final ? finalSkill : 'EOI']),
      activity: `${observe} À deux, compléter « ${frame} » sur le thème « ${course.title} ». Répéter en accentuant le mot clé puis changer un détail sans le modèle. ${final ? 'Réaliser la tâche finale.' : 'Inverser les rôles.'} Le partenaire doit pouvoir reformuler le détail modifié.`
    }
  })
}

export function guidedRevision(course: Course, item: Lesson): Lesson {
  const request = fold([...course.messages].reverse().find(m => m.role === 'user')?.text ?? '')
  const written = /\b(ecri\w*|redig\w*|lettre|paragraphe|ee)\b/.test(request)
  const simple = curriculum(course.profile).target.startsWith('A1')
  const activity = written
    ? 'Faire repérer une expression utile, puis rédiger deux phrases pour un correspondant. Un pair souligne la tournure cible et demande une précision. Réécrire une phrase en intégrant son retour.'
    : simple ? 'Modéliser une question courte. En binôme, interroger son partenaire et répondre avec deux mots du lexique, puis changer de rôle. Redire une réponse sans le modèle.'
      : 'Faire relever une expression et la répéter en accentuant le mot clé. En binôme, interroger son partenaire, puis faire une relance (« Could you give me an example? »). Inverser les rôles. Chaque élève reformule une réponse en réutilisant la tournure cible.'
  const skills: Skill[] = item.skills.filter(s => s === 'CE' || s === 'CO')
  return { ...item, activity, skills: [...skills, written ? 'EE' : 'EOI'] }
}

export function languageDetails(plan: Plan, i: number, level: string, scene: Situation): LessonDetails['lessons'][number] {
  const item = plan.lessons[i]
  const exercise = exercises(scene, level).find(row => row[1] === item.goal)
  const frame = exercise?.[4] ?? item.input?.split(' ').slice(0, 4).join(' ') ?? ''
  const instruction = exercise?.[3] ?? 'Change one detail in the example. Say your version to a partner.'
  return {
    starter: i ? 'Sans les notes, redire une phrase de la dernière séance. Un pair en modifie un mot.' : 'Lire l’exemple à voix haute. Faire retrouver deux mots connus et les répéter avec leur accentuation.',
    steps: `Afficher le modèle. Repérer la tournure « ${frame} », la reconstruire avec des mots étiquettes puis masquer le modèle. Faire jouer les deux versions et identifier la différence.`,
    instructions: `${instruction} ${i === plan.lessons.length - 1 ? plan.finalTask : 'Swap roles. Try again without reading.'}`,
    answer: `Attendu : ${item.goal} Vérifier que la nouvelle phrase reste compréhensible et que le partenaire peut redire le détail modifié.`,
    help: `Autoriser un essai à deux avec cette amorce : ${frame}`,
    challenge: level.startsWith('A') ? 'Add one more detail.' : 'Change the tone of your reply. Ask a partner to explain the difference.',
    takeaway: `Write one new sentence using the same structure: ${frame}`
  }
}
