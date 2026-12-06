import type {
  NcbiProteinRecord,
  UniProtRecord,
  UniProtVariant,
} from '../types/protein';

interface RawUniProtEntry {
  primaryAccession?: string;
  uniProtkbId?: string;
  entryType?: string;
  organism?: { scientificName?: string };
  proteinDescription?: {
    recommendedName?: { fullName?: { value?: string } };
    submissionNames?: Array<{ fullName?: { value?: string } }>;
  };
  genes?: Array<{ geneName?: { value?: string } }>;
  sequence?: { value?: string; length?: number; molWeight?: number };
  comments?: Array<{
    commentType?: string;
    texts?: Array<{ value?: string }>;
  }>;
  features?: Array<{
    type?: string;
    location?: { start?: { value?: number }; end?: { value?: number } };
    description?: string;
  }>;
  uniProtKBCrossReferences?: Array<{
    database?: string;
    id?: string;
  }>;
}

export function formatFasta(
  header: string,
  sequence: string,
  lineWidth = 70
): string {
  const cleanSeq = sequence.replace(/\s+/g, '').toUpperCase();
  const lines: string[] = [`>${header}`];
  for (let i = 0; i < cleanSeq.length; i += lineWidth) {
    lines.push(cleanSeq.slice(i, i + lineWidth));
  }
  return lines.join('\n');
}

export function parseUniProtResults(rawJson: unknown): UniProtRecord[] {
  const data = rawJson as { results?: RawUniProtEntry[] };
  if (!Array.isArray(data?.results)) return [];

  return data.results
    .map((entry): UniProtRecord | null => {
      const accession = entry.primaryAccession?.trim();
      if (!accession) return null;

      const proteinName =
        entry.proteinDescription?.recommendedName?.fullName?.value ??
        entry.proteinDescription?.submissionNames?.[0]?.fullName?.value ??
        accession;

      const geneName = entry.genes?.[0]?.geneName?.value ?? '—';
      const organism = entry.organism?.scientificName ?? 'Unknown organism';
      const seq = entry.sequence?.value ?? '';
      const length = entry.sequence?.length ?? seq.length;
      const massKda =
        typeof entry.sequence?.molWeight === 'number'
          ? Number((entry.sequence.molWeight / 1000).toFixed(1))
          : null;

      const functionComment = entry.comments?.find(
        (c) => c.commentType === 'FUNCTION'
      );
      const functionSummary =
        functionComment?.texts?.[0]?.value ??
        'Curated protein sequence and functional annotation record in UniProtKB.';

      const pdbIds = Array.from(
        new Set(
          (entry.uniProtKBCrossReferences ?? [])
            .filter((ref) => ref.database === 'PDB' && ref.id)
            .map((ref) => ref.id!.toUpperCase())
        )
      ).slice(0, 8);

      const variants: UniProtVariant[] = (entry.features ?? [])
        .filter((f) => f.type === 'Natural variant' && f.description)
        .slice(0, 4)
        .map((f) => {
          const start = f.location?.start?.value;
          const end = f.location?.end?.value;
          const loc =
            start && end && start !== end
              ? `${start}-${end}`
              : start
                ? `Pos ${start}`
                : 'Variant';
          return {
            location: loc,
            description: f.description!.slice(0, 120),
          };
        });

      return {
        accession,
        entryName: entry.uniProtkbId ?? accession,
        proteinName,
        geneName,
        organism,
        length,
        massKda,
        functionSummary,
        pdbIds,
        variants,
        sequence: seq,
        reviewed: (entry.entryType ?? '').toLowerCase().includes('reviewed'),
      };
    })
    .filter((item): item is UniProtRecord => item !== null);
}

interface RawNcbiSummaryItem {
  uid?: string;
  caption?: string;
  accessionversion?: string;
  title?: string;
  organism?: string;
  slen?: number;
  sourcedb?: string;
  updatedate?: string;
}

export function inferNcbiSourceDb(
  rawSource: string | undefined,
  accession: string
): NcbiProteinRecord['sourceDb'] {
  const s = (rawSource ?? '').toLowerCase();
  if (s.includes('refseq') || /^(NP_|XP_|WP_|YP_|AP_)/.test(accession)) {
    return 'RefSeq';
  }
  if (s.includes('pdb') || /^[0-9][A-Za-z0-9]{3}_/.test(accession)) {
    return 'PDB';
  }
  if (s.includes('swissprot') || s.includes('uniprot')) {
    return 'UniProt';
  }
  if (s.includes('genbank') || s.includes('insd')) {
    return 'GenBank';
  }
  return 'NCBI';
}

export function parseNcbiSummaries(rawJson: unknown): NcbiProteinRecord[] {
  const data = rawJson as {
    result?: Record<string, RawNcbiSummaryItem | string[]>;
  };
  const result = data?.result;
  if (!result || !Array.isArray(result.uids)) return [];

  const records: NcbiProteinRecord[] = [];
  for (const uid of result.uids) {
    const item = result[uid] as RawNcbiSummaryItem | undefined;
    if (!item || typeof item !== 'object') continue;
    const accession = item.accessionversion || item.caption || uid;
    const title = item.title || `NCBI Protein ${accession}`;
    const sourceDb = inferNcbiSourceDb(item.sourcedb, accession);
    const pdbMatch =
      sourceDb === 'PDB' ? accession.match(/^([0-9][A-Za-z0-9]{3})_/) : null;

    records.push({
      uid,
      accession,
      title,
      organism: item.organism || 'NCBI Organism Record',
      length: typeof item.slen === 'number' ? item.slen : 0,
      sourceDb,
      updateDate: item.updatedate || '',
      pdbId: pdbMatch ? pdbMatch[1].toUpperCase() : undefined,
    });
  }

  return records;
}
