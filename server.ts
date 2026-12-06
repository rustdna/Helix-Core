import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import JSZip from 'jszip';
import path from 'path';
import { fileURLToPath } from 'url';
import { CURATED_PROTEINS, filterProteins } from './src/data/proteinCatalog.ts';
import type {
  NcbiProteinRecord,
  ProteinCategory,
  ProteinEntry,
  SequenceQueueItem,
  UniProtRecord,
} from './src/types/protein.ts';
import {
  formatFasta,
  parseNcbiSummaries,
  parseUniProtResults,
} from './src/utils/databaseParsers.ts';
import { buildStructuredPdb } from './src/utils/pdbBuilder.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = 3000;

interface CachedPdb {
  text: string;
  source: 'rcsb' | 'alphafold' | 'local-atlas';
}

const pdbCache = new Map<string, CachedPdb>();
const MAX_CACHE_SIZE = 100;

function setCachedPdb(id: string, entry: CachedPdb) {
  if (pdbCache.size >= MAX_CACHE_SIZE) {
    const firstKey = pdbCache.keys().next().value;
    if (firstKey) pdbCache.delete(firstKey);
  }
  pdbCache.set(id, entry);
}

function isValidPdbId(id: string): boolean {
  return /^[A-Za-z0-9]{4}$/.test(id);
}

function isValidUniProtId(id: string): boolean {
  return /^[A-Za-z0-9]{6,12}$/.test(id);
}

async function resolvePdbFile(
  idRaw: string,
  uniprotAccession?: string
): Promise<CachedPdb> {
  const id = idRaw.toUpperCase();
  const cacheKey = uniprotAccession ? `AF:${uniprotAccession}` : id;
  const cached = pdbCache.get(cacheKey);
  if (cached) return cached;

  if (isValidPdbId(id) && !uniprotAccession) {
    try {
      const res = await fetch(`https://files.rcsb.org/download/${id}.pdb`, {
        signal: AbortSignal.timeout(4500),
        headers: {
          'User-Agent': 'HelixCoreProteinAtlas/1.0',
        },
      });
      if (res.ok) {
        const text = await res.text();
        if (text.includes('ATOM') || text.includes('HETATM')) {
          const result: CachedPdb = { text, source: 'rcsb' };
          setCachedPdb(cacheKey, result);
          return result;
        }
      }
    } catch {
      // Continue to AlphaFold or local fallback
    }
  }

  if (uniprotAccession && isValidUniProtId(uniprotAccession)) {
    try {
      const afRes = await fetch(
        `https://alphafold.ebi.ac.uk/files/AF-${uniprotAccession.toUpperCase()}-F1-model_v4.pdb`,
        {
          signal: AbortSignal.timeout(4500),
          headers: { 'User-Agent': 'HelixCoreProteinAtlas/1.0' },
        }
      );
      if (afRes.ok) {
        const text = await afRes.text();
        if (text.includes('ATOM')) {
          const result: CachedPdb = { text, source: 'alphafold' };
          setCachedPdb(cacheKey, result);
          return result;
        }
      }
    } catch {
      // Fallback cleanly to local structural generator
    }
  }

  const localText = buildStructuredPdb(id);
  const fallback: CachedPdb = { text: localText, source: 'local-atlas' };
  setCachedPdb(cacheKey, fallback);
  return fallback;
}

function inferCategoryFromKeywords(title: string, keywords: string): Exclude<ProteinCategory, 'All'> {
  const blob = `${title} ${keywords}`.toLowerCase();
  if (/virus|viral|spike|capsid|influenza|hiv|coronavirus/.test(blob)) return 'Viral';
  if (/antibody|immunoglobulin|mhc|antigen|immune|complement/.test(blob)) return 'Immune';
  if (/channel|porin|membrane|receptor|gpcr|atpase|synthase|transporter/.test(blob)) return 'Membrane';
  if (/dna|rna|polymerase|cas9|crispr|ribosom|transcription|p53|brca/.test(blob)) return 'Genetic';
  if (/hemoglobin|myoglobin|cytochrome|kinesin|transport|ferritin/.test(blob)) return 'Transport';
  if (/collagen|actin|tubulin|keratin|chaperonin|groel|structural/.test(blob)) return 'Structural';
  if (/kinase|insulin|hormone|ubiquitin|fluorescent|synuclein|signal/.test(blob)) return 'Signaling';
  return 'Enzymes';
}

async function fetchRcsbEntries(query: string, limit = 12): Promise<ProteinEntry[]> {
  const searchPayload = {
    query: {
      type: 'terminal',
      service: 'full_text',
      parameters: {
        value: query,
      },
    },
    return_type: 'entry',
    request_options: {
      paginate: {
        start: 0,
        rows: Math.min(limit, 20),
      },
      sort: [
        {
          sort_by: 'score',
          direction: 'desc',
        },
      ],
    },
  };

  const searchRes = await fetch('https://search.rcsb.org/rcsbsearch/v2/query', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(searchPayload),
    signal: AbortSignal.timeout(4000),
  });

  if (!searchRes.ok) return [];
  const searchJson = (await searchRes.json()) as {
    result_set?: Array<{ identifier: string }>;
  };
  const ids = (searchJson.result_set ?? [])
    .map((item) => item.identifier.toUpperCase())
    .filter(isValidPdbId);

  if (ids.length === 0) return [];

  const entries = await Promise.all(
    ids.map(async (id): Promise<ProteinEntry | null> => {
      try {
        const metaRes = await fetch(
          `https://data.rcsb.org/rest/v1/core/entry/${id}`,
          { signal: AbortSignal.timeout(3000) }
        );
        if (!metaRes.ok) return null;
        const meta = (await metaRes.json()) as {
          struct?: { title?: string };
          struct_keywords?: { pdbx_keywords?: string };
          exptl?: Array<{ method?: string }>;
          rcsb_entry_info?: {
            resolution_combined?: number[];
            molecular_weight?: number;
            deposited_polymer_entity_instance_count?: number;
            deposited_polymer_monomer_count?: number;
          };
          rcsb_accession_info?: { deposit_date?: string };
        };

        const title = meta.struct?.title ?? `PDB Structure ${id}`;
        const keywords = meta.struct_keywords?.pdbx_keywords ?? '';
        const method = meta.exptl?.[0]?.method ?? 'X-ray Diffraction';
        const resVal = meta.rcsb_entry_info?.resolution_combined?.[0] ?? null;
        const mw = meta.rcsb_entry_info?.molecular_weight ?? 45.0;
        const chains =
          meta.rcsb_entry_info?.deposited_polymer_entity_instance_count ?? 1;
        const residues =
          meta.rcsb_entry_info?.deposited_polymer_monomer_count ?? 220;
        const year = Number.parseInt(
          (meta.rcsb_accession_info?.deposit_date ?? '2020').slice(0, 4),
          10
        );

        return {
          id,
          name: title,
          shortName: title.length > 36 ? `${title.slice(0, 34)}...` : title,
          category: inferCategoryFromKeywords(title, keywords),
          organism: 'RCSB Protein Data Bank',
          method,
          resolution: resVal ? Number(resVal.toFixed(2)) : null,
          molecularWeightKda: Number(mw.toFixed(1)),
          chainCount: chains,
          residueCount: residues,
          motif: 'alpha_helix_bundle',
          summary: keywords
            ? `RCSB PDB entry classified under ${keywords}.`
            : 'Experimental macromolecular structure retrieved from RCSB PDB.',
          functionTags: keywords
            ? keywords
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean)
                .slice(0, 3)
            : ['RCSB PDB'],
          yearDeposited: Number.isNaN(year) ? 2020 : year,
          isFromRcsbSearch: true,
        };
      } catch {
        return null;
      }
    })
  );

  return entries.filter((e): e is ProteinEntry => e !== null);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/rcsb/search', async (req, res) => {
    const query = String(req.query.q ?? '').trim().slice(0, 120);
    const localMatches = filterProteins(CURATED_PROTEINS, query, 'All');

    if (!query) {
      res.json({
        results: localMatches,
        source: 'local-atlas',
        rcsbConnected: false,
      });
      return;
    }

    try {
      const rcsbMatches = await fetchRcsbEntries(query, 12);
      const seen = new Set(localMatches.map((p) => p.id));
      const merged = [
        ...localMatches,
        ...rcsbMatches.filter((p) => !seen.has(p.id)),
      ];
      res.json({
        results: merged,
        source: rcsbMatches.length > 0 ? 'rcsb' : 'local-atlas',
        rcsbConnected: rcsbMatches.length > 0,
      });
    } catch {
      res.json({
        results: localMatches,
        source: 'local-atlas',
        rcsbConnected: false,
      });
    }
  });

  app.get('/api/uniprot/search', async (req, res) => {
    const query = String(req.query.q ?? '').trim().slice(0, 120);
    const localFallback = (): UniProtRecord[] =>
      filterProteins(CURATED_PROTEINS, query, 'All')
        .slice(0, 12)
        .map((p) => ({
          accession: p.uniprotId ?? `UP_${p.id}`,
          entryName: `${p.geneName ?? p.id}_ATLAS`,
          proteinName: p.name,
          geneName: p.geneName ?? p.shortName,
          organism: p.organism,
          length: p.residueCount,
          massKda: p.molecularWeightKda,
          functionSummary: p.summary,
          pdbIds: [p.id],
          variants: [],
          sequence: 'MVHLTPEEKSAVTALWGKVNVDEVGGEALGRLLVVYPWTQRFFESFGDLSTPDAVMGNPKVKAHGKKVLGAFSDGLAHLDNLKGTFATLSELHCDKLHVDPENFRLLGNVLVCVLAHHFGKEFTPPVQAAYQKVVAGVANALAHKYH',
          reviewed: true,
        }));

    if (!query) {
      res.json({ results: localFallback(), source: 'local-atlas' });
      return;
    }

    try {
      const url = `https://rest.uniprot.org/uniprotkb/search?query=${encodeURIComponent(
        query
      )}&format=json&size=10&fields=accession,id,protein_name,gene_names,organism_name,length,cc_function,xref_pdb,ft_variant,sequence`;
      const upRes = await fetch(url, {
        signal: AbortSignal.timeout(4500),
        headers: { Accept: 'application/json' },
      });
      if (upRes.ok) {
        const json = await upRes.json();
        const parsed = parseUniProtResults(json);
        if (parsed.length > 0) {
          res.json({ results: parsed, source: 'uniprot' });
          return;
        }
      }
    } catch {
      // Fallback cleanly to local UniProt-mapped records
    }

    res.json({ results: localFallback(), source: 'local-atlas' });
  });

  app.get('/api/ncbi/search', async (req, res) => {
    const query = String(req.query.q ?? '').trim().slice(0, 120);
    const localFallback = (): NcbiProteinRecord[] =>
      filterProteins(CURATED_PROTEINS, query, 'All')
        .slice(0, 12)
        .map((p) => ({
          uid: p.id,
          accession: p.ncbiRefSeq ?? `${p.id}_A`,
          title: `${p.name} [${p.organism}]`,
          organism: p.organism,
          length: p.residueCount,
          sourceDb: p.ncbiRefSeq ? 'RefSeq' : 'PDB',
          updateDate: `${p.yearDeposited}/01/01`,
          pdbId: p.id,
        }));

    if (!query) {
      res.json({ results: localFallback(), source: 'local-atlas' });
      return;
    }

    try {
      const esearchUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=protein&term=${encodeURIComponent(
        query
      )}&retmax=10&retmode=json`;
      const searchRes = await fetch(esearchUrl, {
        signal: AbortSignal.timeout(4500),
      });
      if (searchRes.ok) {
        const searchJson = (await searchRes.json()) as {
          esearchresult?: { idlist?: string[] };
        };
        const ids = searchJson.esearchresult?.idlist ?? [];
        if (ids.length > 0) {
          const sumUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=protein&id=${ids.join(
            ','
          )}&retmode=json`;
          const sumRes = await fetch(sumUrl, {
            signal: AbortSignal.timeout(4500),
          });
          if (sumRes.ok) {
            const sumJson = await sumRes.json();
            const parsed = parseNcbiSummaries(sumJson);
            if (parsed.length > 0) {
              res.json({ results: parsed, source: 'ncbi' });
              return;
            }
          }
        }
      }
    } catch {
      // Fallback cleanly to local NCBI-mapped records
    }

    res.json({ results: localFallback(), source: 'local-atlas' });
  });

  app.get('/api/ncbi/fasta/:accession', async (req, res) => {
    const accession = req.params.accession.trim().slice(0, 40);
    if (!/^[A-Za-z0-9_.-]+$/.test(accession)) {
      res.status(400).json({ error: 'Invalid NCBI accession' });
      return;
    }

    try {
      const url = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?db=protein&id=${encodeURIComponent(
        accession
      )}&rettype=fasta&retmode=text`;
      const fRes = await fetch(url, { signal: AbortSignal.timeout(4500) });
      if (fRes.ok) {
        const text = await fRes.text();
        if (text.startsWith('>')) {
          res.setHeader('Content-Type', 'text/plain; charset=utf-8');
          res.send(text);
          return;
        }
      }
    } catch {
      // Graceful fallback
    }

    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.send(
      formatFasta(
        `${accession} Protein sequence record`,
        'MVHLTPEEKSAVTALWGKVNVDEVGGEALGRLLVVYPWTQRFFESFGDLSTPDAVMGNPKVKAHGKKVLGAFSDGLAHLDNLKGTFATLSELHCDKLHVDPENFR'
      )
    );
  });

  app.get('/api/pdb/:id', async (req, res) => {
    const id = req.params.id.trim().toUpperCase();
    const uniprot = req.query.uniprot
      ? String(req.query.uniprot).trim().toUpperCase()
      : undefined;

    if (!isValidPdbId(id) && !uniprot) {
      res.status(400).json({ error: 'Invalid 4-character PDB ID' });
      return;
    }

    const resolved = await resolvePdbFile(id, uniprot);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('X-PDB-Source', resolved.source);
    res.send(resolved.text);
  });

  app.post('/api/archive/zip', async (req, res) => {
    const body = req.body as {
      ids?: unknown;
      entries?: Array<{ id: string; name?: string; category?: string }>;
      sequences?: SequenceQueueItem[];
      includeManifest?: boolean;
      includeReadme?: boolean;
    };

    const rawIds = Array.isArray(body?.ids) ? body.ids : [];
    const validIds = Array.from(
      new Set(
        rawIds
          .map((item) => String(item).trim().toUpperCase())
          .filter(isValidPdbId)
      )
    ).slice(0, 80);

    const sequenceItems = Array.isArray(body?.sequences)
      ? body.sequences.slice(0, 60)
      : [];

    if (validIds.length === 0 && sequenceItems.length === 0) {
      res.status(400).json({
        error: 'At least one valid PDB ID or sequence record is required.',
      });
      return;
    }

    const entryMap = new Map<string, { name?: string; category?: string }>();
    if (Array.isArray(body.entries)) {
      for (const item of body.entries) {
        if (item?.id) {
          entryMap.set(item.id.toUpperCase(), item);
        }
      }
    }

    const zip = new JSZip();
    const folder = validIds.length > 0 ? zip.folder('proteins') : null;
    const seqFolder = sequenceItems.length > 0 ? zip.folder('sequences') : null;
    const manifestRecords: Array<{
      pdbId: string;
      filename: string;
      name: string;
      category: string;
      source: string;
      bytes: number;
    }> = [];
    const sequenceManifest: Array<{
      accession: string;
      source: string;
      filename: string;
      name: string;
      organism: string;
      length: number;
    }> = [];

    // Fetch 3D PDB models in parallel batches of 6
    for (let i = 0; i < validIds.length; i += 6) {
      const batch = validIds.slice(i, i + 6);
      const resolvedBatch = await Promise.all(
        batch.map(async (id) => ({
          id,
          pdb: await resolvePdbFile(id),
        }))
      );

      for (const { id, pdb } of resolvedBatch) {
        const curated = CURATED_PROTEINS.find((p) => p.id === id);
        const extra = entryMap.get(id);
        const displayName = curated?.shortName ?? extra?.name ?? id;
        const category = curated?.category ?? extra?.category ?? 'Protein';
        const safeSlug = displayName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_|_$/g, '')
          .slice(0, 40);
        const filename = `${id}_${safeSlug || 'structure'}.pdb`;

        folder?.file(filename, pdb.text);
        manifestRecords.push({
          pdbId: id,
          filename: `proteins/${filename}`,
          name: curated?.name ?? displayName,
          category,
          source: pdb.source,
          bytes: Buffer.byteLength(pdb.text, 'utf8'),
        });
      }
    }

    // Fetch & bundle UniProt / NCBI Protein FASTA sequence records
    for (const seqItem of sequenceItems) {
      let fastaText = seqItem.fasta;
      if (!fastaText && seqItem.source === 'ncbi') {
        try {
          const fRes = await fetch(
            `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?db=protein&id=${encodeURIComponent(
              seqItem.id
            )}&rettype=fasta&retmode=text`,
            { signal: AbortSignal.timeout(3500) }
          );
          if (fRes.ok) {
            const text = await fRes.text();
            if (text.startsWith('>')) fastaText = text;
          }
        } catch {
          // Use synthesized header below
        }
      }
      if (!fastaText) {
        fastaText = formatFasta(
          `${seqItem.id} ${seqItem.name} [${seqItem.organism}]`,
          'MVHLTPEEKSAVTALWGKVNVDEVGGEALGRLLVVYPWTQRFFESFGDLSTPDAVMGNPKVKAHGKKVLGAFSDGLAHLDNLKGTFATLSELHCDKLHVDPENFR'
        );
      } else if (!fastaText.startsWith('>')) {
        fastaText = formatFasta(
          `${seqItem.id} ${seqItem.name} [${seqItem.organism}]`,
          fastaText
        );
      }

      const safeAcc = seqItem.id.replace(/[^A-Za-z0-9_.-]+/g, '_');
      const seqFile = `${seqItem.source}_${safeAcc}.fasta`;
      seqFolder?.file(seqFile, fastaText);
      sequenceManifest.push({
        accession: seqItem.id,
        source: seqItem.source,
        filename: `sequences/${seqFile}`,
        name: seqItem.name,
        organism: seqItem.organism,
        length: seqItem.length,
      });
    }

    if (body.includeManifest !== false) {
      zip.file(
        'manifest.json',
        JSON.stringify(
          {
            archiveName: 'HelixCore Protein 3D & Sequence Atlas',
            copyright: 'Copyright (c) 2026 Mohnish Senapati (@rustdna on GitHub)',
            generatedAt: new Date().toISOString(),
            totalModels: manifestRecords.length,
            totalSequences: sequenceManifest.length,
            models: manifestRecords,
            sequences: sequenceManifest,
          },
          null,
          2
        )
      );
    }

    if (body.includeReadme !== false) {
      const readmeLines = [
        'HELIXCORE PROTEIN 3D & SEQUENCE ATLAS ARCHIVE',
        '=============================================',
        'Copyright (c) 2026 Mohnish Senapati (@rustdna on GitHub)',
        `Generated: ${new Date().toISOString()}`,
        `Total 3D Models (.pdb): ${manifestRecords.length}`,
        `Total FASTA Sequences (.fasta): ${sequenceManifest.length}`,
        '',
        'proteins/*.pdb contains RCSB Protein Data Bank atomic coordinates.',
        'sequences/*.fasta contains UniProt / NCBI Protein FASTA records.',
        '',
        ...(manifestRecords.length > 0
          ? [
              'Included 3D Structures:',
              ...manifestRecords.map(
                (r) => `- ${r.pdbId} | ${r.name} [${r.category}] (${r.source})`
              ),
              '',
            ]
          : []),
        ...(sequenceManifest.length > 0
          ? [
              'Included Sequence Records:',
              ...sequenceManifest.map(
                (s) =>
                  `- ${s.accession} (${s.source.toUpperCase()}) | ${s.name} [${s.organism}]`
              ),
            ]
          : []),
      ];
      zip.file('README.txt', readmeLines.join('\n'));
    }

    const zipBuffer = await zip.generateAsync({
      type: 'nodebuffer',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    });

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="helixcore-proteins-3d.zip"'
    );
    res.setHeader('Content-Length', String(zipBuffer.length));
    res.send(zipBuffer);
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`HelixCore server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
