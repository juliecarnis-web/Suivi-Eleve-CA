import React from 'react';
import { CheckSquare, Square, UserMinus } from 'lucide-react';
import { StudentGroup } from '../types';
import { getGroupColorStyle } from '../utils/groupHelpers';

interface GroupExclusionBarProps {
  groups: StudentGroup[];
  excludedGroupIds: Set<string>;
  onToggleExcludeGroup: (groupId: string) => void;
  studentPoolIds?: Set<string>;
  label?: string;
}

export default function GroupExclusionBar({
  groups,
  excludedGroupIds,
  onToggleExcludeGroup,
  studentPoolIds,
  label = 'Exclure un groupe absent :'
}: GroupExclusionBarProps) {
  const visibleGroups = groups.filter(g => {
    if (!g.is_active || !g.quick_exclude) return false;
    if (!studentPoolIds) return g.memberIds.length > 0;
    return g.memberIds.some(id => studentPoolIds.has(id));
  });

  if (visibleGroups.length === 0) return null;

  return (
    <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 flex flex-wrap items-center gap-2">
      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 shrink-0">
        <UserMinus className="w-3.5 h-3.5 text-slate-500" />
        {label}
      </span>

      <div className="flex flex-wrap items-center gap-1.5">
        {visibleGroups.map(group => {
          const isExcluded = excludedGroupIds.has(group.id);
          const countInPool = studentPoolIds
            ? group.memberIds.filter(id => studentPoolIds.has(id)).length
            : group.memberIds.length;
          const style = getGroupColorStyle(group.color);

          return (
            <button
              key={group.id}
              type="button"
              onClick={() => onToggleExcludeGroup(group.id)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold border transition whitespace-nowrap shrink-0 ${
                isExcluded
                  ? `${style.activeBg} ${style.activeText} ${style.activeBorder} shadow-sm`
                  : `bg-white text-slate-700 border-slate-200 hover:bg-slate-100`
              }`}
              title={
                isExcluded
                  ? `Réintégrer les ${countInPool} élève(s) de « ${group.name} »`
                  : `Exclure les ${countInPool} élève(s) de « ${group.name} »`
              }
            >
              {isExcluded ? (
                <CheckSquare className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Square className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              )}
              <span>{group.name}</span>
              <span
                className={`text-[11px] tabular-nums ${
                  isExcluded ? 'opacity-90' : 'text-slate-500'
                }`}
              >
                ({countInPool})
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
