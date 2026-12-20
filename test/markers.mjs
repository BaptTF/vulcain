import assert from 'node:assert/strict'
import { detectMarkers } from '../server/dist/studio/markers.js'
import { contextText, fitSources, pageSupports, sourceBudget } from '../server/dist/studio/linked.js'

const page = (...lines) => lines.join('\n')

const unit = [
  page('Unit 9 · In facts we trust', 'Watch both videos, then read the text.', '“A neuroscientist explains conspiracy theories”, Inverse, 2021',
    '“Why we are all attracted to conspiracy theories”, The Guardian, 2019', 'Awakenings', '140'),
  page('Listen to the podcast.', '“Fake news on trial”, BBC Sounds, 2022', 'Map: The spread of rumours', 'Doc. B - A cartoon about headlines', '141')
]
const markers = detectMarkers(unit, undefined, 5000)
assert.deepEqual(markers.slice(0, 3).map(m => m.kind), ['Vidéo', 'Vidéo', 'Texte'])
assert.equal(markers[0].title, 'A neuroscientist explains conspiracy theories · Inverse')
assert.ok(markers.some(m => m.kind === 'Texte' && m.title === 'Awakenings' && m.locator === 'p. 140'))
assert.deepEqual(markers.filter(m => m.locator === 'p. 141').map(m => m.kind), ['Audio', 'Image', 'Document'])
assert.equal(markers.filter(m => m.sourceText).length, 2, 'one preparation passage per page group')
assert.ok(markers.find(m => m.kind === 'Texte').sourceText.includes('Watch both videos'))
console.log('PASS markers: watched credits, read titles, listened audio, maps and numbered documents per page')

const labelled = detectMarkers([page('Video 2: Interview with a nurse', 'Video 2: Interview with a nurse', 'Picture: placeholder image', 'Text A – School paper', 'Page 84')])
assert.deepEqual(labelled.map(m => `${m.kind}|${m.title}`), ['Vidéo|Interview with a nurse', 'Texte|School paper'])
assert.equal(labelled[0].locator, 'p. 84')
assert.equal(detectMarkers([page('Video: One', 'Text: Two')], 7)[0].locator, 'Page 7')
assert.equal(detectMarkers(Array.from({ length: 60 }, (_, i) => `Video: Clip ${i}`)).length, 48)
console.log('PASS markers: duplicates, placeholders, printed and target pages, 48 items maximum')

const big = Array.from({ length: 14 }, (_, i) => `Page ${i + 1} `.repeat(400))
const text = big.join('\n\n')
assert.ok(contextText(text, big).length <= 40000)
assert.ok(contextText(text, big).includes('Page 14'), 'every page keeps a share')
assert.equal(contextText('short'), 'short')
const full = Array.from({ length: 3 }, (_, i) => ({ id: `s${i}`, sourceText: 'x'.repeat(40000) }))
assert.equal(sourceBudget(full), 0)
assert.equal(sourceBudget([], 4), Math.min(40000, Math.floor((120000 - 400) / 4)))
const fitted = fitSources(Array.from({ length: 13 }, () => ({ sourceText: 'y'.repeat(20000) })), [])
assert.ok(fitted.reduce((n, s) => n + s.sourceText.length, 0) <= 120000)
const html = { format: 'html', title: 'Unit 3', text: page('Video: Inside a newsroom', 'Text: Front page', 'p. 12') }
const supports = pageSupports(html, 'https://example.org/unit-3', [], 24)
assert.deepEqual(supports.map(s => s.kind), ['Vidéo', 'Texte'])
assert.ok(supports.every(s => s.url === 'https://example.org/unit-3' && s.publisher === 'Unit 3'))
assert.equal(pageSupports({ format: 'pdf', title: 'Notes', text: 'A plain handout without markers.', url: 'https://example.org/a.pdf#page=2' }, 'https://example.org/a.pdf#page=2', [], 24)[0].locator, 'Page 2')
assert.deepEqual(pageSupports({ format: 'html', title: '', text: '' }, 'https://example.org', [], 24), [])
console.log('PASS linked supports: page shares, corpus budget, server-side markers and plain documents')
