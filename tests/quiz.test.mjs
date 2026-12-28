import test from 'node:test';
import assert from 'node:assert/strict';
import { bankCoverage, eligibleQuestions, formatDuration, gradeItems, isCorrect, selectQuestions, topicSummaries } from '../src/lib/quiz.ts';
import { groupSubjectsBySource, sourceIdFromEntryId } from '../src/lib/contentSources.ts';

const questions = [
  { id: 'one', subject: 'Maths', sourceId: 'chatgpt', topics: ['Fractions'], choices: [], correctChoiceIds: ['A'], stem: '', explanation: '' },
  { id: 'two', subject: 'Maths', sourceId: 'chatgpt', topics: ['Fractions', 'Geometry'], choices: [], correctChoiceIds: ['A', 'C'], stem: '', explanation: '' },
  { id: 'three', subject: 'Science', sourceId: 'chatgpt', topics: ['Plants'], choices: [], correctChoiceIds: ['B'], stem: '', explanation: '' },
  { id: 'four', subject: 'Maths', sourceId: 'oak-national-academy', topics: ['Geometry'], choices: [], correctChoiceIds: ['B'], stem: '', explanation: '' },
];

test('single and multiple answer marking requires the exact set', () => {
  assert.equal(isCorrect(questions[0], ['A']), true);
  assert.equal(isCorrect(questions[0], ['A', 'B']), false);
  assert.equal(isCorrect(questions[1], ['C', 'A']), true);
  assert.equal(isCorrect(questions[1], ['A']), false);
  assert.equal(isCorrect(questions[1], ['A', 'C', 'D']), false);
  assert.equal(isCorrect(questions[1], ['A', 'A']), false);
  assert.equal(gradeItems([questions[0]], {})[0].correct, false);
});

test('topic and wrong-answer pools stay within the chosen source and subject', () => {
  const progress = [
    { questionId: 'one', subject: 'Maths', topics: ['Fractions'], latestCorrect: true, everWrong: true, latestAt: 1 },
    { questionId: 'two', subject: 'Maths', topics: ['Fractions', 'Geometry'], latestCorrect: false, everWrong: true, latestAt: 2 },
    { questionId: 'three', subject: 'Science', topics: ['Plants'], latestCorrect: false, everWrong: true, latestAt: 3 },
  ];
  assert.deepEqual(eligibleQuestions(questions, progress, 'Maths', 'chatgpt', ['Geometry'], 'all').map(q => q.id), ['two']);
  assert.deepEqual(eligibleQuestions(questions, progress, 'Maths', 'chatgpt', [], 'still-missed').map(q => q.id), ['two']);
  assert.deepEqual(eligibleQuestions(questions, progress, 'Maths', 'chatgpt', [], 'ever-missed').map(q => q.id), ['one', 'two']);
  assert.deepEqual(eligibleQuestions(questions, progress, 'Maths', 'oak-national-academy', [], 'all').map(q => q.id), ['four']);
});

test('new questions exclude submitted results but include bookmark-only progress', () => {
  const progress = [
    { questionId: 'one', subject: 'Maths', topics: ['Fractions'], latestCorrect: true, latestAt: 1 },
    { questionId: 'two', subject: 'Maths', topics: ['Fractions'], bookmarked: true },
  ];
  assert.deepEqual(
    eligibleQuestions(questions, progress, 'Maths', 'chatgpt', [], 'new').map(q => q.id),
    ['two'],
  );
  assert.deepEqual(
    eligibleQuestions(questions, progress, 'Maths', 'oak-national-academy', [], 'new').map(q => q.id),
    ['four'],
  );
});

test('latest and ever-missed filters reflect changing answer history', () => {
  const incorrectThenCorrect = [
    { questionId: 'one', subject: 'Maths', topics: ['Fractions'], latestCorrect: true, everWrong: true, latestAt: 2 },
  ];
  const correctThenIncorrect = [
    { questionId: 'one', subject: 'Maths', topics: ['Fractions'], latestCorrect: false, everWrong: true, latestAt: 2 },
  ];
  assert.deepEqual(eligibleQuestions(questions, incorrectThenCorrect, 'Maths', 'chatgpt', [], 'still-missed'), []);
  assert.deepEqual(eligibleQuestions(questions, incorrectThenCorrect, 'Maths', 'chatgpt', [], 'ever-missed').map(q => q.id), ['one']);
  assert.deepEqual(eligibleQuestions(questions, correctThenIncorrect, 'Maths', 'chatgpt', [], 'still-missed').map(q => q.id), ['one']);
  assert.deepEqual(eligibleQuestions(questions, correctThenIncorrect, 'Maths', 'chatgpt', [], 'ever-missed').map(q => q.id), ['one']);
});

test('subjects are grouped under every source that provides them', () => {
  assert.deepEqual(groupSubjectsBySource(questions), [
    { sourceId: 'chatgpt', subjects: [{ name: 'Maths', count: 2 }, { name: 'Science', count: 1 }] },
    { sourceId: 'oak-national-academy', subjects: [{ name: 'Maths', count: 1 }] },
  ]);
});

test('question paths require a registered source and subject folder', () => {
  assert.equal(sourceIdFromEntryId('bbcbitesize/science/001'), 'bbcbitesize');
  assert.equal(sourceIdFromEntryId('chatgpt/pe/001'), 'chatgpt');
  assert.equal(sourceIdFromEntryId('claude/computing/001'), 'claude');
  assert.equal(sourceIdFromEntryId('oak-national-academy/maths/001'), 'oak-national-academy');
  assert.throws(() => sourceIdFromEntryId('pe/001'), /known source\/subject folder/);
  assert.throws(() => sourceIdFromEntryId('unknown/pe/001'), /known source\/subject folder/);
});

test('selection never duplicates questions and all includes the whole pool', () => {
  const largePool = Array.from({ length: 35 }, (_, index) => ({ ...questions[0], id: `question-${index}` }));
  assert.equal(selectQuestions(largePool, 10, () => 0).length, 10);
  assert.equal(selectQuestions(largePool, 20, () => 0).length, 20);
  assert.equal(selectQuestions(largePool, 30, () => 0).length, 30);
  assert.deepEqual(new Set(selectQuestions(largePool, 'all', () => 0).map(q => q.id)).size, 35);
  assert.equal(selectQuestions(questions, 2, () => 0).length, 2);
  assert.equal(selectQuestions(questions, 20, () => 0).length, 4);
});

test('elapsed time display rounds down to seconds', () => {
  assert.equal(formatDuration(61099), '1m 01s');
});

test('bank coverage counts taken and ever-incorrect questions for a quiz', () => {
  const progress = [
    { questionId: 'one', subject: 'Maths', topics: ['Fractions'], latestCorrect: true, everWrong: true, latestAt: 1 },
    { questionId: 'two', subject: 'Maths', topics: ['Fractions', 'Geometry'], latestCorrect: false, everWrong: true, latestAt: 2 },
    { questionId: 'three', subject: 'Science', topics: ['Plants'], latestCorrect: false, everWrong: true, latestAt: 3 },
    { questionId: 'missing', subject: 'Maths', topics: ['Fractions'], bookmarked: true },
  ];
  assert.deepEqual(bankCoverage(questions, progress, 'Maths', 'chatgpt'), { taken: 2, incorrect: 2, total: 2 });
  assert.deepEqual(bankCoverage(questions, progress, 'Maths', 'oak-national-academy'), { taken: 0, incorrect: 0, total: 1 });
  assert.deepEqual(bankCoverage(questions, [], 'Science', 'chatgpt'), { taken: 0, incorrect: 0, total: 1 });
});

test('topic summaries split outcomes and list the weakest rated topic first', () => {
  const bank = [];
  const progress = [];
  // Each letter is one question: n = never missed, c = corrected, w = still wrong, u = not tried.
  const add = (topic, outcomes, extra = {}) => [...outcomes].forEach((outcome, index) => {
    const id = `${topic}-${extra.sourceId ?? ''}${index}`;
    bank.push({ ...questions[0], id, topics: [topic], ...extra });
    if (outcome !== 'u') progress.push({
      questionId: id, subject: 'Maths', topics: [topic], latestAt: 1,
      latestCorrect: outcome !== 'w', ...(outcome === 'n' ? {} : { everWrong: true }),
    });
  });
  add('Strong', 'nnnnc');
  add('Middle', 'nnncwu');
  add('Weak, corrected', 'ncccc');
  add('Weak, still wrong', 'nwwww');
  add('Few', 'wwwwu');
  add('Untried', 'uu');
  add('Weak, corrected', 'wwwww', { sourceId: 'oak-national-academy' });
  progress.push({ questionId: 'Untried-0', subject: 'Maths', topics: ['Untried'], bookmarked: true });
  const summaries = topicSummaries(bank, progress, 'Maths', 'chatgpt');
  assert.deepEqual(summaries.map(({ topic, score, rating }) => [topic, score, rating]), [
    ['Weak, still wrong', 20, 'needs-work'],
    ['Weak, corrected', 20, 'needs-work'],
    ['Middle', 60, 'getting-there'],
    ['Strong', 80, 'strong'],
    ['Few', null, 'unrated'],
    ['Untried', null, 'unrated'],
  ]);
  assert.deepEqual(summaries[2], {
    topic: 'Middle', neverMissed: 3, corrected: 1, stillWrong: 1, untried: 1, score: 60, rating: 'getting-there',
  });
});
