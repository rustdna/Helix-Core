import React from 'react';
import { ArrowRight, Download } from 'lucide-react';
import {
  CATEGORY_DESCRIPTIONS,
  PROTEIN_CATEGORIES,
  groupProteinsByCategory,
} from '../data/proteinCatalog';
import type { ProteinCategory, ProteinEntry } from '../types/protein';

interface CategoriesViewProps {
  proteins: ProteinEntry[];
  downloadingCategory: string | null;
  onSelectCategory: (category: Exclude<ProteinCategory, 'All'>, lead: ProteinEntry) => void;
  onInspectProtein: (protein: ProteinEntry) => void;
  onDownloadCategoryZip: (
    category: Exclude<ProteinCategory, 'All'>,
    items: ProteinEntry[]
  ) => void;
}

export const CategoriesView: React.FC<CategoriesViewProps> = ({
  proteins,
  downloadingCategory,
  onSelectCategory,
  onInspectProtein,
  onDownloadCategoryZip,
}) => {
  const grouped = groupProteinsByCategory(proteins);

  return (
    <main className="smooth-scroll-panel flex-1 overflow-y-auto bg-[#060806] px-6 py-8">
      <div className="max-w-6xl mx-auto space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#1A231A] pb-6">
          <div className="max-w-2xl">
            <p className="text-xs font-mono-tabular text-[#A6E22E]">
              Macromolecular Taxonomy
            </p>
            <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-[#EDF2ED] text-balance">
              Organized Protein Families &amp; Structural Classes
            </h1>
            <p className="mt-2 text-sm text-[#94A394] leading-relaxed">
              Select any structural class to inspect its members in the 3D
              viewport, or download an entire family as a compressed ZIP archive
              of standard .pdb models.
            </p>
          </div>
          <div className="font-mono-tabular text-xs text-[#8C9B8C]">
            {PROTEIN_CATEGORIES.length} structural families · {proteins.length}{' '}
            curated entries
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {PROTEIN_CATEGORIES.map((category, idx) => {
            const items = grouped[category] ?? [];
            const lead = items[0];
            const isDownloading = downloadingCategory === category;

            return (
              <section
                key={category}
                className="bg-[#0C100C] border border-[#1D271D] rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-mono-tabular text-xs text-[#8C9B8C]">
                      0{idx + 1}. Structural Family · {items.length} models
                    </span>
                    <button
                      type="button"
                      disabled={items.length === 0 || isDownloading}
                      onClick={() => onDownloadCategoryZip(category, items)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[#131A13] border border-[#243224] text-[#A6E22E] hover:border-[#76B900] disabled:opacity-45 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      {isDownloading ? 'Packing ZIP...' : 'Download .ZIP'}
                    </button>
                  </div>

                  <h2 className="mt-2 font-display text-xl font-bold text-[#EDF2ED]">
                    {category}
                  </h2>
                  <p className="mt-1 text-sm text-[#94A394]">
                    {CATEGORY_DESCRIPTIONS[category]}
                  </p>

                  {/* Member Quick Links */}
                  <div className="mt-4 divide-y divide-[#172017] border-t border-b border-[#172017]">
                    {items.slice(0, 4).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => onInspectProtein(item)}
                        className="w-full py-2 flex items-center justify-between gap-3 text-left hover:bg-[#121912] px-2 -mx-2 rounded transition-colors cursor-pointer"
                      >
                        <div className="min-w-0 flex items-center gap-2.5">
                          <span className="font-mono-tabular text-xs font-semibold text-[#76B900] shrink-0">
                            {item.id}
                          </span>
                          <span className="text-sm text-[#EDF2ED] truncate">
                            {item.shortName}
                          </span>
                        </div>
                        <span className="font-mono-tabular text-xs text-[#697869] shrink-0">
                          {item.molecularWeightKda.toFixed(0)} kDa
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {lead && (
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-xs text-[#8C9B8C]">
                      Lead structure: {lead.shortName} ({lead.id})
                    </span>
                    <button
                      type="button"
                      onClick={() => onSelectCategory(category, lead)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#A6E22E] hover:text-[#bdf04f] cursor-pointer whitespace-nowrap"
                    >
                      Open in 3D
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      </div>
    </main>
  );
};
