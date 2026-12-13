import type { Grade } from './curriculum.js'

export interface Topic {
  id: string
  title: string
  grade: Grade
  count: number
  axes: [number, number]
  keywords: string
  focus: string
  question: string
  task: string
  vocabulary: string
  grammar: string
  pronunciation: string
  sources: string[]
}

export const topics: Topic[] = [
  {
    id: 'liberty', title: 'The American Dream', grade: 'premiere', count: 5, axes: [3, 6],
    keywords: 'american dream|rêve américain|ellis island|immigration américaine|liberty|new york|immigration aux états-unis|lazarus',
    focus: 'De la promesse d’accueil de la statue de la Liberté à l’arrivée des migrants à Ellis Island',
    question: 'Did the golden door open for everyone?',
    task: 'Record a 90-second audio guide for visitors to Ellis Island. Contrast the promise of the poem with the experience suggested by the photograph.',
    vocabulary: 'to welcome, a newcomer, to queue, a promise, an exile, to belong',
    grammar: 'Opposer deux points de vue avec whereas et yet ; distinguer prétérit et présent du commentaire.',
    pronunciation: 'Accent de mot : WELcome, beLONG, immiGRAtion. Marquer le contraste avant whereas.',
    sources: ['ellis', 'colossus', 'immigrant', 'vidmar']
  },
  {
    id: 'london', title: 'London on the Move', grade: 'seconde', count: 4, axes: [4, 5],
    keywords: 'london|londres|tfl|transports|bus|mobilité|ville durable|sustainable cities|tube map',
    focus: 'Les transports londoniens, entre qualité de l’air et accès aux quartiers périphériques',
    question: 'Can London go green without leaving anyone behind?',
    task: 'Pitch a greener journey to London’s youth council. Use the Tube map and defend one change to the bus network.',
    vocabulary: 'commute, a route, a fare, a passenger, reliable, step-free, emissions',
    grammar: 'Comparer des itinéraires avec cheaper than, as fast as ; conseiller avec should et could.',
    pronunciation: 'Distinguer les voyelles de bus /ʌ/ et pass /ɑː/ en anglais britannique ; réduire to dans les directions.',
    sources: ['tube', 'buses', 'outer']
  },
  {
    id: 'yosemite', title: 'Into the Wild', grade: 'premiere', count: 4, axes: [4, 5],
    keywords: 'into the wild|yosemite|national parks|national park|parcs nationaux|tourisme|surtourisme|wilderness|nature|environnement|wildlife',
    focus: 'Le parc de Yosemite face à la surfréquentation : accueillir ou préserver ?',
    question: 'Should we limit access to Yosemite to protect it?',
    task: 'Run a park meeting. As a ranger, local resident or visitor, negotiate three rules that protect Yosemite while keeping it accessible.',
    vocabulary: 'trail, wildlife, crowding, a shuttle, to preserve, to restrict, access',
    grammar: 'Nuancer obligation et interdiction (must, mustn’t, don’t have to) ; envisager une conséquence avec if.',
    pronunciation: 'Yosemite /joʊˈseməti/ : quatre syllabes ; accentuer les modaux lors d’un désaccord.',
    sources: ['traffic', 'park', 'wildlife']
  },
  {
    id: 'windrush', title: 'Voices of Windrush', grade: 'premiere', count: 4, axes: [6, 1],
    keywords: 'windrush|caribbean|caraïbes|british identity|diaspora|jamaica|royaume-uni|migration britannique',
    focus: 'La génération Windrush et la mémoire des migrations caribéennes au Royaume-Uni',
    question: 'Whose stories do passenger lists leave out?',
    task: 'Curate two labels for a Windrush Day exhibition. Use the passenger list and a personal letter, and identify one thing the records cannot tell us.',
    vocabulary: 'arrival, to settle, a passenger list, a journey, accommodation, a legacy',
    grammar: 'Raconter au prétérit et exprimer la prudence avec might have et must have.',
    pronunciation: 'Réaliser les trois finales de -ed : arrived, crossed, landed.',
    sources: ['windrush', 'dorothy']
  },
  {
    id: 'space', title: 'A Planet in Focus', grade: 'premiere', count: 3, axes: [4, 4],
    keywords: 'earthrise|apollo|lune|moon|espace|nasa|space race|exploration spatiale|space exploration|space travel',
    focus: 'Apollo 8 : la portée scientifique et écologique de la photographie Earthrise',
    question: 'How did a journey to the Moon change the way we see Earth?',
    task: 'Present a one-minute science news item. Explain the unexpected photograph and argue for one priority for the next mission.',
    vocabulary: 'orbit, crew, horizon, to rise, to witness, a turning point, fragile',
    grammar: 'Mettre en relation action en cours et évènement avec was/were + V-ing et le prétérit simple.',
    pronunciation: 'Prononcer le th final de Earth et grouper les mots porteurs de sens du commentaire.',
    sources: ['earthrise', 'transcript']
  },
  {
    id: 'rights', title: 'Voices for Equality', grade: 'premiere', count: 5, axes: [3, 2],
    keywords: 'civil rights|ségrégation|martin luther king|mlk|droits civiques|segregation|discriminations|racial equality|black history|brown v',
    focus: 'De Brown v. Board of Education à la marche sur Washington : justice et mobilisation aux États-Unis',
    question: 'Is changing the law enough to change society?',
    task: 'Design a two-panel school exhibition about 1954 and 1963. Explain the change in law and what the photographs show people still demanding.',
    vocabulary: 'a ruling, to challenge, equality, segregation, a march, to demand',
    grammar: 'Mettre en avant les acteurs ou les décisions grâce à l’alternance actif/passif.',
    pronunciation: 'Repérer les syllabes accentuées dans segreGAtion et eQUAlity ; scander les slogans.',
    sources: ['march', 'brown', 'douglass']
  },
  {
    id: 'art', title: 'Art That Speaks Up', grade: 'premiere', count: 4, axes: [1, 3],
    keywords: 'banksy|street art|art urbain|art et pouvoir|activism|art engagé|migrant mother|dorothea lange|photojournalisme|resistance',
    focus: 'Les codes du musée détournés à Bristol et le pouvoir du regard dans la photographie américaine',
    question: 'When does a work of art become a form of protest?',
    task: 'As a curator, choose a work for an exhibition on protest. Give a short opening speech, then respond to an objection from a visitor.',
    vocabulary: 'a frame, a gaze, a paintpot, to challenge, to draw attention to, a viewer',
    grammar: 'Commenter le cadrage au présent et formuler une interprétation avec may et might.',
    pronunciation: 'Distinguer PROtest (nom) et proTEST (verbe) ; placer l’accent de contraste.',
    sources: ['banksy', 'migrant', 'douglass']
  },
  {
    id: 'wonderland', title: 'Down the Rabbit-Hole', grade: 'seconde', count: 3, axes: [5, 3],
    keywords: 'alice|wonderland|conte|fairy tale|réécriture|littérature|lewis carroll|retelling|rabbit hole',
    focus: 'La réécriture de l’entrée d’Alice au pays des merveilles dans l’Angleterre d’aujourd’hui',
    question: 'What would make a teenager follow the White Rabbit today?',
    task: 'Rewrite the opening of Alice’s Adventures in Wonderland for a British teen magazine. Keep two clues from the original and explain one change.',
    vocabulary: 'curiosity, a watch, a waistcoat, to follow, to wonder, to rush',
    grammar: 'Articuler le récit avec when, while et suddenly ; alterner prétérit simple et be + V-ing.',
    pronunciation: 'Lire du discours direct en variant le débit ; accentuer les adverbes de rupture.',
    sources: ['alice']
  },
  {
    id: 'family', title: 'Family Stories', grade: 'seconde', count: 3, axes: [2, 1],
    keywords: 'family|famille|grandmother|générations|grand-mère|storycorps|traditions|transmission',
    focus: 'Les recettes transmises entre générations dans les récits de familles américaines',
    question: 'Can a recipe tell a family’s story?',
    task: 'Interview a partner about an imaginary family tradition for a radio show. Ask two follow-up questions and retell one memory.',
    vocabulary: 'a recipe, to grow up, to pass on, a memory, to remember, a tradition',
    grammar: 'Interroger au passé et décrire une habitude révolue avec used to.',
    pronunciation: 'Soigner les intonations des questions ouvertes et fermées et la forme réduite used to.',
    sources: ['kitchen', 'vidmar']
  },
  {
    id: 'portraits', title: 'Picture Yourself', grade: 'seconde', count: 3, axes: [1, 3],
    keywords: 'selfie|portraits|portrait|représentation de soi|self-image|identity|photography|photographie|stéréotypes|douglass',
    focus: 'Frederick Douglass et la maîtrise de sa propre représentation dans l’Amérique du XIXe siècle',
    question: 'Can a portrait challenge a stereotype?',
    task: 'Choose two portraits for a gallery and write captions explaining how the sitters tell their own stories without words.',
    vocabulary: 'a sitter, a pose, a gaze, clothes, to depict, to convey, a stereotype',
    grammar: 'Distinguer description et interprétation : he is wearing, he seems to be, he might be.',
    pronunciation: 'Prononcer clothes et les consonnes finales de looks, seems et suggests.',
    sources: ['douglass', 'migrant']
  },
  {
    id: 'commonwealth', title: 'Reinventing the Commonwealth', grade: 'seconde', count: 4, axes: [6, 1],
    keywords: 'commonwealth|india|indépendances|empire britannique|british empire|decolonisation|décolonisation|inde',
    focus: 'L’Inde et la déclaration de Londres de 1949 : appartenir sans prêter allégeance',
    question: 'Can countries share a past without sharing a monarch?',
    task: 'Record a short history podcast. Explain India’s choice in 1949 and contrast two ways to describe the Commonwealth.',
    vocabulary: 'to rule, independence, a member, to join, a republic, to remain',
    grammar: 'Organiser une chronologie avec before, after, in et since ; travailler le contraste but / although.',
    pronunciation: 'Lire les dates en anglais et placer l’accent de mot dans indePENdence.',
    sources: ['declaration', 'history']
  }
]

export function fold(text: string) {
  return text.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/[^a-z0-9]+/g, ' ').trim()
}

export function topicFor(text: string): Topic | undefined {
  const phrase = ` ${fold(text)} `
  let best: Topic | undefined
  let score = 0
  for (const topic of topics) {
    const words = [topic.title, ...topic.keywords.split('|')].map(fold)
    const hit = Math.max(...words.filter(word => phrase.includes(` ${word} `)).map(word => word.length))
    if (hit > score) {
      best = topic
      score = hit
    }
  }
  return best
}
