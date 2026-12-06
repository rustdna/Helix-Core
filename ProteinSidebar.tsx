import React, { useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Database,
  Plus,
  Search,
  X,
} from 'lucide-react';
import type { ProteinCategory, ProteinEntry } from '../types/protein';

interface ProteinSidebarProps {
  proteins: ProteinEntry[];
  selectedProteinId: string;
  searchQuery: string;
  activeCategory: ProteinCategory;
  queuedIds: Set<string>;
  rcsbSearching: boolean;
  onSearchChange: (q: string) => void;
  onSearchRcsb: () => void;
  onCategoryChange: (cat: ProteinCategory) => void;
  onSelectProtein: (protein: ProteinEntry) => void;
  onToggleQueue: (protein: ProteinEntry) => void;
  onQueueAllVisible: () => void;
}

export const ProteinSidebar: React.FC<ProteinSidebarProps> = ({
  proteins,
  selectedProteinId,
  searchQuery,
  queuedIds,
  rcsbSearching,
  onSearchChange,
  onSearchRcsb,
  onCategoryChange,
  onSelectProtein,
  onToggleQueue,
}) => {
  const [listCollapsed, setListCollapsed] = useState(false);

  return (
    <aside
      aria-label="Protein Structure Directory"
      className={`w-full lg:w-[390px] xl:w-[410px] shrink-0 flex flex-col bg-[#090C09] border-b lg:border-b-0 lg:border-r border-[#1B241B] ${
        listCollapsed ? 'h-auto lg:h-full' : 'h-[340px] lg:h-full'
      }`}
    >
      {/* Search Header */}
      <div className="p-4 border-b border-[#182118]">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (listCollapsed) setListCollapsed(false);
            onSearchRcsb();
          }}
          className="relative flex items-center gap-2"
        >
          <div className="relative flex-1">
            <Search
              aria-hidden="true"
              className="w-4 h-4 text-[#697869] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            />
            <label htmlFor="protein-search-input" className="sr-only">
              Search proteins by name, PDB ID, organism, or function
            </label>
            <input
              id="protein-search-input"
              type="text"
              value={searchQuery}
              onChange={(e) => {
                if (listCollapsed) setListCollapsed(false);
                onSearchChange(e.target.value);
              }}
              placeholder="Search name, PDB ID (4HHB), organism..."
              className="w-full bg-[#101510] border border-[#212D21] rounded-lg pl-9 pr-8 py-2 text-sm text-[#EDF2ED] placeholder:text-[#637263] focus:outline-none focus:border-[#76B900] transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Clear search query"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8C9B8C] hover:text-[#EDF2ED] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="submit"
            disabled={!searchQuery.trim() || rcsbSearching}
            title="Search all 220,000+ entries in RCSB Protein Data Bank"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[#131A13] border border-[#243224] text-[#A6E22E] hover:border-[#76B900] disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Database className="w-3.5 h-3.5" />
            {rcsbSearching ? 'Searching...' : 'RCSB'}
          </button>

          <button
            type="button"
            onClick={() => setListCollapsed((prev) => !prev)}
            aria-expanded={!listCollapsed}
            aria-controls="protein-directory-list"
            aria-label={listCollapsed ? 'Expand protein list' : 'Collapse protein list'}
            title={listCollapsed ? 'Expand protein list' : 'Collapse protein list'}
            className="inline-flex items-center justify-center p-2 rounded-lg bg-[#131A13] border border-[#243224] text-[#94A394] hover:text-[#EDF2ED] hover:border-[#76B900] transition-colors shrink-0 cursor-pointer"
          >
            {listCollapsed ? (
              <ChevronDown className="w-4 h-4 text-[#A6E22E]" />
            ) : (
              <ChevronUp className="w-4 h-4" />
            )}
          </button>
        </form>
      </div>

      {/* Smooth-Scrolling Collapsible Protein List */}
      {!listCollapsed && (
        <div
          id="protein-directory-list"
          className="smooth-scroll-panel flex-1 overflow-y-auto p-3 space-y-2"
        >
        {proteins.length === 0 ? (
          <div className="border border-[#1D271D] bg-[#0E130E] rounded-lg p-6 text-center space-y-3 my-4">
            <p className="text-sm font-medium text-[#EDF2ED]">
              No proteins match &ldquo;{searchQuery}&rdquo;
            </p>
            <p className="text-xs text-[#8C9B8C]">
              Query the live RCSB Protein Data Bank for experimental PDB entries,
              or reset your active filters.
            </p>
            <div className="flex items-center justify-center gap-2 pt-1">
              {searchQuery.trim() && (
                <button
                  type="button"
                  onClick={onSearchRcsb}
                  disabled={rcsbSearching}
                  className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#76B900] text-[#050705] hover:bg-[#8FD400] transition-colors cursor-pointer"
                >
                  Search RCSB PDB
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onSearchChange('');
                  onCategoryChange('All');
                }}
                className="px-3.5 py-2 rounded-lg text-xs font-medium bg-[#141B14] border border-[#243224] text-[#EDF2ED] hover:border-[#76B900] transition-colors cursor-pointer"
              >
                Reset Filters
              </button>
            </div>
          </div>
        ) : (
          proteins.map((protein) => {
            const isSelected = protein.id === selectedProteinId;
            const isQueued = queuedIds.has(protein.id);

            return (
              <div
                key={protein.id}
                className={`group flex items-stretch rounded-lg border transition-colors ${
                  isSelected
                    ? 'bg-[#121A11] border-[#76B900]'
                    : 'bg-[#0D110D] border-[#1A231A] hover:border-[#2F402F] hover:bg-[#101610]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectProtein(protein)}
                  aria-current={isSelected ? 'true' : undefined}
                  className="flex-1 text-left px-3.5 py-3 min-w-0 cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-[#76B900] rounded-l-lg"
                >
                  <div className="flex items-center gap-2 text-xs font-mono-tabular text-[#8C9B8C]">
                    <span
                      className={`font-semibold ${
                        isSelected ? 'text-[#A6E22E]' : 'text-[#76B900]'
                      }`}
                    >
                      {protein.id}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="truncate">{protein.category}</span>
                    {protein.resolution !== null && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{protein.resolution.toFixed(1)} Å</span>
                      </>
                    )}
                  </div>

                  <div className="mt-1 text-sm font-semibold text-[#EDF2ED] truncate">
                    {protein.shortName}
                  </div>

                  <div className="mt-0.5 text-xs text-[#8C9B8C] truncate">
                    {protein.organism} · {protein.chainCount}{' '}
                    {protein.chainCount === 1 ? 'chain' : 'chains'} ·{' '}
                    {protein.molecularWeightKda.toFixed(1)} kDa
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleQueue(protein)}
                  aria-label={
                    isQueued
                      ? `Remove ${protein.shortName} (${protein.id}) from ZIP queue`
                      : `Add ${protein.shortName} (${protein.id}) to ZIP queue`
                  }
                  aria-pressed={isQueued}
                  className={`px-3 flex items-center justify-center border-l transition-colors rounded-r-lg cursor-pointer shrink-0 ${
                    isQueued
                      ? 'border-[#2E4618] bg-[#76B900]/12 text-[#A6E22E]'
                      : 'border-[#1A231A] text-[#697869] hover:text-[#EDF2ED] hover:bg-[#151D15]'
                  }`}
                >
                  {isQueued ? (
                    <Check className="w-4 h-4" />
                  ) : (
                    <Plus className="w-4 h-4" />
                  )}
                </button>
              </div>
            );
          })
        )}
        </div>
      )}
    </aside>
  );
};
