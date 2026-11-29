import { Student, Competence, Result, StudentGroupColor } from '../types';
import { getCode, getDomain, getGrade } from './helpers';
import { getEvaluatedCompetenceMap } from './bilanGenerator';

export interface GroupColorStyle {
  id: StudentGroupColor;
  label: string;
  swatch: string;
  softBg: string;
  softText: string;
  softBorder: string;
  activeBg: string;
  activeText: string;
  activeBorder: string;
}

export const GROUP_COLOR_STYLES: Record<StudentGroupColor, GroupColorStyle> = {
  indigo: {
    id: 'indigo',
    label: 'Indigo',
    swatch: 'bg-indigo-600',
    softBg: 'bg-indigo-50',
    softText: 'text-indigo-800',
    softBorder: 'border-indigo-200',
    activeBg: 'bg-indigo-600',
    activeText: 'text-white',
    activeBorder: 'border-indigo-600'
  },
  emerald: {
    id: 'emerald',
    label: 'Émeraude',
    swatch: 'bg-emerald-600',
    softBg: 'bg-emerald-50',
    softText: 'text-emerald-800',
    softBorder: 'border-emerald-200',
    activeBg: 'bg-emerald-600',
    activeText: 'text-white',
    activeBorder: 'border-emerald-600'
  },
  amber: {
    id: 'amber',
    label: 'Ambre',
    swatch: 'bg-amber-600',
    softBg: 'bg-amber-50',
    softText: 'text-amber-900',
    softBorder: 'border-amber-200',
    activeBg: 'bg-amber-600',
    activeText: 'text-white',
    activeBorder: 'border-amber-600'
  },
  rose: {
    id: 'rose',
    label: 'Corail',
    swatch: 'bg-rose-600',
    softBg: 'bg-rose-50',
    softText: 'text-rose-800',
    softBorder: 'border-rose-200',
    activeBg: 'bg-rose-600',
    activeText: 'text-white',
    activeBorder: 'border-rose-600'
  },
  sky: {
    id: 'sky',
    label: 'Ciel',
    swatch: 'bg-sky-600',
    softBg: 'bg-sky-50',
    softText: 'text-sky-800',
    softBorder: 'border-sky-200',
    activeBg: 'bg-sky-600',
    activeText: 'text-white',
    activeBorder: 'border-sky-600'
  },
  violet: {
    id: 'violet',
    label: 'Violet',
    swatch: 'bg-violet-600',
    softBg: 'bg-violet-50',
    softText: 'text-violet-800',
    softBorder: 'border-violet-200',
    activeBg: 'bg-violet-600',
    activeText: 'text-white',
    activeBorder: 'border-violet-600'
  },
  slate: {
    id: 'slate',
    label: 'Ardoise',
    swatch: 'bg-slate-600',
    softBg: 'bg-slate-100',
    softText: 'text-slate-800',
    softBorder: 'border-slate-300',
    activeBg: 'bg-slate-700',
    activeText: 'text-white',
    activeBorder: 'border-slate-700'
  }
};

export function getGroupColorStyle(color?: string): GroupColorStyle {
  if (color && color in GROUP_COLOR_STYLES) {
    return GROUP_COLOR_STYLES[color as StudentGroupColor];
  }
  return GROUP_COLOR_STYLES.indigo;
}

export interface GroupNeedsFilter {
  grade: string;
  domain: string;
  subDomain: string;
  code: string;
  maxScore: number; // seuil inclusif, ex: 2.9 (<3), 4.9 (<5), 3.5, etc.
  matchMode: 'average' | 'any_below';
}

export interface StudentNeedSuggestion {
  student: Student;
  avgScore: number;
  cohortAvg: number | null;
  evaluatedCount: number;
  urgentCount: number; // < 3
  consolidateCount: number; // 3..4
  weakChapters: Array<{ code: string; title: string; score: number }>;
}

export interface GroupNeedsReport {
  suggestions: StudentNeedSuggestion[];
  allStudentStats: Map<string, StudentNeedSuggestion>;
  evaluatedCompetencesCount: number;
}

function cleanTitle(title: string): string {
  if (!title) return '';
  if (title.includes(' : ')) {
    return title.split(' : ').slice(1).join(' : ').trim();
  }
  return title.trim();
}

export function computeGroupNeedsSuggestions(
  activeStudents: Student[],
  competences: Competence[],
  results: Record<string, Record<number, Result>>,
  filter: GroupNeedsFilter
): GroupNeedsReport {
  const evaluatedMap = getEvaluatedCompetenceMap(activeStudents, competences, results);

  const matchingComps = competences.filter(c => {
    if (!evaluatedMap.has(c.id)) return false;
    if (filter.grade !== 'all' && getGrade(c) !== filter.grade) return false;
    if (filter.domain !== 'all' && getDomain(c) !== filter.domain) return false;
    if (filter.subDomain !== 'all') {
      const sd = (c.subDomain || '').trim() || 'Général';
      if (sd !== filter.subDomain) return false;
    }
    if (filter.code !== 'all' && getCode(c) !== filter.code) return false;
    return true;
  });

  const allStudentStats = new Map<string, StudentNeedSuggestion>();
  const suggestions: StudentNeedSuggestion[] = [];

  const candidateStudents = activeStudents.filter(
    s => filter.grade === 'all' || s.grade === filter.grade
  );

  candidateStudents.forEach(student => {
    const gradeComps = matchingComps.filter(c => getGrade(c) === student.grade);
    let sum = 0;
    let cohortSum = 0;
    let count = 0;
    let urgentCount = 0;
    let consolidateCount = 0;
    const weakChapters: Array<{ code: string; title: string; score: number }> = [];

    gradeComps.forEach(comp => {
      const res = results[student.id]?.[comp.id];
      if (!res || !res.isStarted || res.score === null || res.score === undefined) return;
      const score = Number(res.score);
      if (isNaN(score)) return;

      const evalInfo = evaluatedMap.get(comp.id);
      sum += score;
      if (evalInfo) cohortSum += evalInfo.cohortAvg;
      count++;

      if (score < 3) urgentCount++;
      else if (score < 5) consolidateCount++;

      if (score <= filter.maxScore) {
        weakChapters.push({
          code: getCode(comp),
          title: cleanTitle(comp.title),
          score
        });
      }
    });

    if (count === 0) return;

    const avgScore = Math.round((sum / count) * 10) / 10;
    const cohortAvg = Math.round((cohortSum / count) * 10) / 10;

    weakChapters.sort((a, b) => a.score - b.score || a.code.localeCompare(b.code, 'fr', { numeric: true }));

    const entry: StudentNeedSuggestion = {
      student,
      avgScore,
      cohortAvg,
      evaluatedCount: count,
      urgentCount,
      consolidateCount,
      weakChapters
    };

    allStudentStats.set(student.id, entry);

    const matches =
      filter.matchMode === 'any_below'
        ? weakChapters.length > 0
        : avgScore <= filter.maxScore;

    if (matches) {
      suggestions.push(entry);
    }
  });

  suggestions.sort((a, b) => {
    if (a.avgScore !== b.avgScore) return a.avgScore - b.avgScore;
    if (b.urgentCount !== a.urgentCount) return b.urgentCount - a.urgentCount;
    return a.student.lastName.localeCompare(b.student.lastName, 'fr');
  });

  return {
    suggestions,
    allStudentStats,
    evaluatedCompetencesCount: matchingComps.length
  };
}
