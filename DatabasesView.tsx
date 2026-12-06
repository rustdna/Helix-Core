import React, { useState } from 'react';
import {
  Box,
  Check,
  Copy,
  Database,
  Dna,
  FileText,
  Plus,
  Search,
} from 'lucide-react';
import type {
  DatabaseSource,
  NcbiProteinRecord,
  ProteinEntry,
  SequenceQueueItem,
  UniProtRecord,
} from '../types/protein';
import { formatFasta } from '../utils/databaseParsers';

interface DatabasesViewProps {
  queuedIds: Set<string>;
  queuedSequenceIds: Set<string>;
  onInspectPdbId: (pdbId: string, meta?: Partial<ProteinEntry>) => void;
  onInspectAlphaFold: (uniprot: UniProtRecord) => void;
  onTogglePdbQueue: (entry: ProteinEntry) => void;
  onToggleSequenceQueue: (seq: SequenceQueueItem) => void;
}

const RESOURCE_DIRECTORY = [
  {
    id: 'uniprot' as const,
    name: 'UniProtKB',
    contains:
      'Hundreds of millions of protein sequences and annotations across all life, plus curated human reference sets.',
    bestFor:
      'Looking up specific proteins, gene names, functions, and natural variants.',
    sampleQueries: ['TP53', 'BRCA1', 'HBB', 'EGFR'],
  },
  {
    id: 'ncbi' as const,
    name: 'NCBI Protein',
    contains:
      'Broad sequence records from GenBank, RefSeq, and partner databases.',
    bestFor: 'Searching sequences across species and organisms.',
    sampleQueries: ['insulin Homo sapiens', 'hemoglobin alpha', 'CRISPR Cas9', 'RuBisCO'],
  },
  {
    id: 'rcsb' as const,
    name: 'RCSB Protein Data Bank (PDB)',
    contains:
      'Experimental 3D structures of proteins and macromolecular complexes.',
    bestFor: 'Inspecting protein shapes and binding sites.',
    sampleQueries: ['hemoglobin', 'spike glycoprotein', 'ATP synthase', 'kinase'],
  },
];

export const DatabasesView: React.FC<DatabasesViewProps> = ({
  queuedIds,
  queuedSequenceIds,
  onInspectPdbId,
  onInspectAlphaFold,
  onTogglePdbQueue,
  onToggleSequenceQueue,
}) => {
  const [activeDb, setActiveDb] = useState<DatabaseSource>('uniprot');
  const [query, setQuery] = useState('TP53');
  const [loading, setLoading] = useState(false);

  const [uniprotResults, setUniprotResults] = useState<UniProtRecord[]>([]);
  const [ncbiResults, setNcbiResults] = useState<NcbiProteinRecord[]>([]);
  const [rcsbResults, setRcsbResults] = useState<ProteinEntry[]>([]);
  const [hasSearched, setHasSearched] = useState(false);

  const [expandedFasta, setExpandedFasta] = useState<Record<string, string>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const runSearch = async (targetDb: DatabaseSource, qText: string) => {
    const clean = qText.trim();
    if (!clean) return;
    setLoading(true);
    setHasSearched(true);

    try {
      if (targetDb === 'uniprot') {
        const res = await fetch(
          `/api/uniprot/search?q=${encodeURIComponent(clean)}`
        );
        if (res.ok) {
          const data = (await res.json()) as { results?: UniProtRecord[] };
          setUniprotResults(data.results ?? []);
        }
      } else if (targetDb === 'ncbi') {
        const res = await fetch(
          `/api/ncbi/search?q=${encodeURIComponent(clean)}`
        );
        if (res.ok) {
          const data = (await res.json()) as { results?: NcbiProteinRecord[] };
          setNcbiResults(data.results ?? []);
        }
      } else {
        const res = await fetch(
          `/api/rcsb/search?q=${encodeURIComponent(clean)}&limit=12`
        );
        if (res.ok) {
          const data = (await res.json()) as { results?: ProteinEntry[] };
          setRcsbResults(data.results ?? []);
        }
      }
    } finally {
      setLoading(false);
    }
  };

  const handleLoadNcbiFasta = async (record: NcbiProteinRecord) => {
    if (expandedFasta[record.accession]) {
      setExpandedFasta((prev) => {
        const next = { ...prev };
        delete next[record.accession];
        return next;
      });
      return;
    }

    const res = await fetch(
      `/api/ncbi/fasta/${encodeURIComponent(record.accession)}`
    );
    if (res.ok) {
      const text = await res.text();
      setExpandedFasta((prev) => ({ ...prev, [record.accession]: text }));
    }
  };

  const handleCopyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Clipboard blocked in headless mode
    }
  };

  return (
    <main className="smooth-scroll-panel flex-1 overflow-y-auto bg-[#060806] px-5 sm:px-6 py-8">
      <div className="max-w-6xl mx-auto space-y-8">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#1A231A] pb-6">
          <div className="max-w-2xl">
            <p className="text-xs font-mono-tabular text-[#A6E22E]">
              Integrated Biological Databases
            </p>
            <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-[#EDF2ED] text-balance">
              UniProt, NCBI Protein &amp; RCSB PDB Search
            </h1>
            <p className="mt-2 text-sm text-[#94A394] leading-relaxed">
              Query curated sequences, gene names, natural variants, RefSeq/GenBank
              records, and experimental 3D binding structures across all three
              authoritative repositories.
            </p>
          </div>
          <div className="font-mono-tabular text-xs text-[#8C9B8C]">
            UniProtKB · NCBI Entrez · RCSB PDB
          </div>
        </div>

        {/* Organized 3-Resource Reference Cards */}
        <section aria-label="Database Directory" className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {RESOURCE_DIRECTORY.map((resItem) => {
            const isActive = activeDb === resItem.id;
            return (
              <div
                key={resItem.id}
                className={`rounded-xl border p-4 flex flex-col justify-between gap-4 transition-colors ${
                  isActive
                    ? 'bg-[#0F160F] border-[#76B900]'
                    : 'bg-[#0B0F0B] border-[#1D271D]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-base font-bold text-[#EDF2ED]">
                      {resItem.name}
                    </h2>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveDb(resItem.id);
                        const sample = resItem.sampleQueries[0];
                        setQuery(sample);
                        runSearch(resItem.id, sample);
                      }}
                      className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer transition-colors ${
                        isActive
                          ? 'bg-[#76B900] text-[#050705] font-semibold'
                          : 'bg-[#131A13] border border-[#243224] text-[#A6E22E] hover:border-[#76B900]'
                      }`}
                    >
                      {isActive ? 'Selected' : 'Select'}
                    </button>
                  </div>
                  <p className="mt-2 text-xs text-[#C7D3C7] leading-relaxed">
                    <span className="text-[#8C9B8C] font-medium">Contains: </span>
                    {resItem.contains}
                  </p>
                  <p className="mt-1.5 text-xs text-[#94A394] leading-relaxed">
                    <span className="text-[#A6E22E] font-medium">Best for: </span>
                    {resItem.bestFor}
                  </p>
                </div>

                <div className="pt-2 border-t border-[#182118] flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-mono-tabular text-[#697869] mr-1">
                    Try:
                  </span>
                  {resItem.sampleQueries.map((sample) => (
                    <button
                      key={sample}
                      type="button"
                      onClick={() => {
                        setActiveDb(resItem.id);
                        setQuery(sample);
                        runSearch(resItem.id, sample);
                      }}
                      className="px-2 py-0.5 rounded bg-[#121812] border border-[#1E291E] text-[11px] font-mono-tabular text-[#94A394] hover:text-[#EDF2ED] hover:border-[#76B900] transition-colors cursor-pointer"
                    >
                      {sample}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </section>

        {/* Unified Query Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runSearch(activeDb, query);
          }}
          className="bg-[#0B0F0B] border border-[#1E291E] rounded-xl p-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-3"
        >
          <div
            role="tablist"
            aria-label="Active Database Repository"
            className="flex items-center gap-1 p-1 bg-[#121812] border border-[#1D271D] rounded-lg shrink-0"
          >
            {(
              [
                { id: 'uniprot', label: 'UniProt' },
                { id: 'ncbi', label: 'NCBI Protein' },
                { id: 'rcsb', label: 'RCSB PDB' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeDb === tab.id}
                onClick={() => setActiveDb(tab.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  activeDb === tab.id
                    ? 'bg-[#76B900] text-[#050705] font-semibold'
                    : 'text-[#94A394] hover:text-[#EDF2ED]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative flex-1">
            <Search
              aria-hidden="true"
              className="w-4 h-4 text-[#697869] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            />
            <label htmlFor="database-search-input" className="sr-only">
              Search UniProt, NCBI Protein, or RCSB PDB
            </label>
            <input
              id="database-search-input"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                activeDb === 'uniprot'
                  ? 'Search gene name (TP53), protein, function, or UniProt accession...'
                  : activeDb === 'ncbi'
                    ? 'Search RefSeq/GenBank sequences across species (e.g. insulin Homo sapiens)...'
                    : 'Search 3D experimental PDB complexes or binding sites...'
              }
              className="w-full bg-[#101510] border border-[#212D21] rounded-lg pl-9 pr-3 py-2 text-sm text-[#EDF2ED] placeholder:text-[#637263] focus:outline-none focus:border-[#76B900]"
            />
          </div>

          <button
            type="submit"
            disabled={loading || !query.trim()}
            className="inline-flex items-center justify-center gap-2 px-5 py-2 rounded-lg text-xs font-semibold bg-[#76B900] text-[#050705] hover:bg-[#8FD400] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Database className="w-3.5 h-3.5" />
            {loading ? 'Querying...' : 'Search Database'}
          </button>
        </form>

        {/* Results Area */}
        {!hasSearched ? (
          <div className="border border-[#1A231A] bg-[#0B0F0B] rounded-xl p-8 text-center space-y-3">
            <p className="text-sm font-medium text-[#EDF2ED]">
              Select a repository above or run a search query to inspect live
              records.
            </p>
            <p className="text-xs text-[#8C9B8C]">
              You can jump straight into 3D inspection from any linked PDB or
              AlphaFold entry, or add FASTA sequences and .PDB models to your
              ZIP archive.
            </p>
            <div className="pt-1">
              <button
                type="button"
                onClick={() => runSearch(activeDb, query)}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#76B900] text-[#050705] hover:bg-[#8FD400] transition-colors cursor-pointer"
              >
                Run Sample Query ({query})
              </button>
            </div>
          </div>
        ) : loading ? (
          <div className="border border-[#1A231A] bg-[#0B0F0B] rounded-xl p-8 text-center text-sm text-[#94A394]">
            Querying {activeDb.toUpperCase()} for &ldquo;{query}&rdquo;...
          </div>
        ) : (
          <div className="space-y-4">
            {/* UniProt Results */}
            {activeDb === 'uniprot' &&
              (uniprotResults.length === 0 ? (
                <div className="border border-[#1A231A] bg-[#0B0F0B] rounded-xl p-6 text-center text-sm text-[#8C9B8C]">
                  No UniProtKB entries matched &ldquo;{query}&rdquo;.
                </div>
              ) : (
                uniprotResults.map((rec) => {
                  const seqQueued = queuedSequenceIds.has(rec.accession);
                  const fastaString = formatFasta(
                    `${rec.accession}|${rec.entryName} ${rec.proteinName} [${rec.organism}]`,
                    rec.sequence || 'M'
                  );

                  return (
                    <article
                      key={rec.accession}
                      className="bg-[#0B0F0B] border border-[#1D271D] rounded-xl p-5 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs font-mono-tabular text-[#8C9B8C]">
                            <span className="font-semibold text-[#A6E22E]">
                              {rec.accession}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>Gene: {rec.geneName}</span>
                            <span aria-hidden="true">·</span>
                            <span>{rec.length.toLocaleString()} aa</span>
                            {rec.massKda !== null && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{rec.massKda} kDa</span>
                              </>
                            )}
                            <span aria-hidden="true">·</span>
                            <span>
                              {rec.reviewed ? 'Swiss-Prot Reviewed' : 'TrEMBL'}
                            </span>
                          </div>
                          <h3 className="mt-1 font-display text-lg font-bold text-[#EDF2ED]">
                            {rec.proteinName}
                          </h3>
                          <p className="text-xs text-[#8C9B8C] mt-0.5">
                            {rec.organism} · Entry {rec.entryName}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => onInspectAlphaFold(rec)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#76B900] text-[#050705] hover:bg-[#8FD400] transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <Box className="w-3.5 h-3.5" />
                            View 3D (AlphaFold)
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              onToggleSequenceQueue({
                                id: rec.accession,
                                source: 'uniprot',
                                name: rec.proteinName,
                                organism: rec.organism,
                                length: rec.length,
                                fasta: fastaString,
                              })
                            }
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                              seqQueued
                                ? 'bg-[#76B900]/15 border-[#76B900] text-[#A6E22E]'
                                : 'bg-[#111611] border-[#222E22] text-[#EDF2ED] hover:border-[#76B900]'
                            }`}
                          >
                            {seqQueued ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : (
                              <Plus className="w-3.5 h-3.5" />
                            )}
                            {seqQueued ? 'FASTA Queued' : 'Add FASTA to ZIP'}
                          </button>
                        </div>
                      </div>

                      <p className="text-xs text-[#C7D3C7] leading-relaxed">
                        {rec.functionSummary}
                      </p>

                      {/* Variants & Linked PDB Structures */}
                      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#172017]">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs text-[#8C9B8C]">
                            Linked PDB 3D Structures:
                          </span>
                          {rec.pdbIds.length === 0 ? (
                            <span className="text-xs font-mono-tabular text-[#697869]">
                              None (AlphaFold 3D available)
                            </span>
                          ) : (
                            rec.pdbIds.map((pdbId) => (
                              <button
                                key={pdbId}
                                type="button"
                                onClick={() =>
                                  onInspectPdbId(pdbId, {
                                    name: rec.proteinName,
                                    shortName: rec.geneName !== '—' ? `${rec.geneName} (${pdbId})` : pdbId,
                                    organism: rec.organism,
                                    uniprotId: rec.accession,
                                    geneName: rec.geneName,
                                  })
                                }
                                className="px-2 py-0.5 rounded bg-[#131B13] border border-[#26361D] text-xs font-mono-tabular font-semibold text-[#A6E22E] hover:border-[#76B900] cursor-pointer"
                              >
                                {pdbId}
                              </button>
                            ))
                          )}
                        </div>

                        {rec.sequence && (
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyText(rec.accession, fastaString)
                            }
                            className="inline-flex items-center gap-1.5 text-xs text-[#94A394] hover:text-[#EDF2ED] cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            {copiedId === rec.accession
                              ? 'Copied FASTA'
                              : 'Copy FASTA'}
                          </button>
                        )}
                      </div>

                      {rec.variants.length > 0 && (
                        <div className="pt-2 border-t border-[#172017] space-y-1">
                          <div className="text-[11px] font-mono-tabular text-[#8C9B8C]">
                            Annotated Natural Variants:
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            {rec.variants.map((v, i) => (
                              <div
                                key={`${v.location}-${i}`}
                                className="text-xs text-[#94A394] font-mono-tabular truncate"
                              >
                                <span className="text-[#F59E0B]">
                                  {v.location}
                                </span>{' '}
                                · {v.description}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })
              ))}

            {/* NCBI Protein Results */}
            {activeDb === 'ncbi' &&
              (ncbiResults.length === 0 ? (
                <div className="border border-[#1A231A] bg-[#0B0F0B] rounded-xl p-6 text-center text-sm text-[#8C9B8C]">
                  No NCBI Protein records matched &ldquo;{query}&rdquo;.
                </div>
              ) : (
                ncbiResults.map((rec) => {
                  const seqQueued = queuedSequenceIds.has(rec.accession);
                  const fastaText = expandedFasta[rec.accession];

                  return (
                    <article
                      key={rec.uid}
                      className="bg-[#0B0F0B] border border-[#1D271D] rounded-xl p-5 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs font-mono-tabular text-[#8C9B8C]">
                            <span className="font-semibold text-[#A6E22E]">
                              {rec.accession}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{rec.sourceDb}</span>
                            <span aria-hidden="true">·</span>
                            <span>{rec.length.toLocaleString()} aa</span>
                            {rec.updateDate && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>Updated {rec.updateDate}</span>
                              </>
                            )}
                          </div>
                          <h3 className="mt-1 font-display text-base font-bold text-[#EDF2ED]">
                            {rec.title}
                          </h3>
                          <p className="text-xs text-[#8C9B8C] mt-0.5">
                            Organism: {rec.organism} · UID {rec.uid}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {rec.pdbId && (
                            <button
                              type="button"
                              onClick={() =>
                                onInspectPdbId(rec.pdbId!, {
                                  name: rec.title,
                                  organism: rec.organism,
                                  ncbiRefSeq: rec.accession,
                                })
                              }
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#76B900] text-[#050705] hover:bg-[#8FD400] transition-colors cursor-pointer whitespace-nowrap"
                            >
                              <Box className="w-3.5 h-3.5" />
                              View 3D ({rec.pdbId})
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleLoadNcbiFasta(rec)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#121812] border border-[#222E22] text-[#EDF2ED] hover:border-[#76B900] transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <FileText className="w-3.5 h-3.5 text-[#76B900]" />
                            {fastaText ? 'Hide FASTA' : 'View FASTA'}
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              onToggleSequenceQueue({
                                id: rec.accession,
                                source: 'ncbi',
                                name: rec.title,
                                organism: rec.organism,
                                length: rec.length,
                                fasta: fastaText,
                              })
                            }
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                              seqQueued
                                ? 'bg-[#76B900]/15 border-[#76B900] text-[#A6E22E]'
                                : 'bg-[#111611] border-[#222E22] text-[#EDF2ED] hover:border-[#76B900]'
                            }`}
                          >
                            {seqQueued ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : (
                              <Plus className="w-3.5 h-3.5" />
                            )}
                            {seqQueued ? 'FASTA Queued' : 'Add FASTA to ZIP'}
                          </button>
                        </div>
                      </div>

                      {fastaText && (
                        <div className="bg-[#070A07] border border-[#192219] rounded-lg p-3 space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="inline-flex items-center gap-1.5 text-xs font-mono-tabular text-[#A6E22E]">
                              <Dna className="w-3.5 h-3.5" />
                              FASTA Sequence ({rec.accession})
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                handleCopyText(rec.accession, fastaText)
                              }
                              className="inline-flex items-center gap-1 text-xs text-[#94A394] hover:text-[#EDF2ED] cursor-pointer"
                            >
                              <Copy className="w-3 h-3" />
                              {copiedId === rec.accession ? 'Copied' : 'Copy'}
                            </button>
                          </div>
                          <pre className="smooth-scroll-panel max-h-40 overflow-auto text-[11px] font-mono-tabular text-[#C7D3C7] leading-relaxed whitespace-pre-wrap break-all">
                            {fastaText}
                          </pre>
                        </div>
                      )}
                    </article>
                  );
                })
              ))}

            {/* RCSB PDB Results */}
            {activeDb === 'rcsb' &&
              (rcsbResults.length === 0 ? (
                <div className="border border-[#1A231A] bg-[#0B0F0B] rounded-xl p-6 text-center text-sm text-[#8C9B8C]">
                  No RCSB PDB entries matched &ldquo;{query}&rdquo;.
                </div>
              ) : (
                rcsbResults.map((entry) => {
                  const isQueued = queuedIds.has(entry.id);
                  return (
                    <article
                      key={entry.id}
                      className="bg-[#0B0F0B] border border-[#1D271D] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs font-mono-tabular text-[#8C9B8C]">
                          <span className="font-semibold text-[#A6E22E]">
                            {entry.id}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{entry.category}</span>
                          <span aria-hidden="true">·</span>
                          <span>{entry.method}</span>
                          {entry.resolution !== null && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{entry.resolution.toFixed(2)} Å</span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span>{entry.chainCount} chains</span>
                        </div>
                        <h3 className="mt-1 font-display text-base font-bold text-[#EDF2ED]">
                          {entry.name}
                        </h3>
                        <p className="mt-1 text-xs text-[#94A394]">
                          {entry.summary}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => onInspectPdbId(entry.id, entry)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#76B900] text-[#050705] hover:bg-[#8FD400] transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <Box className="w-3.5 h-3.5" />
                          Inspect 3D
                        </button>

                        <button
                          type="button"
                          onClick={() => onTogglePdbQueue(entry)}
                          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                            isQueued
                              ? 'bg-[#76B900]/15 border-[#76B900] text-[#A6E22E]'
                              : 'bg-[#111611] border-[#222E22] text-[#EDF2ED] hover:border-[#76B900]'
                          }`}
                        >
                          {isQueued ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Plus className="w-3.5 h-3.5" />
                          )}
                          {isQueued ? 'Queued .PDB' : 'Add .PDB to ZIP'}
                        </button>
                      </div>
                    </article>
                  );
                })
              ))}
          </div>
        )}
      </div>
    </main>
  );
};
