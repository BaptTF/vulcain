import { gradeLevel, isCollege, programmeKey, type Grade } from './curriculum.js'

export interface Topic {
  id: string
  title: string
  grade: Grade
  count: number
  axes: Partial<Record<ReturnType<typeof programmeKey>, number>>
  keywords: string
  focus: string
  question: string
  task: string
  vocabulary: string
  grammar: string
  pronunciation: string
  sources: string[]
}

const topics: Topic[] = [
  {
    id: 'liberty', title: 'The American Dream', grade: 'premiere', count: 5, axes: { seconde: 3, premiere: 6, terminale: 3 },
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
    id: 'london', title: 'London on the Move', grade: 'seconde', count: 4, axes: { seconde: 4, premiere: 5, terminale: 1 },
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
    id: 'yosemite', title: 'Into the Wild', grade: 'premiere', count: 4, axes: { seconde: 4, premiere: 5, terminale: 1 },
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
    id: 'windrush', title: 'Voices of Windrush', grade: 'premiere', count: 4, axes: { seconde: 6, premiere: 1, terminale: 2 },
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
    id: 'space', title: 'A Planet in Focus', grade: 'premiere', count: 3, axes: { seconde: 4, premiere: 4, terminale: 4 },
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
    id: 'rights', title: 'Voices for Equality', grade: 'premiere', count: 5, axes: { seconde: 3, premiere: 2, terminale: 2 },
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
    id: 'scotland', title: 'Scotland’s Choice', grade: 'terminale', count: 4, axes: { seconde: 3, premiere: 1, terminale: 6 },
    keywords: 'scottish independence|scottish referendum|référendum écossais|indépendance de l’écosse|indépendance écossaise|un royaume toujours uni|royaume-uni et ses nations|écosse|scotland',
    focus: 'Le référendum écossais de 2014 : deux gouvernements, deux définitions de l’intérêt commun',
    question: 'Who speaks for Scotland when two governments say “we”?',
    task: 'Host a radio interview on the eve of the 2014 referendum. Put the same question to both campaigns, then summarise where their views diverge.',
    vocabulary: 'devolution, a referendum, self-government, to pool resources, to pledge, uncertainty',
    grammar: 'Distinguer promesses et hypothèses avec will, would et might ; attribuer un argument au discours indirect.',
    pronunciation: 'Accentuer les pronoms we, our et they pour faire entendre les changements de point de vue.',
    sources: ['scotland-future', 'uk-together']
  },
  {
    id: 'literacy', title: 'Who Wrote This?', grade: 'terminale', count: 4, axes: { seconde: 4, premiere: 4, terminale: 5 },
    keywords: 'intelligence artificielle|ia générative|ia à l’école|generative ai|ai in education|artificial intelligence|chatgpt|ia et éducation',
    focus: 'Écrire avec une IA à l’école en Angleterre : confronter les usages déclarés par les jeunes aux recommandations institutionnelles',
    question: 'Where should schools draw the line between getting help and giving away authorship?',
    task: 'Write a column for a school magazine in England. Recommend a rule for using AI in writing assignments, drawing on the survey and the guidance.',
    vocabulary: 'authorship, feedback, to draft, to disclose, a finding, a safeguard, to overstate',
    grammar: 'Nuancer une généralisation avec tend to, may et appear to ; opposer corrélation et causalité.',
    pronunciation: 'Distinguer les accents de mot de SURvey (nom) et surVEY (verbe) ; lire les pourcentages à voix haute.',
    sources: ['literacy-survey', 'education-guidance']
  },
  {
    id: 'art', title: 'Art That Speaks Up', grade: 'premiere', count: 4, axes: { seconde: 1, premiere: 3, terminale: 4 },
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
    id: 'wonderland', title: 'Down the Rabbit-Hole', grade: 'seconde', count: 3, axes: { seconde: 5, premiere: 3, terminale: 3 },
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
    id: 'family', title: 'Family Stories', grade: 'seconde', count: 3, axes: { seconde: 2, premiere: 1, terminale: 2 },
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
    id: 'portraits', title: 'Picture Yourself', grade: 'seconde', count: 3, axes: { seconde: 1, premiere: 3, terminale: 1 },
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
    id: 'commonwealth', title: 'Reinventing the Commonwealth', grade: 'seconde', count: 4, axes: { seconde: 6, premiere: 1, terminale: 2 },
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

const college: Topic[] = [
  {
    id: 'dragon', title: 'The Welsh Dragon', grade: 'sixieme', count: 3, axes: { sixieme: 4, cinquieme: 3, quatrieme: 5, cycle4: 1 },
    keywords: 'dragon|dragons|pays de galles|wales|welsh|légende galloise|dinas emrys|drapeau gallois',
    focus: 'Du dragon de la légende de Dinas Emrys au drapeau gallois', question: 'Which dragon is on the flag?',
    task: 'Make a flag card for a visitor to Wales. Draw the dragon and describe it.',
    vocabulary: 'a dragon, a flag, red, white, a castle, a lake', grammar: 'Identifier avec This is… et décrire avec It is…',
    pronunciation: 'Frapper la première syllabe de DRAGon. Faire entendre le /w/ de Wales et white.', sources: ['welsh-flag', 'dinas']
  },
  {
    id: 'school', title: 'The School Bell', grade: 'sixieme', count: 3, axes: { sixieme: 2, cinquieme: 4, cycle4: 2 },
    keywords: 'school|école|journée de classe|rythmes scolaires|emploi du temps|uniforme|clubs à l’école|school day|timetable',
    focus: 'Une journée de classe dans deux établissements de Lewisham, à Londres', question: 'When does school start and finish?',
    task: 'Help a new pupil at a London school. Give the start and finish times.',
    vocabulary: 'school, break, lunch, at, start, finish', grammar: 'Demander l’heure avec What time…? et répondre avec at.',
    pronunciation: 'Distinguer thirteen et thirty ; s’entraîner à dire les heures par groupes de mots.', sources: ['trinity', 'addey']
  },
  {
    id: 'yosemite', title: 'Bears of Yosemite', grade: 'sixieme', count: 3, axes: { sixieme: 3, cinquieme: 2, troisieme: 6, cycle4: 4 },
    keywords: 'ours|bears|bear|yosemite|parcs nationaux américains|animaux|wild animals|wildlife|californie|national parks',
    focus: 'Les couleurs et le régime alimentaire de l’ours noir au parc de Yosemite', question: 'Is a black bear always black?',
    task: 'Make a bear card for young visitors to Yosemite. Show a colour and a food.',
    vocabulary: 'a bear, black, brown, berries, grass, to eat', grammar: 'Décrire avec It can be… et It eats…',
    pronunciation: 'Distinguer bear et beer ; marquer le pluriel de berries.', sources: ['bear']
  },
  {
    id: 'london', title: 'Take the Tube', grade: 'cinquieme', count: 3, axes: { sixieme: 2, cinquieme: 6, quatrieme: 3, troisieme: 3, cycle4: 3 },
    keywords: 'londres|london|métro|tube|transports|metro londonien|moyens de déplacement|royaume-uni aux multiples identités',
    focus: 'Se repérer dans le centre de Londres avec le plan du métro', question: 'How can we get to London Bridge?',
    task: 'Guide a visitor from Westminster to London Bridge. Point to each stop on the map.',
    vocabulary: 'a line, a station, a stop, next, take, get off', grammar: 'Guider avec l’impératif et situer avec from, to et at.',
    pronunciation: 'Travailler le /ʌ/ de London et la syllabe accentuée des noms de stations.', sources: ['tube']
  },
  {
    id: 'portrait', title: 'A Portrait in Bloom', grade: 'cinquieme', count: 3, axes: { sixieme: 1, cinquieme: 1, quatrieme: 5, troisieme: 6, cycle4: 1 },
    keywords: 'portrait|portraits|copley|mrs watson|peinture|painting|yearbook',
    focus: 'Les objets d’un portrait de John Singleton Copley dans l’Amérique du XVIIIe siècle', question: 'What can a portrait tell us?',
    task: 'Make a museum label for Mrs Watson. Describe her clothes and one object.',
    vocabulary: 'a dress, a flower, a vase, a hand, to wear, to hold', grammar: 'Décrire une scène avec She is wearing… et She is holding…',
    pronunciation: 'Travailler le /h/ de hand et hold, puis le son final de wearing.', sources: ['watson']
  },
  {
    id: 'dublin', title: 'Across the Liffey', grade: 'quatrieme', count: 3, axes: { sixieme: 3, cinquieme: 5, quatrieme: 6, troisieme: 3, cycle4: 3 },
    keywords: 'dublin|liffey|irlande|ireland|irish bridge|ha penny bridge|ha’penny|pont de dublin',
    focus: 'À Dublin, le nom du Ha’penny Bridge raconte la vie des piétons', question: 'Why is it called the Ha’penny Bridge?',
    task: 'Welcome visitors to Dublin. Show the bridge and tell the story of its name.',
    vocabulary: 'a bridge, a river, a name, a penny, to pay, to cross', grammar: 'Nommer avec It is called… ; opposer now et then avec pay et paid.',
    pronunciation: 'Répéter Liffey et Dublin en accentuant la première syllabe.', sources: ['liffey']
  },
  {
    id: 'hurling', title: 'Game Day in Ireland', grade: 'quatrieme', count: 3, axes: { sixieme: 2, cinquieme: 4, quatrieme: 1, cycle4: 4 },
    keywords: 'hurling|sports|sport|sports populaires|football gaélique|gaelic football|sports irlandais',
    focus: 'Le hurling et le football gaélique, deux sports au cœur de la vie irlandaise', question: 'What makes hurling different?',
    task: 'Introduce hurling to our sports club. Draw the pitch and show how to score.',
    vocabulary: 'a team, a ball, a goal, a point, a stick, to score', grammar: 'Compter avec There are… et expliquer une règle avec You can…',
    pronunciation: 'Accentuer la deuxième syllabe de fifteen ; distinguer ball et goal.', sources: ['gaa']
  },
  {
    id: 'space', title: 'Hello, Earth!', grade: 'quatrieme', count: 3, axes: { sixieme: 5, cinquieme: 3, quatrieme: 2, troisieme: 6, cycle4: 3 },
    keywords: 'terre vue de la lune|espace|apollo|earthrise|nasa|conquête spatiale|astronautes|space|lune|moon',
    focus: 'Le lever de Terre photographié par Bill Anders lors de la mission Apollo 8', question: 'What did the astronauts see?',
    task: 'Send a postcard from Apollo 8 to our class. Draw the view and describe it.',
    vocabulary: 'Earth, the Moon, blue, grey, above, the sky', grammar: 'Situer avec above et below ; passer de I can see… à We saw…',
    pronunciation: 'Faire entendre le son final de Earth ; allonger la voyelle de Moon.', sources: ['anders']
  },
  {
    id: 'newsboys', title: 'Kids at Work', grade: 'troisieme', count: 4, axes: { quatrieme: 5, troisieme: 2, cycle4: 2 },
    keywords: 'child labour|child labor|travail des enfants|teen jobs|petits boulots|newsboys|kids at work|lewis hine',
    focus: 'Un travail après l’école ? Les photographies du travail des enfants aux États-Unis au début du XXe siècle', question: 'How did work change a child’s day?',
    task: 'Make an exhibition panel for our school. Describe two jobs and ask visitors a question.',
    vocabulary: 'work, a child, a newspaper, to sell, a messenger, late', grammar: 'Raconter une journée avec worked, sold et finished.',
    pronunciation: 'Distinguer les finales de worked et started. Marquer la première syllabe de NEWSpaper.', sources: ['kids-work']
  },
  {
    id: 'liberty', title: 'Arriving at Ellis Island', grade: 'troisieme', count: 4, axes: { cinquieme: 5, troisieme: 3, cycle4: 3 },
    keywords: 'ellis island|immigration|immigration américaine|statue de la liberté|new york|american dream|rêve américain|migrations',
    focus: 'L’arrivée des migrants à Ellis Island vue dans une photographie de la Library of Congress', question: 'What was it like to arrive at Ellis Island?',
    task: 'Record a museum guide. Describe the people in the photo and imagine one question they had.',
    vocabulary: 'a queue, a desk, to wait, to arrive, an official, to ask', grammar: 'Distinguer ce qu’on voit avec I can see… et ce qu’on imagine avec Maybe…',
    pronunciation: 'Accentuer le début de Island et ne pas prononcer le s.', sources: ['ellis']
  },
  {
    id: 'rights', title: 'Signs of Change', grade: 'troisieme', count: 4, axes: { quatrieme: 5, troisieme: 5, cycle4: 1 },
    keywords: 'civil rights|droits civiques|martin luther king|mlk|marche sur washington|ségrégation|engagement|égalité',
    focus: 'La marche sur Washington de 1963 à hauteur d’enfant dans les archives américaines', question: 'How can a sign give someone a voice?',
    task: 'Choose a photo for our class exhibition. Write a caption about the march and the people in it.',
    vocabulary: 'a sign, a crowd, to march, to ask for, a voice, equal rights', grammar: 'Dire ce que les participants demandaient avec wanted et asked for.',
    pronunciation: 'Marquer les mots forts d’un slogan et la consonne finale de march.', sources: ['march']
  }
]

type Selection = { grade: Grade; year: number }
export function topicsFor(selection?: Selection) {
  if (!selection) return [...topics, ...college]
  if (!isCollege(selection.grade)) return topics
  const key = programmeKey(selection.grade, selection.year)
  return college.filter(t => t.axes[key])
}

export function ideasFor(profile: Selection) {
  if (isCollege(profile.grade)) {
    return topicsFor(profile)
      .sort((a, b) => Number(b.grade === profile.grade) - Number(a.grade === profile.grade))
      .map(t => ({ ...t, grade: profile.grade }))
  }
  return gradeLevel(profile.grade) === 'terminale'
    ? [...topics.filter(t => t.grade === 'terminale'), ...topics.slice(0, 4)].map(t => ({ ...t, grade: profile.grade }))
    : topics
}

export function fold(text: string) {
  return text.toLowerCase().normalize('NFKD').replace(/\p{Diacritic}/gu, '').replace(/[^a-z0-9]+/g, ' ').trim()
}

export function topicFor(text: string, selection?: Selection): Topic | undefined {
  const phrase = ` ${fold(text)} `
  let best: Topic | undefined
  let score = 0
  for (const topic of topicsFor(selection)) {
    const words = [topic.title, ...topic.keywords.split('|')].map(fold)
    const hit = Math.max(...words.filter(word => phrase.includes(` ${word} `)).map(word => word.length))
    if (hit > score) {
      best = topic
      score = hit
    }
  }
  return best
}
