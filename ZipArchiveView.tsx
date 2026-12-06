import React, { useState } from 'react';
import {
  Check,
  Download,
  Dna,
  FileArchive,
  Plus,
  Trash2,
} from 'lucide-react';
import type { ProteinEntry, SequenceQueueItem } from '../types/protein';

interface ZipArchiveViewProps {
  allKnownProteins: ProteinEntry[];
  queuedProteins: ProteinEntry[];
  queuedSequences: SequenceQueueItem[];
  isBuildingZip: boolean;
  zipStatusMessage: string | null;
  onAddByPdbId: (id: string) => Promise<void>;
  onRemoveFromQueue: (id: string) => void;
  onRemoveSequenceFromQueue: (id: string) => void;
  onQueueAllCurated: () => void;
  onClearQueue: () => void;
  onInspectProtein: (protein: ProteinEntry) => void;
  onDownloadZip: (options: {
    includeManifest: boolean;
    includeReadme: boolean;
  }) => Promise<void>;
}

export const ZipArchiveView: React.FC<ZipArchiveViewProps> = ({
  allKnownProteins,
  queuedProteins,
  queuedSequences,
  isBuildingZip,
  zipStatusMessage,
  onAddByPdbId,
  onRemoveFromQueue,
  onRemoveSequenceFromQueue,
  onQueueAllCurated,
  onClearQueue,
  onInspectProtein,
  onDownloadZip,
}) => {
  const [customPdbInput, setCustomPdbInput] = useState('');
  const [customError, setCustomError] = useState<string | null>(null);
  const [addingCustom, setAddingCustom] = useState(false);
  const [includeManifest, setIncludeManifest] = useState(true);
  const [includeReadme, setIncludeReadme] = useState(true);

  const totalItems = queuedProteins.length + queuedSequences.length;

  const handleAddCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = customPdbInput.trim().toUpperCase();
    if (!/^[A-Z0-9]{4}$/.test(cleaned)) {
      setCustomError(
        'Enter a valid 4-character PDB ID (e.g. 2PTC, 1CRN, 7BV2).'
      );
      return;
    }
    setCustomError(null);
    setAddingCustom(true);
    try {
      await onAddByPdbId(cleaned);
      setCustomPdbInput('');
    } finally {
      setAddingCustom(false);
    }
  };

  return (
    <main className="smooth-scroll-panel flex-1 overflow-y-auto bg-[#060806] px-6 py-8">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#1A231A] pb-6">
          <div className="max-w-2xl">
            <p className="text-xs font-mono-tabular text-[#A6E22E]">
              Batch 3D Model &amp; Sequence Export
            </p>
            <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-[#EDF2ED] text-balance">
              Protein 3D &amp; FASTA ZIP Archive Builder
            </h1>
            <p className="mt-2 text-sm text-[#94A394] leading-relaxed">
              Package RCSB PDB 3D coordinate models (.pdb) alongside UniProt and
              NCBI Protein FASTA sequences (.fasta) into a single compressed ZIP
              archive.
            </p>
          </div>

          <button
            type="button"
            disabled={totalItems === 0 || isBuildingZip}
            onClick={() => onDownloadZip({ includeManifest, includeReadme })}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-lg text-sm font-semibold bg-[#76B900] text-[#050705] hover:bg-[#8FD400] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            {isBuildingZip
              ? 'Generating ZIP...'
              : `Download ZIP (${queuedProteins.length} PDB · ${queuedSequences.length} FASTA)`}
          </button>
        </div>

        {zipStatusMessage && (
          <div
            role="status"
            className="flex items-center gap-2.5 px-4 py-3 rounded-lg bg-[#111A0E] border border-[#3D601A] text-sm text-[#A6E22E]"
          >
            <Check className="w-4 h-4 shrink-0" />
            <span>{zipStatusMessage}</span>
          </div>
        )}

        {/* Controls Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Left: Quick Actions & Add Any PDB ID */}
          <div className="bg-[#0C100C] border border-[#1D271D] rounded-xl p-5 space-y-5">
            <div>
              <h2 className="font-display text-base font-semibold text-[#EDF2ED]">
                Quick Archive Presets
              </h2>
              <p className="mt-1 text-xs text-[#8C9B8C]">
                Bundle the full curated 3D atlas or customize your queue.
              </p>
              <div className="mt-3 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={onQueueAllCurated}
                  className="w-full px-3.5 py-2.5 rounded-lg text-xs font-semibold bg-[#131B13] border border-[#2C3F19] text-[#A6E22E] hover:border-[#76B900] transition-colors text-left cursor-pointer"
                >
                  Select All {allKnownProteins.length} Curated Flagship Models
                </button>
                <button
                  type="button"
                  onClick={onClearQueue}
                  disabled={totalItems === 0}
                  className="w-full px-3.5 py-2 rounded-lg text-xs font-medium bg-[#101410] border border-[#1E261E] text-[#94A394] hover:text-[#EDF2ED] disabled:opacity-40 transition-colors text-left cursor-pointer"
                >
                  Clear Export Queue
                </button>
              </div>
            </div>

            <div className="pt-4 border-t border-[#182118]">
              <h2 className="font-display text-base font-semibold text-[#EDF2ED]">
                Add Any RCSB PDB ID
              </h2>
              <p className="mt-1 text-xs text-[#8C9B8C]">
                Include any 4-character PDB code from the global Protein Data
                Bank.
              </p>
              <form onSubmit={handleAddCustom} className="mt-3 space-y-2">
                <div className="flex items-center gap-2">
                  <label htmlFor="custom-pdb-id-input" className="sr-only">
                    4-character PDB ID
                  </label>
                  <input
                    id="custom-pdb-id-input"
                    type="text"
                    maxLength={4}
                    value={customPdbInput}
                    onChange={(e) => {
                      setCustomPdbInput(e.target.value.toUpperCase());
                      if (customError) setCustomError(null);
                    }}
                    placeholder="e.g. 2PTC"
                    className="flex-1 bg-[#101510] border border-[#212D21] rounded-lg px-3 py-2 text-sm font-mono-tabular uppercase text-[#EDF2ED] placeholder:text-[#637263] focus:outline-none focus:border-[#76B900]"
                  />
                  <button
                    type="submit"
                    disabled={addingCustom}
                    className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#76B900] text-[#050705] hover:bg-[#8FD400] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add
                  </button>
                </div>
                {customError && (
                  <p className="text-xs text-[#F59E0B]">{customError}</p>
                )}
              </form>
            </div>

            <div className="pt-4 border-t border-[#182118] space-y-2.5">
              <h2 className="font-display text-base font-semibold text-[#EDF2ED]">
                Archive Package Options
              </h2>
              <label className="flex items-center gap-2.5 text-xs text-[#C7D3C7] cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeManifest}
                  onChange={(e) => setIncludeManifest(e.target.checked)}
                  className="accent-[#76B900] w-4 h-4 rounded cursor-pointer"
                />
                <span>Include manifest.json metadata index</span>
              </label>
              <label className="flex items-center gap-2.5 text-xs text-[#C7D3C7] cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeReadme}
                  onChange={(e) => setIncludeReadme(e.target.checked)}
                  className="accent-[#76B900] w-4 h-4 rounded cursor-pointer"
                />
                <span>Include README.txt structure directory</span>
              </label>
            </div>
          </div>

          {/* Right: Queued Models & Sequences */}
          <div className="lg:col-span-2 space-y-4">
            <div className="bg-[#0C100C] border border-[#1D271D] rounded-xl flex flex-col overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#182118] flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <FileArchive className="w-4 h-4 text-[#76B900]" />
                  <h2 className="font-display text-base font-semibold text-[#EDF2ED]">
                    Queued 3D Models ({queuedProteins.length})
                  </h2>
                </div>
                <span className="font-mono-tabular text-xs text-[#8C9B8C]">
                  proteins/*.pdb
                </span>
              </div>

              {queuedProteins.length === 0 ? (
                <div className="p-8 text-center space-y-2">
                  <p className="text-sm font-medium text-[#EDF2ED]">
                    No 3D .PDB models queued.
                  </p>
                  <p className="text-xs text-[#8C9B8C]">
                    Click &ldquo;Select All {allKnownProteins.length} Curated
                    Flagship Models&rdquo; or add structures from Explorer /
                    Databases.
                  </p>
                </div>
              ) : (
                <div className="smooth-scroll-panel max-h-[340px] overflow-y-auto divide-y divide-[#161E16]">
                  {queuedProteins.map((item) => (
                    <div
                      key={item.id}
                      className="px-5 py-3 flex items-center justify-between gap-4 hover:bg-[#111711] transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => onInspectProtein(item)}
                        className="min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-2 text-xs font-mono-tabular text-[#8C9B8C]">
                          <span className="font-semibold text-[#A6E22E]">
                            {item.id}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{item.category}</span>
                          <span aria-hidden="true">·</span>
                          <span>{item.molecularWeightKda.toFixed(1)} kDa</span>
                        </div>
                        <div className="mt-0.5 text-sm font-medium text-[#EDF2ED] truncate">
                          {item.name}
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => onRemoveFromQueue(item.id)}
                        aria-label={`Remove ${item.shortName} (${item.id}) from archive`}
                        className="p-2 rounded-md text-[#697869] hover:text-[#EF4444] hover:bg-[#1A1313] transition-colors cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {queuedSequences.length > 0 && (
              <div className="bg-[#0C100C] border border-[#1D271D] rounded-xl flex flex-col overflow-hidden">
                <div className="px-5 py-3.5 border-b border-[#182118] flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Dna className="w-4 h-4 text-[#76B900]" />
                    <h2 className="font-display text-base font-semibold text-[#EDF2ED]">
                      Queued FASTA Sequences ({queuedSequences.length})
                    </h2>
                  </div>
                  <span className="font-mono-tabular text-xs text-[#8C9B8C]">
                    sequences/*.fasta
                  </span>
                </div>
                <div className="smooth-scroll-panel max-h-[240px] overflow-y-auto divide-y divide-[#161E16]">
                  {queuedSequences.map((seq) => (
                    <div
                      key={seq.id}
                      className="px-5 py-3 flex items-center justify-between gap-4"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 text-xs font-mono-tabular text-[#8C9B8C]">
                          <span className="font-semibold text-[#A6E22E]">
                            {seq.id}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{seq.source.toUpperCase()}</span>
                          <span aria-hidden="true">·</span>
                          <span>{seq.length} aa</span>
                        </div>
                        <div className="mt-0.5 text-sm font-medium text-[#EDF2ED] truncate">
                          {seq.name}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onRemoveSequenceFromQueue(seq.id)}
                        aria-label={`Remove sequence ${seq.id} from archive`}
                        className="p-2 rounded-md text-[#697869] hover:text-[#EF4444] hover:bg-[#1A1313] transition-colors cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </main>
  );
};
