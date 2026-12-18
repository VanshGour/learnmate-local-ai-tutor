import React, { useState } from 'react';
import { ChevronDown, ChevronRight, Circle, CheckCircle2 } from 'lucide-react';
import type { Syllabus, TopicNode } from '../types';

interface SyllabusTreeProps {
  syllabi: Syllabus[];
  selectedTopicId: number | null;
  onSelectTopic: (topic: TopicNode) => void;
  compact?: boolean;
}

export const SyllabusTree: React.FC<SyllabusTreeProps> = ({
  syllabi,
  selectedTopicId,
  onSelectTopic,
  compact = false,
}) => {
  const [collapsedIds, setCollapsedIds] = useState<Record<string, boolean>>({});

  const toggle = (key: string) => {
    setCollapsedIds((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const renderTopic = (node: TopicNode, depth: number) => {
    const hasChildren = node.children && node.children.length > 0;
    const isCollapsed = !!collapsedIds[`topic-${node.id}`];
    const isSelected = node.id === selectedTopicId;

    return (
      <div key={node.id} className="select-none">
        <div
          className={`flex items-center justify-between rounded-lg px-2 py-1.5 text-sm transition cursor-pointer ${
            isSelected
              ? 'bg-indigo-50 text-indigo-700 font-semibold'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
          style={{ paddingLeft: `${depth * 14 + 8}px` }}
          onClick={() => {
            if (hasChildren) {
              toggle(`topic-${node.id}`);
            } else {
              onSelectTopic(node);
            }
          }}
        >
          <div className="flex min-w-0 items-center gap-1.5">
            {hasChildren ? (
              <span className="text-slate-400">
                {isCollapsed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </span>
            ) : isSelected ? (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
            ) : (
              <Circle className="h-3 w-3 shrink-0 text-slate-300" />
            )}
            <span className="truncate">
              {node.code ? `${node.code} ` : ''}
              {node.title}
            </span>
          </div>
          {!compact && (
            <span
              className={`ml-2 shrink-0 rounded-full px-1.5 py-0.5 text-[11px] font-medium ${
                node.mastery_score >= 70
                  ? 'bg-emerald-50 text-emerald-700'
                  : node.mastery_score >= 40
                    ? 'bg-amber-50 text-amber-700'
                    : 'bg-slate-100 text-slate-500'
              }`}
            >
              {Math.round(node.mastery_score)}%
            </span>
          )}
        </div>

        {hasChildren && !isCollapsed && (
          <div className="mt-0.5 space-y-0.5">
            {node.children.map((child) => renderTopic(child, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  if (syllabi.length === 0) {
    return (
      <p className="text-xs text-slate-400">
        No syllabus yet. Import study material to auto-generate a topic hierarchy.
      </p>
    );
  }

  return (
    <div className="space-y-1">
      {syllabi.map((syl) => {
        const isSylCollapsed = !!collapsedIds[`syl-${syl.id}`];
        return (
          <div key={syl.id}>
            <button
              type="button"
              onClick={() => toggle(`syl-${syl.id}`)}
              className="flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-left text-sm font-semibold text-slate-800 hover:bg-slate-100"
            >
              {isSylCollapsed ? (
                <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              )}
              <span className="truncate">{syl.title}</span>
            </button>
            {!isSylCollapsed && (
              <div className="mt-0.5 space-y-0.5">
                {syl.topics.map((topic) => renderTopic(topic, 1))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
