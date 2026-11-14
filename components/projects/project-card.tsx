'use client';

import React from 'react';
import type { ProjectItem } from './projects-dashboard';

interface ProjectCardProps {
  project: ProjectItem;
  onClick: (project: ProjectItem) => void;
}

/**
 * ProjectCard Component (Figma Node 652:885)
 * Renders a 151x131px outer card with coral-to-blue gradient border & banner,
 * housing a 100px white inner pill with title and description.
 */
export function ProjectCard({ project, onClick }: ProjectCardProps) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onClick(project)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick(project);
        }
      }}
      className="group relative flex h-[131px] w-[151px] shrink-0 cursor-pointer flex-col items-center justify-end rounded-[16px] border-[0.5px] border-[rgba(0,0,0,0.09)] dark:border-neutral-800 bg-gradient-to-r from-[rgba(238,96,85,0.1)] to-[rgba(87,196,229,0.12)] p-[2.5px] shadow-[0px_5.441px_18.138px_0px_rgba(0,0,0,0.08)] transition-all duration-150 hover:scale-[1.02] hover:shadow-[0px_8px_20px_0px_rgba(0,0,0,0.1)] active:scale-[0.99] select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
    >
      {/* Bottom White Content Pill (Figma Node 652:886) */}
      <div className="flex h-[100px] w-full flex-col gap-[6px] items-start rounded-[16px] bg-white dark:bg-neutral-900 p-[10px]">
        {/* Header Row (Figma Node 652:887) */}
        <div className="w-full pb-[2px]">
          <h3 className="truncate text-[11px] font-bold tracking-[-0.22px] text-[#111827] dark:text-neutral-100 leading-[1.25]">
            {project.name}
          </h3>
        </div>
        {/* Body Description (Figma Node 652:889 / 859:2620 / 870:2746) */}
        <p className="line-clamp-3 text-[10px] font-normal leading-[1.35] text-[#4b5563] dark:text-neutral-400">
          {project.description ||
            project.instructions ||
            'Persistent workspace where files, instructions, and chats share one lasting memory.'}
        </p>
      </div>
    </div>
  );
}
