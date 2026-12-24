import React, { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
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
          className={`group flex cursor-pointer items-center justify-between rounded-lg px-2 py-1.5 text-[13px] transition ${
            isSelected
              ? 'bg-teal-900/6 font-semibold text-teal-900'
              : 'text-zinc-700 hover:bg-[#F3F1EB] hover:text-zinc-950'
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
          <div className="flex min-w-0 items-center gap-2">
            {hasChildren ? (
              <span className="text-zinc-400">
                {isCollapsed ? (
                  <ChevronRight className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </span>
            ) : (
              <span
                className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                  isSelected ? 'bg-teal-700' : 'bg-zinc-300 group-hover:bg-zinc-400'
                }`}
              />
            )}
            <span className="truncate">
              {node.code ? <span className="font-mono-num mr-1.5 text-[11px] text-zinc-400">{node.code}</span> : null}
              {node.title}
            </span>
          </div>
          {!compact && (
            <span
              className={`font-mono-num ml-2 shrink-0 text-[11px] font-medium ${
                node.mastery_score >= 70
                  ? 'text-teal-700'
                  : node.mastery_score >= 40
                    ? 'text-amber-700'
                    : 'text-zinc-400'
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
      <p className="text-xs text-zinc-500">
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
              className="flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-left text-[13px] font-semibold text-zinc-900 hover:bg-[#F3F1EB]"
            >
              {isSylCollapsed ? (
                <ChevronRight className="h-3.5 w-3.5 text-zinc-400" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 text-zinc-400" />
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
