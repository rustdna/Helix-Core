import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatFasta,
  parseNcbiSummaries,
  parseUniProtResults,
} from './databaseParsers';

test('parseUniProtResults extracts genes, PDB cross-refs, variants, and sequence', () => {
  const sample = {
    results: [
      {
        primaryAccession: 'P68871',
        uniProtkbId: 'HBB_HUMAN',
        entryType: 'UniProtKB reviewed (Swiss-Prot)',
        organism: { scientificName: 'Homo sapiens' },
        proteinDescription: {
          recommendedName: { fullName: { value: 'Hemoglobin subunit beta' } },
        },
        genes: [{ geneName: { value: 'HBB' } }],
        sequence: { value: 'MVHLTPEEKSAVTALWGKVNVDEVGGEALGR', length: 147, molWeight: 15998 },
        comments: [
          {
            commentType: 'FUNCTION',
            texts: [{ value: 'Involved in oxygen transport from the lung to peripheral tissues.' }],
          },
        ],
        features: [
          {
            type: 'Natural variant',
            location: { start: { value: 7 }, end: { value: 7 } },
            description: 'E -> V (in sickle cell disease)',
          },
        ],
        uniProtKBCrossReferences: [
          { database: 'PDB', id: '4HHB' },
          { database: 'PDB', id: '2HBS' },
          { database: 'AlphaFoldDB', id: 'P68871' },
        ],
      },
    ],
  };

  const parsed = parseUniProtResults(sample);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].accession, 'P68871');
  assert.equal(parsed[0].geneName, 'HBB');
  assert.equal(parsed[0].reviewed, true);
  assert.deepEqual(parsed[0].pdbIds, ['4HHB', '2HBS']);
  assert.equal(parsed[0].variants[0].location, 'Pos 7');
  assert.equal(parsed[0].massKda, 16.0);
});

test('parseNcbiSummaries parses RefSeq and PDB accessions accurately', () => {
  const sample = {
    result: {
      uids: ['4504349', '157831340'],
      '4504349': {
        uid: '4504349',
        accessionversion: 'NP_000509.1',
        title: 'hemoglobin subunit beta [Homo sapiens]',
        organism: 'Homo sapiens',
        slen: 147,
        sourcedb: 'refseq',
        updatedate: '2025/04/12',
      },
      '157831340': {
        uid: '157831340',
        accessionversion: '4HHB_A',
        title: 'Chain A, HEMOGLOBIN (DEOXY) [Homo sapiens]',
        organism: 'Homo sapiens',
        slen: 141,
        sourcedb: 'pdb',
        updatedate: '2024/01/05',
      },
    },
  };

  const parsed = parseNcbiSummaries(sample);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].sourceDb, 'RefSeq');
  assert.equal(parsed[0].accession, 'NP_000509.1');
  assert.equal(parsed[1].sourceDb, 'PDB');
  assert.equal(parsed[1].pdbId, '4HHB');
});

test('formatFasta wraps sequence lines cleanly', () => {
  const fasta = formatFasta('P68871 HBB_HUMAN', 'MVHLTPEEKSAVTALWGKVNVDEVGGEALGR', 10);
  const lines = fasta.split('\n');
  assert.equal(lines[0], '>P68871 HBB_HUMAN');
  assert.equal(lines[1], 'MVHLTPEEKS');
});
