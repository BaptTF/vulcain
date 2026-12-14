import { createHash } from 'node:crypto'
import { searxngSearch, tavilySearch } from '../../../pi-ext/dist/providers.js'
import { loadConfig } from '../config.js'
import { annotate, dimension, elapsed } from '../logging.js'
import { supportSchema, type Input, type Profile, type Search, type Support } from './contract.js'
import { defaultProfile, programmeKey } from './curriculum.js'
import { fold, topicsFor, topicFor } from './topics.js'

function source(id: string, title: string, publisher: string, kind: Support['kind'], level: string, url: string, note: string,
  studentPrompt: string, teacherKey: string, extra: Pick<Support, 'date' | 'rights' | 'excerpt'> = {}): Support {
  return supportSchema.parse({ id, title, publisher, kind, level, url, note, studentPrompt, teacherKey, ...extra })
}

const catalogue = [
  source('ellis', 'Immigrants at Ellis Island', 'Bain News Service · Library of Congress', 'Image', 'A2',
    'https://www.loc.gov/item/97501640/',
    'Masquer la légende : qui attend, qui décide ? Faire décrire la file et le guichet avant d’interpréter les regards.',
    'Find the official and the people waiting at Ellis Island. Who is sitting? Who is standing? Use the desk and the queue to explain who has power here.',
    'Un homme attend devant le bureau, d’autres font la queue ; le fonctionnaire est assis. Cette asymétrie évoque un contrôle administratif. Rien ne permet de dire si cet homme sera admis.',
    { date: '1907–1917', rights: 'Consulter « Rights & Access » de la notice LC-B2-2109-14 avant reproduction.' }),
  source('colossus', 'The New Colossus', 'Emma Lazarus · National Park Service', 'Texte', 'B1+',
    'https://www.nps.gov/stli/learn/historyculture/colossus.htm',
    'Isoler les cinq derniers vers et faire repérer les impératifs. Gloser yearning et huddled ; identifier la voix qui parle.',
    'Circle two verbs that sound like invitations. Who speaks through the statue? Explain what the “golden door” might mean to a newcomer.',
    '« Give » et « Send » sont des impératifs ; la statue personnifiée s’adresse aux anciennes nations. La porte dorée suggère un avenir possible, et non une garantie d’entrée.',
    { date: '2 novembre 1883', rights: 'Texte original d’Emma Lazarus dans le domaine public. Ne pas confondre avec les illustrations du site.',
      excerpt: '“Give me your tired, your poor,\nYour huddled masses yearning to breathe free,\nThe wretched refuse of your teeming shore.\nSend these, the homeless, tempest-tost to me,\nI lift my lamp beside the golden door!”' }),
  source('immigrant', 'The Immigrant’s Statue', 'National Park Service', 'Texte', 'B1',
    'https://www.nps.gov/stli/learn/historyculture/the-immigrants-statue.htm',
    'Mettre en regard les sens enlightenment et welcome puis relier 1883, 1892 et 1903 à trois évènements distincts.',
    'Match 1883, 1892 and 1903 to the poem, the immigration station and the plaque. Was immigration the statue’s only meaning from the start?',
    '1883 : poème de Lazarus ; 1892 : ouverture du centre d’Ellis Island ; 1903 : plaque. Le rapprochement entre liberté et accueil des immigrants se construit dans le temps.'),
  source('vidmar', 'Anthony Vidmar · Personal history', 'Library of Congress', 'Audio', 'B1+',
    'https://www.loc.gov/item/afccal000159/',
    'Minnesota, entretien de 30 min 49. Présélectionner 45 secondes sur les origines familiales ; fournir une carte et écouter en deux temps.',
    'Draw a two-generation family tree. Add the places you hear. Which experiences belong to Anthony, and which belong to his parents?',
    'Anthony est né à Ely, dans le Minnesota ; ses parents sont originaires de Slovénie. Distinguer un souvenir transmis d’une expérience vécue par le témoin.',
    { date: '28 mars 1977', rights: 'La notice renvoie à l’Iron Range Research Center de Chisholm pour les droits.' }),
  source('tube', 'London Tube map', 'Transport for London', 'Image', 'A2',
    'https://content.tfl.gov.uk/standard-tube-map.pdf',
    'Recadrer le centre de Londres et la légende. En binômes, expliquer une correspondance et vérifier l’accessibilité des stations.',
    'Find Westminster and London Bridge on the map. Name a direct line and the stations in between. Explain the journey to a visitor. What does the map not tell you?',
    'Jubilee line vers Stratford, via Waterloo puis Southwark : il y a deux stations intermédiaires. Le plan schématique ne suffit pas à connaître la durée ou le prix exact.',
    { rights: 'Plan de Transport for London, mis à jour régulièrement. Privilégier le lien vers le PDF officiel.' }),
  source('buses', 'London’s electric bus fleet', 'London City Hall', 'Texte', 'B1',
    'https://www.london.gov.uk/press-releases/mayoral/london-has-europes-largest-electric-bus-fleet',
    'Distinguer chiffres datés, prévisions et arguments du maire dans les quatre premiers paragraphes.',
    'Find two bus route numbers. List one change for the air and one for the passenger. Is this a prediction, a measured result or an opinion? Check the date.',
    'Les lignes 43 et 134 sont annoncées comme entièrement électriques. La mairie met en avant des trajets plus calmes et une baisse des émissions ; ce communiqué de 2019 ne mesure pas les effets actuels.',
    { date: '5 septembre 2019' }),
  source('outer', 'Outer London transport', 'Transport for London', 'Texte', 'B1+',
    'https://tfl.gov.uk/corporate/about-tfl/how-we-work/planning-for-the-future/outer-london-transport',
    'Comparer « Bus action plan » et « Walking and cycling ». Trier les actions selon leurs bénéficiaires et les situer sur une carte.',
    'Compare one bus measure and one cycling measure in outer London. Who might benefit most from each one? Give a reason.',
    'Accepter deux actions effectivement citées et un bénéficiaire plausible pour chacune. Distinguer un projet d’une réalisation et vérifier le secteur concerné.'),
  source('traffic', 'Traffic in Yosemite National Park', 'National Park Service', 'Texte', 'A2+',
    'https://www.nps.gov/yose/planyourvisit/traffic.htm',
    'Sélectionner trois « Top Travel Recommendations ». Transformer les impératifs en conseils à une famille qui vient en voiture.',
    'Your family has found a parking spot in Yosemite Valley. Should you move the car for your next stop? Suggest two other ways to travel. Name one possible problem.',
    'Le parc conseille de laisser la voiture garée. Marche, vélo ou navette gratuite : celle-ci peut être pleine. Accepter une autre option si elle est justifiée par la page.'),
  source('park', 'Visitor Access Management Plan', 'National Park Service · Yosemite', 'Texte', 'B1+',
    'https://www.nps.gov/yose/getinvolved/visitoraccessmanagement.htm',
    'Limiter à « Key Issues ». Classer les effets du surtourisme sur les visiteurs et sur la végétation ; proposer un compromis.',
    'In “Key Issues”, highlight a problem for visitors and a problem for plants. Explain how parking links the two. Who might disagree with limiting cars?',
    'Les files et embouteillages dégradent la visite ; le stationnement hors des zones prévues abîme la végétation. Distinguer ces constats d’une proposition de limitation.'),
  source('wildlife', 'Keep Wildlife Wild', 'National Park Service · Yosemite', 'Texte', 'A2',
    'https://www.nps.gov/yose/planyourvisit/safety.htm',
    'Projeter uniquement la rubrique « Keep Wildlife Wild ». Associer une règle de protection de la faune à un pictogramme et la justifier avec because.',
    'Choose one rule about wildlife. Draw a sign without words. Ask a partner to explain it using “because”.',
    'Faire rattacher le pictogramme au conseil exact du parc, par exemple garder ses distances ou ne pas nourrir les animaux. Vérifier la justification avec because.'),
  source('windrush', 'Ormonde, Almanzora and Windrush', 'The National Archives · Royaume-Uni', 'Image', 'A2+',
    'https://www.nationalarchives.gov.uk/explore-the-collection/stories/ormonde-almanzora-windrush/',
    'Liste de passagers BT 26/1237. Lire la ligne d’Aldwin Roberts. Distinguer les faits des hypothèses à partir de « no address ».',
    'Locate Aldwin Roberts on the passenger list. Note his age, job and address. Write a question the list cannot answer about his arrival.',
    'Aldwin Roberts : 26 ans, artiste, sans adresse indiquée. La mention ne permet pas de conclure à l’absence de contacts ou de logement durable.',
    { date: 'Juin 1948' }),
  source('dorothy', 'Postwar Caribbean migration', 'The National Archives · Royaume-Uni', 'Document', 'B1',
    'https://www.nationalarchives.gov.uk/explore-the-collection/explore-by-time-period/postwar/postwar-caribbean-migration/',
    'Isoler la lettre et le portrait de Dorothy Blanchette. Retracer son voyage de Saint-Christophe à Londres avant le Windrush.',
    'Trace Dorothy’s journey on a map. Why did she travel to London? What does her story tell us about migration before 1948?',
    'En 1945, Dorothy voyage de Saint-Christophe à Londres via Trinidad et New York grâce à une bourse. Elle part étudier le piano. La migration caribéenne ne débute donc pas en 1948.',
    { date: '1945–1946' }),
  source('earthrise', 'Earthrise in 4K', 'NASA · Goddard Space Flight Center', 'Vidéo', 'B1',
    'https://svs.gsfc.nasa.gov/4593/',
    'Observer le lever de Terre sans le son puis identifier les réactions de l’équipage d’Apollo 8.',
    'Pause when Earth appears. Sketch its position and colour. Listen to the crew. Which request makes the moment sound unplanned?',
    'La Terre colorée contraste avec le sol lunaire. La demande urgente de pellicule couleur indique la surprise de l’équipage. Les images de la vidéo sont reconstituées.',
    { date: '2018 · archives sonores de 1968' }),
  source('transcript', 'Earthrise · Transcript', 'NASA · Goddard Space Flight Center', 'Texte', 'B1+',
    'https://svs.gsfc.nasa.gov/vis/a000000/a004500/a004593/earthrise_in_4k_transcript.html',
    'Distinguer le commentaire de la NASA des paroles des astronautes. Réserver le premier paragraphe à la vérification après écoute.',
    'Mark one line of narration and one line spoken by Anders. How do short sentences and repeated words convey urgency?',
    'Anders demande rapidement de la pellicule couleur. Relever les impératifs et les répétitions par opposition aux explications rétrospectives du narrateur.',
    { date: '2018' }),
  source('march', 'The March on Washington', 'US National Archives', 'Image', 'A2+',
    'https://unwritten-record.blogs.archives.gov/2013/08/30/images-of-the-week-august-30-2013/',
    'Comparer la vue du National Mall et le portrait d’Edith Lee-Payne avec sa pancarte : groupe, individu et message.',
    'Compare the wide shot of the march with the photograph of Edith Lee-Payne. Which image shows the scale of the protest? Which makes it personal? Justify your choice.',
    'Le plan large manifeste la mobilisation collective ; le portrait et la pancarte individualisent la revendication. Demander un indice de cadrage pour chaque photo.',
    { date: '28 août 1963' }),
  source('brown', 'Brown v. Board of Education', 'US National Archives', 'Document', 'B1+',
    'https://www.archives.gov/milestone-documents/brown-v-board-of-education',
    'Isoler les points (c) à (e) du syllabus pour reformuler la décision sur la ségrégation scolaire ; contextualiser le vocabulaire historique.',
    'What type of separation does the court reject? Explain the ruling to a younger pupil without using legal terms. Does a ruling prove schools changed overnight?',
    'La Cour juge la ségrégation raciale de l’enseignement public contraire à l’égalité de protection. La décision ne prouve pas à elle seule une mise en œuvre immédiate.',
    { date: '17 mai 1954' }),
  source('banksy', 'Angel with Paintpot', 'Banksy · Bristol Museums', 'Image', 'A2+',
    'https://collections.bristolmuseums.org.uk/collections/7efd0d04-a68c-32a9-b8af-cfc728e09905/',
    'Repérer les codes de la statuaire puis le détournement par la peinture rose. Comparer la notice à un cartel militant.',
    'Name two details that look traditional and one that feels out of place. Write a museum caption and a second caption for a street art blog.',
    'L’ange et la fleur contrastent avec le pot sur la tête et la peinture rose. Accepter une lecture humoristique ou critique si l’interprétation reste distincte de la description.',
    { date: '2009', rights: 'Œuvre protégée. Photographie © Bristol Museums, Galleries and Archives. Consulter la notice avant diffusion.' }),
  source('migrant', 'Migrant Mother', 'Dorothea Lange · Library of Congress', 'Image', 'A2',
    'https://www.loc.gov/item/2017762891/',
    'Nipomo, Californie. Décrire les mains et les regards puis dévoiler la légende. Distinguer pauvreté pendant la Grande Dépression et immigration.',
    'Where are the children looking? Describe the mother’s hand and eyes. Read the caption and correct one assumption you made about this family.',
    'Les enfants de part et d’autre détournent leur visage ; la main de la mère touche son visage. La légende renseigne sur la précarité sans démontrer une immigration internationale.',
    { date: 'Mars 1936' }),
  source('douglass', 'Frederick Douglass and the Power of Pictures', 'Library of Congress', 'Image', 'B1',
    'https://blogs.loc.gov/picturethis/2020/02/frederick-douglass-and-the-power-of-pictures/',
    'Comparer deux portraits du XIXᵉ siècle puis l’explication de Melissa Lindberg. Comment Douglass reprend-il le contrôle de son image ?',
    'Compare Douglass’s pose and clothing in two photographs. Why was choosing how he appeared important? Check your idea against the curator’s explanation.',
    'Douglass choisit sa pose et sa tenue et fait circuler ses portraits pour opposer ses propres représentations aux stéréotypes racistes.',
    { date: '28 février 2020 · portraits du XIXᵉ siècle' }),
  source('alice', 'Alice’s Adventures in Wonderland', 'Lewis Carroll · Project Gutenberg', 'Texte', 'B1',
    'https://www.gutenberg.org/files/11/11-h/11-h.htm',
    'Chapitre I, « Down the Rabbit-Hole ». Repérer le basculement dans l’étrange et faire remplacer la montre par un objet actuel.',
    'What surprises Alice more: the voice or the watch? Underline the words that show when she reacts. Replace the watch with a modern object and explain your choice.',
    'Le lapin parle avant que la montre ne fasse sursauter Alice. Le contraste entre « quite natural » et « started to her feet » renverse l’ordre habituel de l’étonnement.',
    { date: '1865', rights: 'Texte original de Lewis Carroll dans le domaine public, sans les illustrations.',
      excerpt: 'There was nothing so very remarkable in that; nor did Alice think it so very much out of the way to hear the Rabbit say to itself, “Oh dear! Oh dear! I shall be late!” (when she thought it over afterwards, it occurred to her that she ought to have wondered at this, but at the time it all seemed quite natural); but when the Rabbit actually took a watch out of its waistcoat-pocket, and looked at it, and then hurried on, Alice started to her feet […]' }),
  source('kitchen', 'From Beets to Brilliance', 'StoryCorps · Chloe Longfellow', 'Audio', 'B1',
    'https://storycorps.org/stories/from-beets-to-brilliance-a-grandmothers-wisdom-lives-on/',
    'Récit de 2 min 38. À la première écoute, repérer les membres de la famille. À la deuxième, associer potager, cuisine et transmission.',
    'Who is Chloe talking about? Note a word about food and an action. How does an everyday activity become a way of remembering someone?',
    'Chloe évoque sa grand-mère Doris. Faire relier un geste du jardin ou de la cuisine à un apprentissage transmis, en justifiant avec un mot entendu.',
    { date: '2015' }),
  source('declaration', 'London Declaration, 1949', 'The Commonwealth', 'Document', 'B1+',
    'https://thecommonwealth.org/london-declaration-1949',
    'Lire le chapeau accessible avant un passage de la déclaration. Reformuler les deux souhaits de l’Inde.',
    'What did India want to change? What did it want to keep? Explain in two sentences why the declaration mattered.',
    'L’Inde souhaite devenir une république indépendante tout en restant membre du Commonwealth. Distinguer le rôle du chef de cette association de celui du chef d’État indien.',
    { date: '27 avril 1949' }),
  source('history', 'Our history', 'The Commonwealth', 'Texte', 'A2+',
    'https://thecommonwealth.org/history',
    'Privilégier « Birth of the modern Commonwealth ». Construire une frise et repérer le point de vue institutionnel du récit des indépendances.',
    'Place 1949 on a timeline. Add an event on either side. Who tells this story and whose account could add another point of view?',
    'L’année 1949 marque la naissance du Commonwealth moderne. Le site de l’organisation fournit un récit institutionnel, à confronter par exemple au point de vue d’un témoin indien.'),
  source('scotland-future', 'Scotland’s Future · The case for independence', 'Scottish Government', 'Texte', 'B2',
    'https://www.gov.scot/publications/scotlands-future/pages/4/',
    'Dans le résumé, lire le début de « Part One » jusqu’aux trois principes. Distinguer le projet défendu avant le vote des faits établis.',
    'Who does “we” refer to here? Choose one promise and explain how the writer links control over decisions to fairness. What would a sceptical reader ask?',
    'Le gouvernement écossais associe la maîtrise des décisions à la démocratie et à une répartition plus juste des richesses. Le passage du futur à la promesse ne prouve pas les effets annoncés.',
    { date: '26 novembre 2013' }),
  source('uk-together', '1400 reasons why we’re better off together', 'George Osborne · HM Treasury', 'Texte', 'B2',
    'https://www.gov.uk/government/speeches/chancellor-1400-reasons-why-were-better-off-together',
    'Isoler le passage de « The UK is the greatest family » à « a leap into the unknown ». Repérer les métaphores dans cet argumentaire de campagne.',
    'What does the family metaphor imply about the UK? Contrast the two futures Osborne describes. Rewrite one loaded expression as a neutral news headline.',
    'L’image de la famille associe l’union à la solidarité. Le texte oppose la sécurité de l’autonomie au sein du Royaume-Uni à une indépendance présentée comme un saut dans l’inconnu.',
    { date: '30 mai 2014' }),
  source('literacy-survey', 'Young people’s use of generative AI in 2024', 'National Literacy Trust', 'Document', 'B2',
    'https://literacytrust.org.uk/research-services/research-reports/children-young-people-and-teachers-use-of-generative-ai-to-support-literacy-in-2024/',
    'Comparer les réponses des 13–18 ans dans « Key findings ». Distinguer fréquence d’utilisation, perception et effet mesuré sur les apprentissages.',
    'How did reported use change from 2023 to 2024? Use one finding to challenge the headline “AI makes teenagers better writers”. What evidence is missing?',
    'La part des jeunes interrogés déclarant avoir utilisé une IA passe de 37,1 % à 77,1 %. L’aide ressentie pour trouver des idées ne démontre pas une amélioration des écrits.',
    { date: '25 juin 2024' }),
  source('education-guidance', 'Generative artificial intelligence (AI) in education', 'Department for Education · England', 'Texte', 'B2',
    'https://www.gov.uk/government/publications/generative-artificial-intelligence-in-education/generative-artificial-intelligence-ai-in-education',
    'Lire « Opportunities and challenges for the education sector ». Comparer les précautions concernant les élèves et les bénéfices envisagés pour les enseignants.',
    'Find one benefit and one risk. Which words signal uncertainty? Explain to a school council why a recommendation for teachers might not apply to pupils.',
    'L’institution évoque un gain de temps pour les enseignants, mais souligne les limites des preuves sur l’apprentissage et les risques d’erreurs. Could et potential signalent une possibilité, pas un résultat garanti.',
    { date: 'Mise à jour du 12 août 2025' }),
  source('welsh-flag', 'National symbols of Wales', 'Wales.com · Welsh Government', 'Image', 'A1',
    'https://www.wales.com/about/welcome-wales/national-symbols-wales',
    'Montrer uniquement le drapeau dans la rubrique « Y Ddraig Goch ». Distribuer trois cartes de couleur et faire répéter les mots avant le repérage.',
    'Point to the dragon. What colour is it? Find two more colours on the flag.',
    'Le dragon est rouge sur fond blanc et vert. Faire associer red au dragon, white au haut et green au bas du drapeau.',
    { rights: 'Utiliser le lien de la page galloise. Vérifier les crédits des images avant reproduction.' }),
  source('dinas', 'Why is there a dragon on the Welsh flag?', 'Wales.com · Welsh Government', 'Texte', 'A1+',
    'https://www.wales.com/about/history-and-heritage/why-there-dragon-welsh-flag',
    'Dans « The story begins with a battle », isoler les mentions des deux dragons et des couleurs. Lire à voix haute en montrant deux silhouettes. Ne pas distribuer tout le récit.',
    'Find the word “dragons”. How many dragons are there? Draw them. Use two colours.',
    'Dans cette version de la légende, deux dragons dorment sous Dinas Emrys : un rouge et un blanc. Le rouge gagne. Distinguer le récit du drapeau actuel.'),
  source('trinity', 'The secondary school day', 'Trinity Secondary · Lewisham, London', 'Document', 'A1',
    'https://www.trinity.lewisham.sch.uk/secondary/secondary-day-uniform-and-equipment',
    'Afficher la grille « The Secondary school day ». Modéliser une heure avec une horloge en papier. Masquer les paragraphes sur la tenue.',
    'Point to Break and Lunch. What time is lunch? Show it on a clock.',
    'Début à 8 h 45, pause à 10 h 55, déjeuner de 12 h 50 à 13 h 35, fin à 15 h 15. Accepter twelve fifty ou ten to one.',
    { rights: 'Horaires évolutifs : vérifier le tableau de l’établissement avant la séance.' }),
  source('addey', 'Timings of the Day', 'Addey & Stanhope School · Lewisham, London', 'Document', 'A1+',
    'https://www.as.lewisham.sch.uk/parents-carers/timings-of-the-day',
    'Projeter les deux lignes « End of the Day ». Faire associer les jours à deux cadrans ; comparer ces écoles sans généraliser au pays.',
    'Find Monday and Wednesday. Look at “End of the Day”. What time do pupils finish on each day?',
    'Dans cet établissement, la journée finit à 15 h le lundi et à 14 h 10 le mercredi. Ne pas confondre l’ouverture du portail et le début des cours.',
    { rights: 'Vérifier les horaires sur le site de l’établissement avant utilisation.' }),
  source('bear', 'Bears in Yosemite', 'National Park Service · Yosemite', 'Image', 'A1',
    'https://www.nps.gov/yose/learn/nature/bears.htm',
    'Montrer la photo puis les deux lignes « Color » et « Diet » de la fiche. Associer des étiquettes à des images de fruits et de végétaux.',
    'Look at the bear. Find two colours under “Color”. Draw one food under “Diet”.',
    'Black bear désigne une espèce. Le pelage peut notamment être brun ou blond. Accepter les herbes, les baies ou les glands ; ne pas en déduire qu’on peut nourrir les ours.'),
  source('watson', 'Mrs. George Watson', 'John Singleton Copley · Smithsonian American Art Museum', 'Image', 'A1+',
    'https://americanart.si.edu/artwork/mrs-george-watson-32432',
    'Masquer la notice du musée. Montrer d’abord un détail du tableau, puis l’ensemble. Situer le portrait dans l’Amérique coloniale.',
    'Find a flower and a vase. Point to the dress. Name two colours.',
    'Le portrait d’Elizabeth Watson associe robe, vase et tulipe. Vérifier les couleurs sur la reproduction ; distinguer les objets visibles des hypothèses sur la personne.',
    { date: '1765', rights: 'Consulter les conditions de réutilisation de la notice Smithsonian, objet 1991.189.' }),
  source('liffey', 'Ha’penny Bridge', 'Visit Dublin · Fáilte Ireland', 'Texte', 'A2',
    'https://www.visitdublin.com/ha-penny-bridge',
    'Lire uniquement le premier paragraphe. Donner un plan de Dublin et illustrer toll avec une pièce de monnaie.',
    'Find the river and the year. What did people pay to cross the bridge? Match the price to its name.',
    'Le pont piéton, construit en 1816 sur la Liffey, s’appelait Wellington Bridge. Son surnom renvoie au péage d’un demi-penny.'),
  source('gaa', 'Hurling and Gaelic football', 'Gaelic Athletic Association · Ireland', 'Texte', 'A2+',
    'https://www.gaa.ie/the-gaa/games',
    'Isoler les lignes sur les effectifs et les points dans « Games ». Dessiner les poteaux et mimer over et under. Ne pas donner tout l’article.',
    'Find the number of players on one team. Draw the goal. Show where to score one point and three points.',
    'Les deux sports ont des équipes de quinze. Un tir au-dessus de la barre entre les poteaux vaut un point, un but en dessous en vaut trois. Le hurling se joue avec une crosse et une balle.'),
  source('anders', 'Apollo 8 Astronaut Bill Anders Captures Earthrise', 'NASA · Bill Anders', 'Image', 'A1+',
    'https://www.nasa.gov/image-article/apollo-8-astronaut-bill-anders-captures-earthrise/',
    'Cacher la légende, révéler le sol lunaire puis la Terre. Afficher ensuite la date et le nom du photographe.',
    'Point to Earth and the Moon. Say two colours. Draw the view and label it.',
    'Le sol gris au premier plan est celui de la Lune ; la Terre bleue et blanche apparaît au-dessus de l’horizon. Photographie de Bill Anders depuis Apollo 8.',
    { date: '24 décembre 1968', rights: 'Crédit image : NASA. Vérifier les consignes de diffusion de la NASA.' }),
  source('kids-work', 'Kids at Work: Congress and Child Labor', 'US National Archives', 'Document', 'A2+',
    'https://www.archives.gov/legislative/resources/education/kids-at-work',
    'Utiliser les deux premières notices de l’activité 1 et leurs photographies. Gloser newsboy et messenger. Séparer informations des légendes et interprétation.',
    'Compare the newsboys and the messenger. What do they do? Find the messenger’s age and finishing time. When could he study?',
    'Les premiers vendent des journaux près du Capitole. Le jeune messager de quinze ans travaille jusqu’à 20 h. Sa scolarité n’est pas documentée ici : accepter une hypothèse signalée comme telle.',
    { date: 'Avril 1912', rights: 'Voir les notices de chaque photographie dans le catalogue des National Archives.' })
]

export function topicSupports(text: string, profile: Profile) {
  const ids = topicFor(text, profile)?.sources ?? []
  return ids.flatMap(id => catalogue.filter(s => s.id === id))
}

export async function searchSupports({ query, grade, year, axis, kind, web }: Input<'search_supports'>, signal?: AbortSignal): Promise<Search> {
  const terms = fold(query ?? '').split(' ').filter(t => t.length > 1 && !['the', 'of', 'les', 'des', 'le', 'la', 'du', 'de', 'en', 'un', 'une', 'sur'].includes(t))
  const selection = grade ? { grade, year: year ?? defaultProfile().year } : undefined
  const key = selection && programmeKey(selection.grade, selection.year)
  const related = topicFor(query ?? '', selection)
  const matching = topicsFor(selection).filter(t => !axis || (key ? t.axes[key] === axis : Object.values(t.axes).includes(axis)))
  const preferred = new Set(matching.flatMap(t => t.sources))
  const results = catalogue
    .filter(s => (!kind || kind === s.kind) && (!axis || preferred.has(s.id)))
    .map(s => {
      const text = fold(`${s.title} ${s.publisher} ${s.level ?? ''} ${s.note} ${s.date ?? ''} ${s.studentPrompt}`)
      const score = terms.filter(t => text.includes(t)).length + (related?.sources.includes(s.id) ? terms.length + 1 : 0)
      return { s, score }
    })
    .filter(row => !terms.length || row.score)
    .sort((a, b) => b.score - a.score || Number(preferred.has(b.s.id)) - Number(preferred.has(a.s.id)))
    .map(row => row.s)
  if (!web || !query) return { results }

  const cfg = loadConfig().tools?.webSearch
  const baseUrl = cfg?.baseUrl || process.env.VULCAIN_SEARXNG_URL
  const apiKey = cfg?.apiKey || process.env.TAVILY_API_KEY
  const timeout = AbortSignal.timeout(9000)
  const fetchTimed: typeof fetch = (url, init) => fetch(url, { ...init, signal: signal ? AbortSignal.any([signal, timeout]) : timeout })
  const params = { query, maxResults: 8 }
  const start = performance.now()
  annotate({ provider: dimension('provider', cfg?.provider) })
  try {
    const data = cfg?.provider === 'tavily' && apiKey
      ? await tavilySearch(apiKey, params, fetchTimed)
      : cfg?.provider === 'searxng' && baseUrl
        ? await searxngSearch(baseUrl, cfg.engines, params, fetchTimed)
        : null
    if (!data) {
      annotate({ stage: 'search', reason: 'no_provider' })
      return { results, warning: 'Aucun moteur SearXNG ou Tavily configuré. La sélection locale reste disponible.' }
    }
    for (const item of data.results) {
      if (!item.url || results.some(s => s.url === item.url)) continue
      const row = supportSchema.safeParse({
        id: `web-${createHash('sha256').update(item.url).digest('hex').slice(0, 16)}`,
        title: item.title.slice(0, 250), publisher: URL.parse(item.url)?.hostname, kind: 'Document', url: item.url,
        note: `Résultat web à vérifier. ${item.content.slice(0, 460)}`
      })
      if (row.success) results.push(row.data)
    }
    return { results }
  } catch (error) {
    signal?.throwIfAborted()
    annotate({ stage: 'search', reason: timeout.aborted ? 'timeout' : 'search_unavailable' }, error)
    return { results, warning: 'Recherche web indisponible. Voici les résultats de la sélection locale.' }
  } finally {
    annotate({ search_ms: elapsed(start) })
  }
}
