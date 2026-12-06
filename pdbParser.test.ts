import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CURATED_PROTEINS,
  filterProteins,
  groupProteinsByCategory,
} from '../data/proteinCatalog';
import { buildStructuredPdb } from './pdbBuilder';
import { classifyHydrophobicity, parsePdb } from './pdbParser';

test('buildStructuredPdb creates valid multi-chain PDB text for 4HHB', () => {
  const entry = CURATED_PROTEINS.find((p) => p.id === '4HHB');
  assert.ok(entry);

  const pdb = buildStructuredPdb(entry);
  assert.ok(pdb.includes('HEADER'));
  assert.ok(pdb.includes('4HHB'));
  assert.ok(pdb.includes('ATOM'));
  assert.ok(pdb.includes('HETATM'));
  assert.ok(pdb.includes('HELIX'));
  assert.ok(pdb.endsWith('END'));

  const parsed = parsePdb(pdb, '4HHB', entry.name);
  assert.equal(parsed.id, '4HHB');
  assert.equal(parsed.chains.length, 4);
  assert.ok(parsed.atoms.length > 200);
  assert.ok(parsed.caAtoms.length >= 96);
  assert.ok(parsed.bonds.length > 100);
  assert.ok(parsed.bounds.radius > 5);
  assert.ok(parsed.stats.helixRatio > 0.3);
});

test('parsePdb handles beta-barrel (1EMA) and triple-helix (1CAG) motifs accurately', () => {
  const gfpPdb = buildStructuredPdb('1EMA');
  const gfp = parsePdb(gfpPdb, '1EMA');
  assert.equal(gfp.chains.length, 1);
  assert.ok(gfp.stats.sheetRatio > 0.5);

  const collagenPdb = buildStructuredPdb('1CAG');
  const collagen = parsePdb(collagenPdb, '1CAG');
  assert.equal(collagen.chains.length, 3);
  assert.ok(collagen.caAtoms.length > 60);
});

test('classifyHydrophobicity classifies amino acids accurately', () => {
  assert.equal(classifyHydrophobicity('ALA'), 'hydrophobic');
  assert.equal(classifyHydrophobicity('TRP'), 'hydrophobic');
  assert.equal(classifyHydrophobicity('SER'), 'polar');
  assert.equal(classifyHydrophobicity('GLU'), 'charged');
  assert.equal(classifyHydrophobicity('LYS'), 'charged');
});

test('filterProteins and groupProteinsByCategory organize catalog cleanly', () => {
  assert.ok(CURATED_PROTEINS.length >= 30);

  const gfpMatches = filterProteins(CURATED_PROTEINS, 'fluorescent', 'All');
  assert.equal(gfpMatches.length, 1);
  assert.equal(gfpMatches[0].id, '1EMA');

  const viralMatches = filterProteins(CURATED_PROTEINS, '', 'Viral');
  assert.ok(viralMatches.length >= 3);
  assert.ok(viralMatches.every((p) => p.category === 'Viral'));

  const grouped = groupProteinsByCategory(CURATED_PROTEINS);
  assert.ok(grouped.Enzymes.length >= 4);
  assert.ok(grouped.Transport.length >= 4);
  assert.ok(grouped.Membrane.length >= 4);
});
