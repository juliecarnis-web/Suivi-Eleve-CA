import React, { useState, useMemo, useEffect } from 'react';
import {
  Users,
  Plus,
  Trash2,
  Save,
  Search,
  CheckSquare,
  Square,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  Lock,
  Unlock,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  UserPlus,
  ShieldCheck
} from 'lucide-react';
import {
  Student,
  Competence,
  Result,
  StudentGroup,
  StudentGroupColor,
  StudentGroupMetadata
} from '../types';
import { cn, getCode, getDomain, getGrade, createDomainSorter } from '../utils/helpers';
import {
  GROUP_COLOR_STYLES,
  getGroupColorStyle,
  computeGroupNeedsSuggestions,
  GroupNeedsFilter
} from '../utils/groupHelpers';

interface GroupesTabProps {
  students: Student[];
  competences: Competence[];
  results: Record<string, Record<number, Result>>;
  studentGroups: StudentGroup[];
  isEditMode: boolean;
  handleToggleEditMode: () => void;
  onSaveGroup: (payload: {
    id?: string;
    name: string;
    description: string;
    color: StudentGroupColor;
    quick_exclude: boolean;
    is_active: boolean;
    metadata: StudentGroupMetadata;
    memberIds: string[];
  }) => Promise<StudentGroup>;
  onDeleteGroup: (groupId: string) => Promise<void>;
  onToggleApcAuthorization?: (studentId: string, apcAuthorized: boolean) => Promise<void>;
  onToggleStageAuthorization?: (studentId: string, stageAuthorized: boolean) => Promise<void>;
}

const COLOR_OPTIONS: StudentGroupColor[] = [
  'indigo',
  'emerald',
  'amber',
  'rose',
  'sky',
  'violet',
  'slate'
];

export default function GroupesTab({
  students,
  competences,
  results,
  studentGroups,
  isEditMode,
  handleToggleEditMode,
  onSaveGroup,
  onDeleteGroup,
  onToggleApcAuthorization,
  onToggleStageAuthorization
}: GroupesTabProps) {
  const activeStudents = useMemo(
    () =>
      students
        .filter(s => !s.isArchived)
        .sort((a, b) => a.lastName.localeCompare(b.lastName, 'fr') || a.firstName.localeCompare(b.firstName, 'fr')),
    [students]
  );

  const activeStudentIds = useMemo(() => new Set(activeStudents.map(s => s.id)), [activeStudents]);

  // Sélection du groupe en cours d'édition ('__new__' pour création)
  const [selectedGroupId, setSelectedGroupId] = useState<string>('__new__');

  // Champs du formulaire
  const [name, setName] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [color, setColor] = useState<StudentGroupColor>('indigo');
  const [quickExclude, setQuickExclude] = useState<boolean>(true);
  const [isActive, setIsActive] = useState<boolean>(true);
  const [memberIds, setMemberIds] = useState<Set<string>>(new Set());

  // Assistant de suggestion par besoin (optionnel, replié par défaut)
  const [isAssistantOpen, setIsAssistantOpen] = useState<boolean>(false);
  const [saveNeedsFilterInMeta, setSaveNeedsFilterInMeta] = useState<boolean>(true);
  const [needsGrade, setNeedsGrade] = useState<string>('all');
  const [needsDomain, setNeedsDomain] = useState<string>('all');
  const [needsSubDomain, setNeedsSubDomain] = useState<string>('all');
  const [needsCode, setNeedsCode] = useState<string>('all');
  const [needsMaxScore, setNeedsMaxScore] = useState<number>(2.9);
  const [needsMatchMode, setNeedsMatchMode] = useState<'average' | 'any_below'>('average');
  const [crossAuthorizations, setCrossAuthorizations] = useState<boolean>(false);
  const [onlyApcAuthorized, setOnlyApcAuthorized] = useState<boolean>(false);

  // Filtres de la liste des élèves
  const [studentSearch, setStudentSearch] = useState<string>('');
  const [studentGradeFilter, setStudentGradeFilter] = useState<string>('all');

  // Feedback & états réseau
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isDeletingId, setIsDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [togglingAuthKey, setTogglingAuthKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const sortDomains = useMemo(() => createDomainSorter(competences), [competences]);

  const uniqueGrades = useMemo(
    () => Array.from(new Set(activeStudents.map(s => s.grade))).sort(),
    [activeStudents]
  );

  const uniqueDomains = useMemo(
    () => Array.from(new Set(competences.map(c => getDomain(c)).filter(Boolean))).sort(sortDomains),
    [competences, sortDomains]
  );

  const uniqueSubDomains = useMemo(() => {
    const set = new Set<string>();
    competences.forEach(c => {
      if (needsGrade !== 'all' && getGrade(c) !== needsGrade) return;
      if (needsDomain !== 'all' && getDomain(c) !== needsDomain) return;
      const sd = (c.subDomain || '').trim() || 'Général';
      set.add(sd);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }));
  }, [competences, needsGrade, needsDomain]);

  useEffect(() => {
    if (needsSubDomain !== 'all' && !uniqueSubDomains.includes(needsSubDomain)) {
      setNeedsSubDomain('all');
    }
  }, [uniqueSubDomains, needsSubDomain]);

  const availableChapters = useMemo(() => {
    const map = new Map<string, { code: string; label: string }>();
    competences.forEach(c => {
      if (needsGrade !== 'all' && getGrade(c) !== needsGrade) return;
      if (needsDomain !== 'all' && getDomain(c) !== needsDomain) return;
      const sd = (c.subDomain || '').trim() || 'Général';
      if (needsSubDomain !== 'all' && sd !== needsSubDomain) return;
      const code = getCode(c);
      if (!code) return;
      const cleanTitle = (c.title || '').includes(' : ')
        ? (c.title || '').split(' : ').slice(1).join(' : ').trim()
        : (c.title || '').trim();
      if (!map.has(code)) {
        map.set(code, {
          code,
          label: cleanTitle ? `${code} — ${cleanTitle}` : code
        });
      }
    });
    return Array.from(map.values()).sort((a, b) => a.code.localeCompare(b.code, 'fr', { numeric: true }));
  }, [competences, needsGrade, needsDomain, needsSubDomain]);

  useEffect(() => {
    if (needsCode !== 'all' && !availableChapters.some(ch => ch.code === needsCode)) {
      setNeedsCode('all');
    }
  }, [availableChapters, needsCode]);

  const loadNewGroupForm = () => {
    setSelectedGroupId('__new__');
    setName('');
    setDescription('');
    setColor('indigo');
    setQuickExclude(true);
    setIsActive(true);
    setMemberIds(new Set());
    setCrossAuthorizations(false);
    setOnlyApcAuthorized(false);
    setConfirmDeleteId(null);
    setFeedback(null);
  };

  const loadExistingGroup = (group: StudentGroup) => {
    setSelectedGroupId(group.id);
    setName(group.name);
    setDescription(group.description || '');
    setColor(group.color || 'indigo');
    setQuickExclude(Boolean(group.quick_exclude));
    setIsActive(group.is_active !== false);
    setMemberIds(new Set(group.memberIds.filter(id => activeStudentIds.has(id))));
    setConfirmDeleteId(null);
    setFeedback(null);

    const savedFilter = group.metadata?.needsFilter;
    if (savedFilter) {
      setNeedsGrade(savedFilter.grade || 'all');
      setNeedsDomain(savedFilter.domain || 'all');
      setNeedsSubDomain(savedFilter.subDomain || 'all');
      setNeedsCode(savedFilter.code || 'all');
      setNeedsMaxScore(typeof savedFilter.maxScore === 'number' ? savedFilter.maxScore : 2.9);
      setCrossAuthorizations(Boolean(savedFilter.crossAuthorizations ?? group.metadata?.crossAuthorizations));
      setOnlyApcAuthorized(Boolean(savedFilter.onlyApcAuthorized));
      setIsAssistantOpen(true);
      setSaveNeedsFilterInMeta(true);
    } else {
      setCrossAuthorizations(Boolean(group.metadata?.crossAuthorizations));
      setOnlyApcAuthorized(false);
    }
  };

  // Initialiser sur le premier groupe s'il en existe, sinon mode création
  useEffect(() => {
    if (selectedGroupId !== '__new__' && !studentGroups.some(g => g.id === selectedGroupId)) {
      loadNewGroupForm();
    }
  }, [studentGroups, selectedGroupId]);

  const needsFilter: GroupNeedsFilter = useMemo(
    () => ({
      grade: needsGrade,
      domain: needsDomain,
      subDomain: needsSubDomain,
      code: needsCode,
      maxScore: needsMaxScore,
      matchMode: needsMatchMode
    }),
    [needsGrade, needsDomain, needsSubDomain, needsCode, needsMaxScore, needsMatchMode]
  );

  const needsReport = useMemo(() => {
    if (!isAssistantOpen) {
      return {
        suggestions: [],
        allStudentStats: new Map(),
        evaluatedCompetencesCount: 0
      };
    }
    return computeGroupNeedsSuggestions(activeStudents, competences, results, needsFilter);
  }, [isAssistantOpen, activeStudents, competences, results, needsFilter]);

  const displayedSuggestions = useMemo(() => {
    if (!crossAuthorizations || !onlyApcAuthorized) {
      return needsReport.suggestions;
    }
    return needsReport.suggestions.filter(s => Boolean(s.student.apc_authorized));
  }, [needsReport.suggestions, crossAuthorizations, onlyApcAuthorized]);

  const suggestionsViability = useMemo(() => {
    const total = displayedSuggestions.length;
    const apcMissing = displayedSuggestions.filter(s => !s.student.apc_authorized).map(s => s.student);
    const stageMissing = displayedSuggestions.filter(s => !s.student.stage_authorized).map(s => s.student);
    return {
      total,
      apcCount: total - apcMissing.length,
      apcMissing,
      stageCount: total - stageMissing.length,
      stageMissing
    };
  }, [displayedSuggestions]);

  const selectedMembersViability = useMemo(() => {
    const selected = activeStudents.filter(s => memberIds.has(s.id));
    const total = selected.length;
    const apcMissing = selected.filter(s => !s.apc_authorized);
    const stageMissing = selected.filter(s => !s.stage_authorized);
    return {
      total,
      apcCount: total - apcMissing.length,
      apcMissing,
      stageCount: total - stageMissing.length,
      stageMissing
    };
  }, [activeStudents, memberIds]);

  const filteredStudentsForList = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    return activeStudents
      .filter(s => studentGradeFilter === 'all' || s.grade === studentGradeFilter)
      .filter(s => {
        if (!q) return true;
        return `${s.firstName} ${s.lastName} ${s.grade}`.toLowerCase().includes(q);
      });
  }, [activeStudents, studentGradeFilter, studentSearch]);

  const toggleMember = (studentId: string) => {
    setMemberIds(prev => {
      const next = new Set(prev);
      if (next.has(studentId)) next.delete(studentId);
      else next.add(studentId);
      return next;
    });
  };

  const handleAuthToggle = async (
    e: React.MouseEvent,
    student: Student,
    kind: 'apc' | 'stage'
  ) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isEditMode) {
      handleToggleEditMode();
      return;
    }
    const key = `${student.id}_${kind}`;
    if (togglingAuthKey === key) return;
    setTogglingAuthKey(key);
    try {
      if (kind === 'apc' && onToggleApcAuthorization) {
        await onToggleApcAuthorization(student.id, !student.apc_authorized);
      } else if (kind === 'stage' && onToggleStageAuthorization) {
        await onToggleStageAuthorization(student.id, !student.stage_authorized);
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || "Impossible de mettre à jour l'autorisation parentale."
      });
    } finally {
      setTogglingAuthKey(null);
    }
  };

  const handleAddSuggestedMembers = () => {
    setMemberIds(prev => {
      const next = new Set(prev);
      displayedSuggestions.forEach(s => next.add(s.student.id));
      return next;
    });
    setFeedback({
      type: 'success',
      text: `${displayedSuggestions.length} élève(s) suggéré(s) ajouté(s) à la sélection.`
    });
  };

  const handleReplaceWithSuggestedMembers = () => {
    setMemberIds(new Set(displayedSuggestions.map(s => s.student.id)));
    setFeedback({
      type: 'success',
      text: `Sélection remplacée par les ${displayedSuggestions.length} élève(s) suggéré(s).`
    });
  };

  const handleSelectVisibleStudents = () => {
    setMemberIds(prev => {
      const next = new Set(prev);
      filteredStudentsForList.forEach(s => next.add(s.id));
      return next;
    });
  };

  const handleClearVisibleStudents = () => {
    const visibleSet = new Set(filteredStudentsForList.map(s => s.id));
    setMemberIds(prev => {
      const next = new Set<string>();
      prev.forEach(id => {
        if (!visibleSet.has(id)) next.add(id);
      });
      return next;
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isEditMode) {
      handleToggleEditMode();
      return;
    }
    const trimmedName = name.trim();
    if (!trimmedName) {
      setFeedback({ type: 'error', text: 'Veuillez saisir un nom pour le groupe.' });
      return;
    }

    setIsSaving(true);
    setFeedback(null);
    try {
      const existingGroup =
        selectedGroupId !== '__new__'
          ? studentGroups.find(g => g.id === selectedGroupId)
          : undefined;

      const nextMetadata: StudentGroupMetadata = {
        ...(existingGroup?.metadata || {}),
        kind: isAssistantOpen && saveNeedsFilterInMeta
          ? 'needs'
          : quickExclude
            ? 'schedule'
            : 'custom',
        crossAuthorizations
      };

      if (isAssistantOpen && saveNeedsFilterInMeta) {
        nextMetadata.needsFilter = {
          grade: needsGrade,
          domain: needsDomain,
          subDomain: needsSubDomain,
          code: needsCode,
          maxScore: needsMaxScore,
          crossAuthorizations,
          onlyApcAuthorized
        };
      } else {
        delete nextMetadata.needsFilter;
      }

      const saved = await onSaveGroup({
        id: selectedGroupId !== '__new__' ? selectedGroupId : undefined,
        name: trimmedName,
        description: description.trim(),
        color,
        quick_exclude: quickExclude,
        is_active: isActive,
        metadata: nextMetadata,
        memberIds: Array.from(memberIds)
      });

      setSelectedGroupId(saved.id);
      setFeedback({
        type: 'success',
        text: `Groupe « ${saved.name} » enregistré (${saved.memberIds.length} élève${saved.memberIds.length > 1 ? 's' : ''}).`
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Erreur lors de la sauvegarde du groupe.'
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (groupId: string) => {
    if (!isEditMode) {
      handleToggleEditMode();
      return;
    }
    setIsDeletingId(groupId);
    try {
      await onDeleteGroup(groupId);
      if (selectedGroupId === groupId) {
        loadNewGroupForm();
      }
      setConfirmDeleteId(null);
      setFeedback({ type: 'success', text: 'Groupe supprimé.' });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Erreur lors de la suppression.' });
    } finally {
      setIsDeletingId(null);
    }
  };

  const selectedStyle = getGroupColorStyle(color);

  return (
    <div className="flex-1 overflow-auto bg-slate-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {/* Barre supérieure de l'espace Groupes */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">Groupes d'élèves</h2>
              <p className="text-xs text-slate-500">
                Organisez des groupes libres (conservatoire, ateliers, besoins ciblés) réutilisables dans les binômes et le pilotage.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleToggleEditMode}
              className={cn(
                'flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold border transition whitespace-nowrap shrink-0',
                isEditMode
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                  : 'bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100'
              )}
            >
              {isEditMode ? (
                <Unlock className="w-4 h-4 text-emerald-600" />
              ) : (
                <Lock className="w-4 h-4 text-amber-600" />
              )}
              {isEditMode ? 'Mode Saisie: Actif' : 'Activer Saisie'}
            </button>

            <button
              type="button"
              onClick={loadNewGroupForm}
              className="flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white transition whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Nouveau groupe
            </button>
          </div>
        </div>

        {feedback && (
          <div
            className={cn(
              'rounded-xl border px-4 py-3 text-xs font-semibold flex items-center justify-between gap-3',
              feedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            )}
          >
            <div className="flex items-center gap-2">
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              )}
              <span>{feedback.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-xs underline opacity-75 hover:opacity-100"
            >
              Fermer
            </button>
          </div>
        )}

        {/* Grille 2 colonnes : Liste à gauche / Éditeur à droite */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Colonne Gauche : Liste des groupes */}
          <div className="lg:col-span-4 bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-800">
                Groupes enregistrés
              </h3>
              <span className="text-xs font-semibold text-slate-500 tabular-nums">
                {studentGroups.length}
              </span>
            </div>

            {studentGroups.length === 0 ? (
              <div className="p-6 text-center space-y-3">
                <Users className="w-10 h-10 text-slate-300 mx-auto" />
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-slate-700">Aucun groupe créé</p>
                  <p className="text-xs text-slate-500">
                    Créez par exemple un groupe « Conservatoire » ou un atelier de besoin sur un sous-domaine.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={loadNewGroupForm}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-lg transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Créer le premier groupe
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {studentGroups.map(group => {
                  const style = getGroupColorStyle(group.color);
                  const isSelected = selectedGroupId === group.id;
                  const activeCount = group.memberIds.filter(id => activeStudentIds.has(id)).length;
                  const savedNeeds = group.metadata?.needsFilter;

                  return (
                    <div
                      key={group.id}
                      className={cn(
                        'p-3.5 transition-colors',
                        isSelected ? 'bg-indigo-50/70' : 'hover:bg-slate-50'
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => loadExistingGroup(group)}
                          className="flex-1 text-left min-w-0"
                        >
                          <div className="flex items-center gap-2">
                            <span
                              className={cn('w-2.5 h-2.5 rounded-sm shrink-0', style.swatch)}
                              aria-hidden="true"
                            />
                            <span className="text-sm font-bold text-slate-900 truncate">
                              {group.name}
                            </span>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                            <span className="tabular-nums font-medium text-slate-700">
                              {activeCount} élève{activeCount > 1 ? 's' : ''}
                            </span>
                            {group.quick_exclude && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>Exclusion rapide</span>
                              </>
                            )}
                            {!group.is_active && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-amber-700 font-medium">Inactif</span>
                              </>
                            )}
                          </div>
                          {group.description && (
                            <p className="mt-1 text-xs text-slate-500 line-clamp-1">
                              {group.description}
                            </p>
                          )}
                          {savedNeeds && (savedNeeds.domain !== 'all' || savedNeeds.subDomain !== 'all') && (
                            <p className="mt-1 text-[11px] text-indigo-700 truncate">
                              {[savedNeeds.domain !== 'all' ? savedNeeds.domain : null, savedNeeds.subDomain !== 'all' ? savedNeeds.subDomain : null]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          )}
                        </button>

                        {isEditMode && (
                          <div className="shrink-0">
                            {confirmDeleteId === group.id ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={isDeletingId === group.id}
                                  onClick={() => handleDelete(group.id)}
                                  className="px-2 py-1 text-[11px] font-bold bg-rose-600 hover:bg-rose-700 text-white rounded transition"
                                >
                                  {isDeletingId === group.id ? '...' : 'Suppr.'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2 py-1 text-[11px] font-semibold bg-white border border-slate-300 text-slate-600 rounded hover:bg-slate-100 transition"
                                >
                                  Non
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(group.id)}
                                className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition"
                                title="Supprimer ce groupe"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Colonne Droite : Éditeur + Assistant optionnel + Membres */}
          <form
            onSubmit={handleSave}
            className="lg:col-span-8 bg-white rounded-xl border border-slate-200 overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className={cn('w-3 h-3 rounded-sm shrink-0', selectedStyle.swatch)} />
                <h3 className="text-sm font-bold text-slate-900">
                  {selectedGroupId === '__new__'
                    ? 'Créer un nouveau groupe'
                    : `Modifier : ${name || 'Groupe'}`}
                </h3>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-600 tabular-nums">
                  {memberIds.size} élève{memberIds.size > 1 ? 's' : ''} sélectionné{memberIds.size > 1 ? 's' : ''}
                </span>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white transition whitespace-nowrap shrink-0"
                >
                  <Save className="w-3.5 h-3.5" />
                  {isSaving ? 'Enregistrement...' : isEditMode ? 'Enregistrer le groupe' : 'Déverrouiller pour enregistrer'}
                </button>
              </div>
            </div>

            <div className="p-5 space-y-6">
              {/* 1. Identité du groupe */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                <div className="md:col-span-5">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nom du groupe
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={e => setName(e.target.value)}
                    placeholder="Ex: Conservatoire, Atelier Fractions..."
                    maxLength={80}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:ring-2 focus:ring-indigo-500 outline-none"
                  />
                </div>

                <div className="md:col-span-4">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Note / Créneau (optionnel)
                  </label>
                  <input
                    type="text"
                    value={description}
                    onChange={e => setDescription(e.target.value)}
                    placeholder="Ex: Absents le mardi après-midi"
                    maxLength={300}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:ring-2 focus:ring-indigo-500 outline-none"
                  />
                </div>

                <div className="md:col-span-3">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Couleur repère
                  </label>
                  <div className="flex items-center gap-1.5 h-[38px]">
                    {COLOR_OPTIONS.map(opt => {
                      const st = GROUP_COLOR_STYLES[opt];
                      const active = color === opt;
                      return (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setColor(opt)}
                          title={st.label}
                          className={cn(
                            'w-6 h-6 rounded-md transition flex items-center justify-center',
                            st.swatch,
                            active ? 'ring-2 ring-offset-2 ring-slate-800 scale-105' : 'opacity-75 hover:opacity-100'
                          )}
                        />
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Options comportementales */}
              <div className="flex flex-wrap items-center gap-6 pt-1 border-t border-slate-100">
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={quickExclude}
                    onChange={e => setQuickExclude(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>Proposer en exclusion rapide dans les générateurs (Binômes, Équipes, Autonomie)</span>
                </label>

                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={e => setIsActive(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>Groupe actif</span>
                </label>
              </div>

              {/* 2. Assistant optionnel de suggestion par besoin */}
              <div className="border-t border-slate-200 pt-5">
                <button
                  type="button"
                  onClick={() => setIsAssistantOpen(prev => !prev)}
                  className="w-full flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-left transition"
                >
                  <div className="flex items-center gap-2.5">
                    <Sparkles className="w-4 h-4 text-indigo-600 shrink-0" />
                    <div>
                      <div className="text-xs font-bold text-slate-800">
                        Assistant de suggestion par besoin (optionnel)
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Filtrez par domaine, sous-domaine ou chapitre pour identifier automatiquement les élèves à besoin sur un point du programme.
                      </div>
                    </div>
                  </div>
                  {isAssistantOpen ? (
                    <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                  )}
                </button>

                {isAssistantOpen && (
                  <div className="mt-4 space-y-4 pl-1">
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Niveau
                        </label>
                        <select
                          value={needsGrade}
                          onChange={e => setNeedsGrade(e.target.value)}
                          className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-medium text-slate-800 focus:ring-2 focus:ring-indigo-500 outline-none"
                        >
                          <option value="all">Tous les niveaux</option>
                          {uniqueGrades.map(g => (
                            <option key={g} value={g}>{g}</option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Domaine
                        </label>
                        <select
                          value={needsDomain}
                          onChange={e => {
                            setNeedsDomain(e.target.value);
                            setNeedsSubDomain('all');
                            setNeedsCode('all');
                          }}
                          className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-medium text-slate-800 focus:ring-2 focus:ring-indigo-500 outline-none"
                        >
                          <option value="all">Tous les domaines</option>
                          {uniqueDomains.map(d => (
                            <option key={d} value={d}>{d}</option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Sous-domaine
                        </label>
                        <select
                          value={needsSubDomain}
                          onChange={e => {
                            setNeedsSubDomain(e.target.value);
                            setNeedsCode('all');
                          }}
                          className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-medium text-slate-800 focus:ring-2 focus:ring-indigo-500 outline-none"
                        >
                          <option value="all">Tous les sous-domaines</option>
                          {uniqueSubDomains.map(sd => (
                            <option key={sd} value={sd}>{sd}</option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Chapitre précis
                        </label>
                        <select
                          value={needsCode}
                          onChange={e => setNeedsCode(e.target.value)}
                          className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-medium text-slate-800 focus:ring-2 focus:ring-indigo-500 outline-none"
                        >
                          <option value="all">Tout le filtre</option>
                          {availableChapters.map(ch => (
                            <option key={ch.code} value={ch.code}>{ch.label}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3">
                      <div className="flex flex-wrap items-center gap-3">
                        <div className="flex items-center gap-1.5 text-xs">
                          <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-600" />
                          <span className="font-semibold text-slate-700">Seuil de besoin :</span>
                          <select
                            value={needsMaxScore}
                            onChange={e => setNeedsMaxScore(Number(e.target.value))}
                            className="px-2 py-1 bg-white border border-slate-300 rounded text-xs font-semibold text-slate-800"
                          >
                            <option value={2.9}>Prioritaire (&lt; 3 / 5)</option>
                            <option value={3.5}>Fragile (≤ 3,5 / 5)</option>
                            <option value={4.9}>À consolider (&lt; 5 / 5)</option>
                          </select>
                        </div>

                        <div className="flex items-center bg-white p-0.5 rounded-md border border-slate-200 text-xs">
                          <button
                            type="button"
                            onClick={() => setNeedsMatchMode('average')}
                            className={cn(
                              'px-2.5 py-1 rounded font-semibold transition',
                              needsMatchMode === 'average'
                                ? 'bg-indigo-600 text-white'
                                : 'text-slate-600 hover:text-slate-900'
                            )}
                          >
                            Moyenne sur le filtre
                          </button>
                          <button
                            type="button"
                            onClick={() => setNeedsMatchMode('any_below')}
                            className={cn(
                              'px-2.5 py-1 rounded font-semibold transition',
                              needsMatchMode === 'any_below'
                                ? 'bg-indigo-600 text-white'
                                : 'text-slate-600 hover:text-slate-900'
                            )}
                          >
                            Au moins 1 chapitre fragile
                          </button>
                        </div>
                      </div>

                      <div className="text-xs text-slate-500 tabular-nums">
                        {needsReport.evaluatedCompetencesCount} compétence(s) évaluée(s) ·{' '}
                        <strong className="text-slate-800">{displayedSuggestions.length}</strong> élève(s) suggéré(s)
                        {crossAuthorizations && onlyApcAuthorized && needsReport.suggestions.length > displayedSuggestions.length && (
                          <span className="text-slate-400">
                            {' '}({needsReport.suggestions.length - displayedSuggestions.length} sans accord APC masqué)
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Option de croisement avec les autorisations parentales APC & Stage de réussite */}
                    <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-lg px-3.5 py-2.5">
                      <div className="flex flex-wrap items-center gap-5">
                        <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={crossAuthorizations}
                            onChange={e => {
                              const checked = e.target.checked;
                              setCrossAuthorizations(checked);
                              if (!checked) setOnlyApcAuthorized(false);
                            }}
                            className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                          />
                          <ShieldCheck className="w-4 h-4 text-indigo-600 shrink-0" />
                          <span>Croiser avec autorisation parentale APC & Stage de réussite</span>
                        </label>

                        {crossAuthorizations && (
                          <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={onlyApcAuthorized}
                              onChange={e => setOnlyApcAuthorized(e.target.checked)}
                              className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                            />
                            <span>Limiter les suggestions aux élèves ayant l'accord APC</span>
                          </label>
                        )}
                      </div>

                      {crossAuthorizations && (
                        <span className="text-[11px] text-slate-500">
                          Cliquez sur APC ou Stage pour ajuster l'accord d'un élève
                        </span>
                      )}
                    </div>

                    {displayedSuggestions.length > 0 ? (
                      <div className="space-y-2.5">
                        {crossAuthorizations && (
                          <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs">
                            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
                              <div className="flex items-center gap-2 tabular-nums">
                                <span className="font-bold text-slate-700">Viabilité APC :</span>
                                <span
                                  className={cn(
                                    'font-bold',
                                    suggestionsViability.apcMissing.length === 0
                                      ? 'text-emerald-700'
                                      : 'text-rose-700'
                                  )}
                                >
                                  {suggestionsViability.apcCount} / {suggestionsViability.total} autorisé{suggestionsViability.apcCount > 1 ? 's' : ''}
                                </span>
                                <span className="text-slate-500">
                                  {suggestionsViability.apcMissing.length === 0
                                    ? '· Groupe 100% éligible APC'
                                    : `· Manque : ${suggestionsViability.apcMissing.slice(0, 4).map(s => s.firstName).join(', ')}${suggestionsViability.apcMissing.length > 4 ? ` +${suggestionsViability.apcMissing.length - 4}` : ''}`}
                                </span>
                              </div>

                              <div className="flex items-center gap-2 tabular-nums">
                                <span className="font-bold text-slate-700">Stage de réussite :</span>
                                <span
                                  className={cn(
                                    'font-bold',
                                    suggestionsViability.stageMissing.length === 0
                                      ? 'text-emerald-700'
                                      : 'text-amber-700'
                                  )}
                                >
                                  {suggestionsViability.stageCount} / {suggestionsViability.total} autorisé{suggestionsViability.stageCount > 1 ? 's' : ''}
                                </span>
                                <span className="text-slate-500">
                                  {suggestionsViability.stageMissing.length === 0
                                    ? '· Groupe 100% éligible Stage'
                                    : `· Manque : ${suggestionsViability.stageMissing.slice(0, 4).map(s => s.firstName).join(', ')}${suggestionsViability.stageMissing.length > 4 ? ` +${suggestionsViability.stageMissing.length - 4}` : ''}`}
                                </span>
                              </div>
                            </div>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={saveNeedsFilterInMeta}
                              onChange={e => setSaveNeedsFilterInMeta(e.target.checked)}
                              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                            />
                            <span>Mémoriser ce critère dans la fiche du groupe</span>
                          </label>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={handleAddSuggestedMembers}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-lg transition"
                            >
                              <UserPlus className="w-3.5 h-3.5" />
                              Ajouter ces {displayedSuggestions.length} élèves
                            </button>
                            <button
                              type="button"
                              onClick={handleReplaceWithSuggestedMembers}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg transition"
                            >
                              Cocher uniquement eux
                            </button>
                          </div>
                        </div>

                        <div className="max-h-56 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                          {displayedSuggestions.map(item => {
                            const isChecked = memberIds.has(item.student.id);
                            const apcOk = Boolean(item.student.apc_authorized);
                            const stageOk = Boolean(item.student.stage_authorized);
                            return (
                              <div
                                key={item.student.id}
                                className="px-3 py-2 flex items-center justify-between gap-3 text-xs hover:bg-slate-50"
                              >
                                <button
                                  type="button"
                                  onClick={() => toggleMember(item.student.id)}
                                  className="flex items-center gap-2.5 min-w-0 text-left flex-1"
                                >
                                  {isChecked ? (
                                    <CheckSquare className="w-4 h-4 text-indigo-600 shrink-0" />
                                  ) : (
                                    <Square className="w-4 h-4 text-slate-400 shrink-0" />
                                  )}
                                  <span className="font-bold text-slate-800 truncate">
                                    {item.student.lastName} {item.student.firstName}
                                  </span>
                                  <span className="text-slate-500 shrink-0">{item.student.grade}</span>
                                  {item.weakChapters.length > 0 && (
                                    <span className="text-slate-400 truncate">
                                      · {item.weakChapters.slice(0, 3).map(c => `${c.code} (${c.score}/5)`).join(', ')}
                                      {item.weakChapters.length > 3 ? ` +${item.weakChapters.length - 3}` : ''}
                                    </span>
                                  )}
                                </button>

                                <div className="flex items-center gap-2.5 shrink-0 tabular-nums">
                                  {crossAuthorizations && (
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={e => handleAuthToggle(e, item.student, 'apc')}
                                        disabled={togglingAuthKey === `${item.student.id}_apc`}
                                        title={isEditMode ? "Basculer l'autorisation parentale APC" : "Activer la saisie pour modifier l'autorisation APC"}
                                        className={cn(
                                          'px-2 py-0.5 rounded border text-[11px] font-semibold transition',
                                          apcOk
                                            ? 'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100'
                                            : 'bg-rose-50 border-rose-200 text-rose-700 hover:bg-rose-100'
                                        )}
                                      >
                                        {apcOk ? 'APC ✓' : 'APC ✕'}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={e => handleAuthToggle(e, item.student, 'stage')}
                                        disabled={togglingAuthKey === `${item.student.id}_stage`}
                                        title={isEditMode ? "Basculer l'autorisation parentale Stage de réussite" : "Activer la saisie pour modifier l'autorisation Stage"}
                                        className={cn(
                                          'px-2 py-0.5 rounded border text-[11px] font-semibold transition',
                                          stageOk
                                            ? 'bg-sky-50 border-sky-300 text-sky-800 hover:bg-sky-100'
                                            : 'bg-slate-50 border-slate-200 text-slate-500 hover:bg-slate-100'
                                        )}
                                      >
                                        {stageOk ? 'Stage ✓' : 'Stage ✕'}
                                      </button>
                                    </div>
                                  )}
                                  {item.urgentCount > 0 && (
                                    <span className="text-rose-700 font-semibold">
                                      {item.urgentCount} &lt; 3
                                    </span>
                                  )}
                                  <span
                                    className={cn(
                                      'font-bold',
                                      item.avgScore < 3 ? 'text-rose-700' : 'text-amber-700'
                                    )}
                                  >
                                    {item.avgScore.toFixed(1)} / 5
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500 italic">
                        {needsReport.suggestions.length > 0 && crossAuthorizations && onlyApcAuthorized
                          ? `Aucun des ${needsReport.suggestions.length} élève(s) repéré(s) n'a actuellement d'autorisation parentale APC.`
                          : 'Aucun élève ne correspond à ce seuil sur les chapitres évalués de ce filtre (les chapitres non évalués et NE sont ignorés).'}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* 3. Sélection manuelle complète des élèves */}
              <div className="border-t border-slate-200 pt-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Composition du groupe ({memberIds.size} / {activeStudents.length})
                    </h4>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 cursor-pointer hover:bg-slate-100 transition">
                      <input
                        type="checkbox"
                        checked={crossAuthorizations}
                        onChange={e => {
                          const checked = e.target.checked;
                          setCrossAuthorizations(checked);
                          if (!checked) setOnlyApcAuthorized(false);
                        }}
                        className="w-3.5 h-3.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <span>Croiser APC / Stage</span>
                    </label>

                    <select
                      value={studentGradeFilter}
                      onChange={e => setStudentGradeFilter(e.target.value)}
                      className="px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs font-medium text-slate-700 outline-none"
                    >
                      <option value="all">Tous niveaux</option>
                      {uniqueGrades.map(g => (
                        <option key={g} value={g}>{g}</option>
                      ))}
                    </select>

                    <button
                      type="button"
                      onClick={handleSelectVisibleStudents}
                      className="px-2.5 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg transition"
                    >
                      Tout cocher
                    </button>
                    <button
                      type="button"
                      onClick={handleClearVisibleStudents}
                      className="px-2.5 py-1.5 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg transition"
                    >
                      Tout décocher
                    </button>
                  </div>
                </div>

                {crossAuthorizations && selectedMembersViability.total > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs">
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 tabular-nums">
                      <div className="flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-indigo-600 shrink-0" />
                        <span className="font-bold text-slate-800">Viabilité du groupe :</span>
                      </div>
                      <div>
                        <span className="font-semibold text-slate-700">APC : </span>
                        <span
                          className={cn(
                            'font-bold',
                            selectedMembersViability.apcMissing.length === 0
                              ? 'text-emerald-700'
                              : 'text-rose-700'
                          )}
                        >
                          {selectedMembersViability.apcCount} / {selectedMembersViability.total}
                        </span>
                        <span className="text-slate-500">
                          {selectedMembersViability.apcMissing.length === 0
                            ? ' (100% éligible)'
                            : ` — Manque : ${selectedMembersViability.apcMissing.slice(0, 4).map(s => s.firstName).join(', ')}${selectedMembersViability.apcMissing.length > 4 ? ` +${selectedMembersViability.apcMissing.length - 4}` : ''}`}
                        </span>
                      </div>

                      <div>
                        <span className="font-semibold text-slate-700">Stage de réussite : </span>
                        <span
                          className={cn(
                            'font-bold',
                            selectedMembersViability.stageMissing.length === 0
                              ? 'text-emerald-700'
                              : 'text-amber-700'
                          )}
                        >
                          {selectedMembersViability.stageCount} / {selectedMembersViability.total}
                        </span>
                        <span className="text-slate-500">
                          {selectedMembersViability.stageMissing.length === 0
                            ? ' (100% éligible)'
                            : ` — Manque : ${selectedMembersViability.stageMissing.slice(0, 4).map(s => s.firstName).join(', ')}${selectedMembersViability.stageMissing.length > 4 ? ` +${selectedMembersViability.stageMissing.length - 4}` : ''}`}
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={studentSearch}
                    onChange={e => setStudentSearch(e.target.value)}
                    placeholder="Rechercher un élève par nom, prénom ou niveau..."
                    className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2 max-h-80 overflow-y-auto pr-1">
                  {filteredStudentsForList.map(student => {
                    const isChecked = memberIds.has(student.id);
                    const stat = isAssistantOpen ? needsReport.allStudentStats.get(student.id) : undefined;
                    const apcOk = Boolean(student.apc_authorized);
                    const stageOk = Boolean(student.stage_authorized);

                    return (
                      <label
                        key={student.id}
                        className={cn(
                          'flex items-center justify-between gap-2 px-3 py-2 rounded-lg border cursor-pointer transition',
                          isChecked
                            ? `${selectedStyle.softBg} ${selectedStyle.softBorder} ${selectedStyle.softText}`
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        )}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleMember(student.id)}
                            className="sr-only"
                          />
                          {isChecked ? (
                            <CheckSquare className="w-4 h-4 shrink-0" />
                          ) : (
                            <Square className="w-4 h-4 text-slate-400 shrink-0" />
                          )}
                          <span className="text-xs font-bold truncate">
                            {student.lastName} {student.firstName}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 text-[11px] shrink-0 tabular-nums">
                          {crossAuthorizations && (
                            <>
                              <button
                                type="button"
                                onClick={e => handleAuthToggle(e, student, 'apc')}
                                disabled={togglingAuthKey === `${student.id}_apc`}
                                title={isEditMode ? "Basculer l'autorisation APC" : "Activer la saisie pour modifier APC"}
                                className={cn(
                                  'px-1.5 py-0.5 rounded border text-[10px] font-bold transition',
                                  apcOk
                                    ? 'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100'
                                    : 'bg-rose-50 border-rose-200 text-rose-700 hover:bg-rose-100'
                                )}
                              >
                                {apcOk ? 'APC✓' : 'APC✕'}
                              </button>
                              <button
                                type="button"
                                onClick={e => handleAuthToggle(e, student, 'stage')}
                                disabled={togglingAuthKey === `${student.id}_stage`}
                                title={isEditMode ? "Basculer l'autorisation Stage de réussite" : "Activer la saisie pour modifier Stage"}
                                className={cn(
                                  'px-1.5 py-0.5 rounded border text-[10px] font-bold transition',
                                  stageOk
                                    ? 'bg-sky-50 border-sky-300 text-sky-800 hover:bg-sky-100'
                                    : 'bg-slate-50 border-slate-200 text-slate-500 hover:bg-slate-100'
                                )}
                              >
                                {stageOk ? 'Stage✓' : 'Stage✕'}
                              </button>
                            </>
                          )}
                          {stat && (
                            <span
                              className={cn(
                                'font-semibold',
                                stat.avgScore < 3
                                  ? 'text-rose-700'
                                  : stat.avgScore < 5
                                    ? 'text-amber-700'
                                    : 'text-emerald-700'
                              )}
                            >
                              {stat.avgScore.toFixed(1)}/5
                            </span>
                          )}
                          <span className="opacity-70 font-medium">{student.grade}</span>
                        </div>
                      </label>
                    );
                  })}

                  {filteredStudentsForList.length === 0 && (
                    <div className="col-span-full py-8 text-center text-xs text-slate-500">
                      Aucun élève ne correspond à cette recherche.
                    </div>
                  )}
                </div>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
