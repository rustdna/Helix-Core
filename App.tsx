import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { CategoriesView } from './components/CategoriesView';
import { DatabasesView } from './components/DatabasesView';
import { ProteinSidebar } from './components/ProteinSidebar';
import { ProteinViewport3D } from './components/ProteinViewport3D';
import { ZipArchiveView } from './components/ZipArchiveView';
import { CURATED_PROTEINS, filterProteins } from './data/proteinCatalog';
import type {
  ColorScheme,
  DataSourceOrigin,
  ParsedPdbStructure,
  ProteinCategory,
  ProteinEntry,
  RenderStyle,
  SequenceQueueItem,
  UniProtRecord,
} from './types/protein';
import { buildStructuredPdb } from './utils/pdbBuilder';
import { parsePdb } from './utils/pdbParser';

type ActiveTab = 'explorer' | 'databases' | 'categories' | 'archive';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('explorer');
  const [catalog, setCatalog] = useState<ProteinEntry[]>(CURATED_PROTEINS);
  const [selectedProtein, setSelectedProtein] = useState<ProteinEntry>(
    CURATED_PROTEINS[0]
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<ProteinCategory>('All');
  const [rcsbSearching, setRcsbSearching] = useState(false);

  // 3D Viewer Controls
  const [renderStyle, setRenderStyle] = useState<RenderStyle>('ribbon');
  const [colorScheme, setColorScheme] = useState<ColorScheme>('nvidia');
  const [explodeFactor, setExplodeFactor] = useState(0);
  const [autoSpin, setAutoSpin] = useState(false);

  // Parsed structure cache for instant zero-lag switching
  const structureCacheRef = useRef<
    Map<
      string,
      { parsed: ParsedPdbStructure; rawPdb: string; origin: DataSourceOrigin }
    >
  >(new Map());
  const [activeStructure, setActiveStructure] =
    useState<ParsedPdbStructure | null>(() => {
      const initial = CURATED_PROTEINS[0];
      const raw = buildStructuredPdb(initial);
      const parsed = parsePdb(raw, initial.id, initial.name);
      structureCacheRef.current.set(initial.id, {
        parsed,
        rawPdb: raw,
        origin: 'local-atlas',
      });
      return parsed;
    });
  const [sourceOrigin, setSourceOrigin] =
    useState<DataSourceOrigin>('local-atlas');
  const [loadingStructure, setLoadingStructure] = useState(false);

  // ZIP Export Queue (pre-populated with all 32 curated proteins so Download ZIP works immediately!)
  const [queuedIds, setQueuedIds] = useState<Set<string>>(
    () => new Set(CURATED_PROTEINS.map((p) => p.id))
  );
  const [queuedSequences, setQueuedSequences] = useState<SequenceQueueItem[]>(
    []
  );
  const [isBuildingZip, setIsBuildingZip] = useState(false);
  const [downloadingCategory, setDownloadingCategory] = useState<string | null>(
    null
  );
  const [zipStatusMessage, setZipStatusMessage] = useState<string | null>(null);

  const queuedSequenceIds = useMemo(
    () => new Set(queuedSequences.map((s) => s.id)),
    [queuedSequences]
  );

  const visibleProteins = useMemo(
    () => filterProteins(catalog, searchQuery, activeCategory),
    [catalog, searchQuery, activeCategory]
  );

  const queuedProteins = useMemo(() => {
    const map = new Map(catalog.map((p) => [p.id, p]));
    return Array.from(queuedIds)
      .map((id) => map.get(id))
      .filter((p): p is ProteinEntry => Boolean(p));
  }, [catalog, queuedIds]);

  // Fetch & parse selected protein from backend /api/pdb/:id (upgrades local fallback with live RCSB PDB when available)
  useEffect(() => {
    let cancelled = false;
    const protein = selectedProtein;

    const cached = structureCacheRef.current.get(protein.id);
    if (cached) {
      setActiveStructure(cached.parsed);
      setSourceOrigin(cached.origin);
      if (cached.origin === 'rcsb' || cached.origin === 'alphafold') {
        setLoadingStructure(false);
        return;
      }
    } else {
      // Render instant deterministic fallback while live RCSB/AlphaFold structure loads
      const fallbackRaw = buildStructuredPdb(protein);
      const fallbackParsed = parsePdb(fallbackRaw, protein.id, protein.name);
      setActiveStructure(fallbackParsed);
      setSourceOrigin('local-atlas');
    }

    setLoadingStructure(true);

    const pdbUrl =
      protein.uniprotId && (protein.alphafoldUrl || protein.id.startsWith('AF-'))
        ? `/api/pdb/${encodeURIComponent(protein.id)}?uniprot=${encodeURIComponent(protein.uniprotId)}`
        : `/api/pdb/${encodeURIComponent(protein.id)}`;

    fetch(pdbUrl)
      .then(async (res) => {
        if (!res.ok) throw new Error('Failed to fetch PDB');
        const headerOrigin = res.headers.get('X-PDB-Source');
        const origin: DataSourceOrigin =
          headerOrigin === 'rcsb'
            ? 'rcsb'
            : headerOrigin === 'alphafold'
              ? 'alphafold'
              : 'local-atlas';
        const text = await res.text();
        return { text, origin };
      })
      .then(({ text, origin }) => {
        if (cancelled) return;
        const parsed = parsePdb(text, protein.id, protein.name);
        structureCacheRef.current.set(protein.id, {
          parsed,
          rawPdb: text,
          origin,
        });
        setActiveStructure(parsed);
        setSourceOrigin(origin);
      })
      .catch(() => {
        // Keep fallback parsed model cleanly
      })
      .finally(() => {
        if (!cancelled) setLoadingStructure(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedProtein]);

  const handleSearchRcsb = useCallback(async () => {
    const q = searchQuery.trim();
    if (!q) return;
    setRcsbSearching(true);
    try {
      const res = await fetch(
        `/api/rcsb/search?q=${encodeURIComponent(q)}&limit=12`
      );
      if (!res.ok) return;
      const data = (await res.json()) as { results?: ProteinEntry[] };
      if (Array.isArray(data.results) && data.results.length > 0) {
        setCatalog((prev) => {
          const seen = new Set(prev.map((p) => p.id));
          const additions = data.results!.filter((r) => !seen.has(r.id));
          return additions.length > 0 ? [...prev, ...additions] : prev;
        });
      }
    } finally {
      setRcsbSearching(false);
    }
  }, [searchQuery]);

  const handleToggleQueue = useCallback((protein: ProteinEntry) => {
    setQueuedIds((prev) => {
      const next = new Set(prev);
      if (next.has(protein.id)) next.delete(protein.id);
      else next.add(protein.id);
      return next;
    });
  }, []);

  const handleQueueAllVisible = useCallback(() => {
    setQueuedIds((prev) => {
      const next = new Set(prev);
      for (const p of visibleProteins) next.add(p.id);
      return next;
    });
  }, [visibleProteins]);

  const triggerBlobDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const handleDownloadSinglePdb = useCallback(async (protein: ProteinEntry) => {
    const cached = structureCacheRef.current.get(protein.id);
    if (cached) {
      triggerBlobDownload(
        new Blob([cached.rawPdb], { type: 'text/plain;charset=utf-8' }),
        `${protein.id}_${protein.shortName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.pdb`
      );
      return;
    }
    const pdbUrl =
      protein.uniprotId && (protein.alphafoldUrl || protein.id.startsWith('AF-'))
        ? `/api/pdb/${encodeURIComponent(protein.id)}?uniprot=${encodeURIComponent(protein.uniprotId)}`
        : `/api/pdb/${encodeURIComponent(protein.id)}`;
    const res = await fetch(pdbUrl);
    const text = res.ok ? await res.text() : buildStructuredPdb(protein);
    triggerBlobDownload(
      new Blob([text], { type: 'text/plain;charset=utf-8' }),
      `${protein.id}.pdb`
    );
  }, []);

  const downloadZipForEntries = useCallback(
    async (
      entries: ProteinEntry[],
      filename: string,
      options = { includeManifest: true, includeReadme: true },
      sequencesToBundle: SequenceQueueItem[] = []
    ) => {
      if (entries.length === 0 && sequencesToBundle.length === 0) return;
      setIsBuildingZip(true);
      setZipStatusMessage(null);
      try {
        const res = await fetch('/api/archive/zip', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ids: entries.map((e) => e.id),
            entries: entries.map((e) => ({
              id: e.id,
              name: e.name,
              category: e.category,
              uniprotId: e.uniprotId,
            })),
            sequences: sequencesToBundle,
            includeManifest: options.includeManifest,
            includeReadme: options.includeReadme,
          }),
        });
        if (!res.ok) throw new Error('ZIP export failed');
        const blob = await res.blob();
        triggerBlobDownload(blob, filename);
        const seqPart =
          sequencesToBundle.length > 0
            ? ` and ${sequencesToBundle.length} FASTA sequence${sequencesToBundle.length === 1 ? '' : 's'}`
            : '';
        setZipStatusMessage(
          `Downloaded ${filename} containing ${entries.length} 3D protein .pdb models${seqPart}.`
        );
      } finally {
        setIsBuildingZip(false);
      }
    },
    []
  );

  const handleAddByPdbId = useCallback(
    async (id: string) => {
      const upper = id.toUpperCase();
      let existing = catalog.find((p) => p.id === upper);
      if (!existing) {
        existing = {
          id: upper,
          name: `RCSB Structure ${upper}`,
          shortName: `PDB ${upper}`,
          category: 'Enzymes',
          organism: 'RCSB Protein Data Bank',
          method: 'X-ray Diffraction',
          resolution: null,
          molecularWeightKda: 45.0,
          chainCount: 1,
          residueCount: 220,
          motif: 'alpha_helix_bundle',
          summary: 'Custom PDB entry queued for 3D inspection and ZIP archive.',
          functionTags: ['Custom PDB'],
          yearDeposited: 2024,
          isFromRcsbSearch: true,
        };
        setCatalog((prev) => [existing!, ...prev]);
      }
      setQueuedIds((prev) => new Set(prev).add(upper));
    },
    [catalog]
  );

  const handleToggleSequenceQueue = useCallback((seq: SequenceQueueItem) => {
    setQueuedSequences((prev) => {
      const exists = prev.some((item) => item.id === seq.id);
      if (exists) {
        return prev.filter((item) => item.id !== seq.id);
      }
      return [...prev, seq];
    });
  }, []);

  const handleInspectPdbId = useCallback(
    (pdbId: string, meta?: Partial<ProteinEntry>) => {
      const upper = pdbId.toUpperCase();
      const existing = catalog.find((p) => p.id === upper);
      if (existing) {
        const merged: ProteinEntry = {
          ...existing,
          uniprotId: meta?.uniprotId ?? existing.uniprotId,
          geneName: meta?.geneName ?? existing.geneName,
          ncbiRefSeq: meta?.ncbiRefSeq ?? existing.ncbiRefSeq,
          bindingSites: meta?.bindingSites ?? existing.bindingSites,
        };
        setCatalog((prev) => prev.map((p) => (p.id === upper ? merged : p)));
        setSelectedProtein(merged);
      } else {
        const created: ProteinEntry = {
          id: upper,
          name: meta?.name ?? `RCSB Structure ${upper}`,
          shortName: meta?.shortName ?? `PDB ${upper}`,
          category: meta?.category ?? 'Enzymes',
          organism: meta?.organism ?? 'RCSB Protein Data Bank',
          method: meta?.method ?? 'X-ray Diffraction',
          resolution: meta?.resolution ?? null,
          molecularWeightKda: meta?.molecularWeightKda ?? 42.0,
          chainCount: meta?.chainCount ?? 2,
          residueCount: meta?.residueCount ?? 240,
          motif: meta?.motif ?? 'alpha_helix_bundle',
          summary:
            meta?.summary ??
            'Loaded from cross-database lookup for interactive 3D inspection.',
          functionTags: meta?.functionTags ?? ['RCSB PDB'],
          yearDeposited: meta?.yearDeposited ?? 2024,
          uniprotId: meta?.uniprotId,
          geneName: meta?.geneName,
          ncbiRefSeq: meta?.ncbiRefSeq,
          bindingSites: meta?.bindingSites,
          isFromRcsbSearch: true,
        };
        setCatalog((prev) => [created, ...prev]);
        setSelectedProtein(created);
      }
      setActiveTab('explorer');
    },
    [catalog]
  );

  const handleInspectAlphaFold = useCallback(
    (uniprot: UniProtRecord) => {
      const afId = `AF-${uniprot.accession.toUpperCase()}`;
      const existing = catalog.find((p) => p.id === afId);
      if (existing) {
        setSelectedProtein(existing);
        setActiveTab('explorer');
        return;
      }
      const created: ProteinEntry = {
        id: afId,
        name: `${uniprot.proteinName} (AlphaFold)`,
        shortName: uniprot.geneName || uniprot.accession,
        category: 'Enzymes',
        organism: uniprot.organism,
        method: 'AlphaFold v4 Prediction',
        resolution: null,
        molecularWeightKda:
          uniprot.massKda ?? Math.round(uniprot.length * 0.11 * 10) / 10,
        chainCount: 1,
        residueCount: uniprot.length,
        motif: 'alpha_helix_bundle',
        summary: uniprot.functionSummary,
        functionTags: ['AlphaFold DB', 'UniProtKB', uniprot.geneName].filter(
          Boolean
        ),
        yearDeposited: 2024,
        uniprotId: uniprot.accession,
        geneName: uniprot.geneName,
        alphafoldUrl: `https://alphafold.ebi.ac.uk/files/AF-${uniprot.accession}-F1-model_v4.pdb`,
        isFromRcsbSearch: true,
      };
      setCatalog((prev) => [created, ...prev]);
      setSelectedProtein(created);
      setActiveTab('explorer');
    },
    [catalog]
  );

  const handleTogglePdbQueue = useCallback(
    (entry: ProteinEntry) => {
      setCatalog((prev) => {
        if (prev.some((p) => p.id === entry.id)) return prev;
        return [entry, ...prev];
      });
      handleToggleQueue(entry);
    },
    [handleToggleQueue]
  );

  return (
    <div className="flex flex-col min-h-screen lg:h-screen w-full lg:overflow-hidden bg-[#060806] text-[#EDF2ED]">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="h-14 shrink-0 flex items-center justify-between gap-1.5 sm:gap-8 px-2 sm:px-5 bg-[#080B08] border-b border-[#1B241B] sticky top-0 z-30 lg:static">
        {/* Zone 1: Single-line Brand Wordmark */}
        <a
          href="#explorer"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('explorer');
          }}
          className="font-display text-sm sm:text-lg font-bold tracking-tight text-[#EDF2ED] whitespace-nowrap shrink-0 flex items-center"
        >
          <span className="text-[#76B900]">Helix</span>
          <span>Core</span>
        </a>

        {/* Zone 2: Clean Single-Line Navigation Links */}
        <nav
          aria-label="Primary Navigation"
          className="flex items-center gap-1.5 sm:gap-6 text-[11px] sm:text-sm font-medium"
        >
          <button
            type="button"
            onClick={() => setActiveTab('explorer')}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
              activeTab === 'explorer'
                ? 'text-[#EDF2ED] border-[#76B900]'
                : 'text-[#8C9B8C] border-transparent hover:text-[#EDF2ED]'
            }`}
          >
            Explorer
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('databases')}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
              activeTab === 'databases'
                ? 'text-[#EDF2ED] border-[#76B900]'
                : 'text-[#8C9B8C] border-transparent hover:text-[#EDF2ED]'
            }`}
          >
            Databases
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('categories')}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
              activeTab === 'categories'
                ? 'text-[#EDF2ED] border-[#76B900]'
                : 'text-[#8C9B8C] border-transparent hover:text-[#EDF2ED]'
            }`}
          >
            Categories
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('archive')}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
              activeTab === 'archive'
                ? 'text-[#EDF2ED] border-[#76B900]'
                : 'text-[#8C9B8C] border-transparent hover:text-[#EDF2ED]'
            }`}
          >
            <span className="hidden sm:inline">ZIP Archive</span>
            <span className="sm:hidden">Archive</span>
          </button>
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="shrink-0">
          <button
            type="button"
            disabled={isBuildingZip}
            onClick={() => {
              if (activeTab !== 'archive') {
                setActiveTab('archive');
              } else if (
                queuedProteins.length > 0 ||
                queuedSequences.length > 0
              ) {
                downloadZipForEntries(
                  queuedProteins,
                  'helixcore-proteins-3d.zip',
                  { includeManifest: true, includeReadme: true },
                  queuedSequences
                );
              }
            }}
            className="inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-4 py-1.5 sm:py-2 rounded-lg text-[11px] sm:text-xs font-semibold bg-[#76B900] text-[#050705] hover:bg-[#8FD400] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
            <span className="hidden sm:inline">Download ZIP</span>
            <span className="sm:hidden">ZIP</span>
            <span>({queuedIds.size + queuedSequences.length})</span>
          </button>
        </div>
      </header>

      {/* Main Workspace Area */}
      {activeTab === 'explorer' && (
        <main className="flex-1 flex flex-col lg:flex-row lg:min-h-0 lg:overflow-hidden">
          <ProteinSidebar
            proteins={visibleProteins}
            selectedProteinId={selectedProtein.id}
            searchQuery={searchQuery}
            activeCategory={activeCategory}
            queuedIds={queuedIds}
            rcsbSearching={rcsbSearching}
            onSearchChange={setSearchQuery}
            onSearchRcsb={handleSearchRcsb}
            onCategoryChange={setActiveCategory}
            onSelectProtein={(p) => setSelectedProtein(p)}
            onToggleQueue={handleToggleQueue}
            onQueueAllVisible={handleQueueAllVisible}
          />
          <ProteinViewport3D
            protein={selectedProtein}
            structure={activeStructure}
            sourceOrigin={sourceOrigin}
            loading={loadingStructure}
            renderStyle={renderStyle}
            colorScheme={colorScheme}
            explodeFactor={explodeFactor}
            autoSpin={autoSpin}
            isInQueue={queuedIds.has(selectedProtein.id)}
            onRenderStyleChange={setRenderStyle}
            onColorSchemeChange={setColorScheme}
            onExplodeChange={setExplodeFactor}
            onAutoSpinChange={setAutoSpin}
            onToggleQueue={handleToggleQueue}
            onDownloadSinglePdb={handleDownloadSinglePdb}
          />
        </main>
      )}

      {activeTab === 'databases' && (
        <DatabasesView
          queuedIds={queuedIds}
          queuedSequenceIds={queuedSequenceIds}
          onInspectPdbId={handleInspectPdbId}
          onInspectAlphaFold={handleInspectAlphaFold}
          onTogglePdbQueue={handleTogglePdbQueue}
          onToggleSequenceQueue={handleToggleSequenceQueue}
        />
      )}

      {activeTab === 'categories' && (
        <CategoriesView
          proteins={catalog}
          downloadingCategory={downloadingCategory}
          onSelectCategory={(category, lead) => {
            setActiveCategory(category);
            setSelectedProtein(lead);
            setActiveTab('explorer');
          }}
          onInspectProtein={(protein) => {
            setSelectedProtein(protein);
            setActiveTab('explorer');
          }}
          onDownloadCategoryZip={async (category, items) => {
            setDownloadingCategory(category);
            try {
              await downloadZipForEntries(
                items,
                `helixcore-${category.toLowerCase()}-proteins.zip`
              );
            } finally {
              setDownloadingCategory(null);
            }
          }}
        />
      )}

      {activeTab === 'archive' && (
        <ZipArchiveView
          allKnownProteins={catalog}
          queuedProteins={queuedProteins}
          queuedSequences={queuedSequences}
          isBuildingZip={isBuildingZip}
          zipStatusMessage={zipStatusMessage}
          onAddByPdbId={handleAddByPdbId}
          onRemoveFromQueue={(id) => {
            setQueuedIds((prev) => {
              const next = new Set(prev);
              next.delete(id);
              return next;
            });
          }}
          onRemoveSequenceFromQueue={(id) => {
            setQueuedSequences((prev) => prev.filter((s) => s.id !== id));
          }}
          onQueueAllCurated={() =>
            setQueuedIds(new Set(catalog.map((p) => p.id)))
          }
          onClearQueue={() => {
            setQueuedIds(new Set());
            setQueuedSequences([]);
          }}
          onInspectProtein={(protein) => {
            setSelectedProtein(protein);
            setActiveTab('explorer');
          }}
          onDownloadZip={(opts) =>
            downloadZipForEntries(
              queuedProteins,
              'helixcore-proteins-3d.zip',
              opts,
              queuedSequences
            )
          }
        />
      )}
      {/* Global Attribution Footer */}
      <footer className="h-8 shrink-0 px-3 sm:px-5 bg-[#080B08] border-t border-[#1B241B] flex items-center justify-between gap-3 text-[11px] font-mono-tabular text-[#8C9B8C]">
        <span className="truncate">
          &copy; {new Date().getFullYear()} Mohnish Senapati
        </span>
        <a
          href="https://github.com/rustdna"
          target="_blank"
          rel="noopener noreferrer"
          className="text-[#A6E22E] hover:text-[#bdf04f] transition-colors whitespace-nowrap shrink-0"
        >
          @rustdna on GitHub
        </a>
      </footer>
    </div>
  );
}
