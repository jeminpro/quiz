import type { AttemptItem, Progress, Question } from './types';

export function isCorrect(question: Question, selectedChoiceIds: string[]): boolean {
  const selected = new Set(selectedChoiceIds);
  return selected.size === question.correctChoiceIds.length &&
    question.correctChoiceIds.every((id) => selected.has(id));
}

export function eligibleQuestions(
  questions: Question[],
  progress: Progress[],
  subject: string,
  sourceId: string,
  topics: string[],
  source: 'all' | 'new' | 'still-missed' | 'ever-missed',
): Question[] {
  const progressById = new Map(progress.map((item) => [item.questionId, item]));
  return questions.filter((question) => {
    if (question.subject !== subject || question.sourceId !== sourceId) return false;
    if (topics.length && !question.topics.some((topic) => topics.includes(topic))) return false;
    if (source === 'all') return true;
    const state = progressById.get(question.id);
    if (source === 'new') return state?.latestAt == null;
    return source === 'still-missed' ? state?.latestCorrect === false : state?.everWrong === true;
  });
}

export function bankCoverage(
  questions: Question[],
  progress: Progress[],
  subject: string,
  sourceId: string,
): { taken: number; incorrect: number; total: number } {
  const progressById = new Map(progress.map((item) => [item.questionId, item]));
  const bank = questions.filter((question) => question.subject === subject && question.sourceId === sourceId);
  let taken = 0;
  let incorrect = 0;
  for (const question of bank) {
    const state = progressById.get(question.id);
    if (state?.latestAt == null) continue;
    taken++;
    if (state.everWrong === true) incorrect++;
  }
  return { taken, incorrect, total: bank.length };
}

export type TopicRating = 'strong' | 'getting-there' | 'needs-work' | 'unrated';
export interface TopicSummary {
  topic: string;
  neverMissed: number;
  corrected: number;
  stillWrong: number;
  untried: number;
  /** Percentage of answered questions never missed, or null with too few answers to judge. */
  score: number | null;
  rating: TopicRating;
}

const minimumRatedAnswers = 5;

export function topicSummaries(
  questions: Question[],
  progress: Progress[],
  subject: string,
  sourceId: string,
): TopicSummary[] {
  const progressById = new Map(progress.map((item) => [item.questionId, item]));
  const byTopic = new Map<string, TopicSummary>();
  for (const question of questions) {
    if (question.subject !== subject || question.sourceId !== sourceId) continue;
    const state = progressById.get(question.id);
    const outcome = state?.latestAt == null ? 'untried'
      : state.latestCorrect === false ? 'stillWrong'
        : state.everWrong === true ? 'corrected' : 'neverMissed';
    for (const topic of question.topics) {
      const summary = byTopic.get(topic)
        ?? { topic, neverMissed: 0, corrected: 0, stillWrong: 0, untried: 0, score: null, rating: 'unrated' };
      summary[outcome]++;
      byTopic.set(topic, summary);
    }
  }
  const answered = (item: TopicSummary) => item.neverMissed + item.corrected + item.stillWrong;
  for (const item of byTopic.values()) {
    if (answered(item) < minimumRatedAnswers) continue;
    item.score = Math.round(item.neverMissed / answered(item) * 100);
    item.rating = item.score >= 80 ? 'strong' : item.score >= 50 ? 'getting-there' : 'needs-work';
  }
  // Weakest first; topics without enough answers to rate go last.
  return [...byTopic.values()].sort((a, b) => {
    if (a.score === null || b.score === null) {
      if (a.score !== b.score) return a.score === null ? 1 : -1;
      return answered(b) - answered(a) || a.topic.localeCompare(b.topic);
    }
    return a.score - b.score || b.stillWrong - a.stillWrong || a.topic.localeCompare(b.topic);
  });
}

export function selectQuestions(pool: Question[], count: number | 'all', random = Math.random): Question[] {
  const shuffled = [...pool];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return count === 'all' ? shuffled : shuffled.slice(0, count);
}

export function gradeItems(questions: Question[], answers: Record<string, string[]>): AttemptItem[] {
  return questions.map((question, order) => {
    const selectedChoiceIds = answers[question.id] ?? [];
    return { order, question, selectedChoiceIds, correct: isCorrect(question, selectedChoiceIds) };
  });
}

export function formatDuration(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(seconds / 60);
  return `${minutes}m ${String(seconds % 60).padStart(2, '0')}s`;
}
