import type {
  ParsedPdbStructure,
  PdbAtom,
  PdbBond,
  SecondaryStructureType,
} from '../types/protein';

interface StructureRange {
  chainId: string;
  startSeq: number;
  endSeq: number;
  type: SecondaryStructureType;
}

const HYDROPHOBIC_RESIDUES = new Set([
  'ALA',
  'VAL',
  'ILE',
  'LEU',
  'MET',
  'PHE',
  'TRP',
  'PRO',
]);

const POLAR_RESIDUES = new Set([
  'SER',
  'THR',
  'CYS',
  'TYR',
  'ASN',
  'GLN',
  'HIS',
]);

export function classifyHydrophobicity(
  resName: string
): 'hydrophobic' | 'polar' | 'charged' {
  const clean = resName.trim().toUpperCase();
  if (HYDROPHOBIC_RESIDUES.has(clean)) return 'hydrophobic';
  if (POLAR_RESIDUES.has(clean)) return 'polar';
  return 'charged';
}

function inferElementFromAtomName(atomName: string, rawElement: string): string {
  const trimmedEl = rawElement.trim().toUpperCase();
  if (trimmedEl.length > 0 && /^[A-Z]{1,2}$/.test(trimmedEl)) {
    return trimmedEl;
  }
  const cleaned = atomName.trim().replace(/[0-9]/g, '');
  if (cleaned.startsWith('FE')) return 'FE';
  if (cleaned.startsWith('ZN')) return 'ZN';
  if (cleaned.startsWith('MG')) return 'MG';
  if (cleaned.startsWith('CA') && atomName.trim() !== 'CA') return 'CA';
  return cleaned.charAt(0) || 'C';
}

export function parsePdb(
  pdbText: string,
  fallbackId = 'UNKNOWN',
  fallbackTitle = 'Protein Structure'
): ParsedPdbStructure {
  const lines = pdbText.split(/\r?\n/);
  const structureRanges: StructureRange[] = [];
  const rawAtoms: Omit<PdbAtom, 'secondaryStructure'>[] = [];

  let titleParts: string[] = [];
  let method = 'X-ray Diffraction';
  let resolution: number | null = null;
  let parsedId = fallbackId;

  for (const line of lines) {
    if (line.length < 6) continue;
    const record = line.slice(0, 6).trim();

    if (record === 'HEADER') {
      const code = line.slice(62, 66).trim();
      if (code) parsedId = code.toUpperCase();
    } else if (record === 'TITLE') {
      const part = line.slice(10, 80).trim();
      if (part) titleParts.push(part);
    } else if (record === 'EXPDTA') {
      const exp = line.slice(10, 79).trim();
      if (exp) method = exp.split(';')[0].trim();
    } else if (record === 'REMARK' && line.slice(7, 10).trim() === '2') {
      const match = line.match(/RESOLUTION\.\s+([0-9]+\.[0-9]+)\s+ANGSTROMS/i);
      if (match) {
        resolution = Number.parseFloat(match[1]);
      }
    } else if (record === 'HELIX') {
      const chainId = line.slice(19, 20).trim() || 'A';
      const startSeq = Number.parseInt(line.slice(21, 25).trim(), 10);
      const endSeq = Number.parseInt(line.slice(33, 37).trim(), 10);
      if (!Number.isNaN(startSeq) && !Number.isNaN(endSeq)) {
        structureRanges.push({ chainId, startSeq, endSeq, type: 'helix' });
      }
    } else if (record === 'SHEET') {
      const chainId = line.slice(21, 22).trim() || 'A';
      const startSeq = Number.parseInt(line.slice(22, 26).trim(), 10);
      const endSeq = Number.parseInt(line.slice(33, 37).trim(), 10);
      if (!Number.isNaN(startSeq) && !Number.isNaN(endSeq)) {
        structureRanges.push({ chainId, startSeq, endSeq, type: 'sheet' });
      }
    } else if (record === 'ATOM' || record === 'HETATM') {
      const isHetatm = record === 'HETATM';
      const resName = line.slice(17, 20).trim();
      // Skip water molecules to keep 3D viewport crisp and responsive
      if (isHetatm && (resName === 'HOH' || resName === 'WAT' || resName === 'DOD')) {
        continue;
      }

      const serial = Number.parseInt(line.slice(6, 11).trim(), 10) || rawAtoms.length + 1;
      const name = line.slice(12, 16).trim();
      const altLoc = line.slice(16, 17).trim();
      if (altLoc && altLoc !== 'A' && altLoc !== '1') continue;

      const chainId = line.slice(21, 22).trim() || 'A';
      const resSeq = Number.parseInt(line.slice(22, 26).trim(), 10) || 1;
      const x = Number.parseFloat(line.slice(30, 38).trim());
      const y = Number.parseFloat(line.slice(38, 46).trim());
      const z = Number.parseFloat(line.slice(46, 54).trim());

      if (Number.isNaN(x) || Number.isNaN(y) || Number.isNaN(z)) continue;

      const element = inferElementFromAtomName(name, line.slice(76, 78));
      // Ignore hydrogens in dense experimental structures to keep geometry fast
      if (element === 'H') continue;

      rawAtoms.push({
        serial,
        name,
        resName,
        chainId,
        resSeq,
        x,
        y,
        z,
        element,
        isHetatm,
      });
    }
  }

  // Build quick lookup for secondary structure
  const rangeMap = new Map<string, StructureRange[]>();
  for (const r of structureRanges) {
    const arr = rangeMap.get(r.chainId) ?? [];
    arr.push(r);
    rangeMap.set(r.chainId, arr);
  }

  // Downsample huge complexes (> 5500 heavy atoms) cleanly while preserving all CA atoms
  let selectedRaw = rawAtoms;
  if (rawAtoms.length > 5500) {
    const backboneSet = new Set(['N', 'CA', 'C', 'O']);
    const backboneOnly = rawAtoms.filter(
      (a) => backboneSet.has(a.name) || a.isHetatm
    );
    selectedRaw = backboneOnly.length > 400 ? backboneOnly : rawAtoms.slice(0, 5500);
  }

  // Compute bounding box
  let minX = Infinity,
    minY = Infinity,
    minZ = Infinity;
  let maxX = -Infinity,
    maxY = -Infinity,
    maxZ = -Infinity;

  for (const a of selectedRaw) {
    if (a.x < minX) minX = a.x;
    if (a.y < minY) minY = a.y;
    if (a.z < minZ) minZ = a.z;
    if (a.x > maxX) maxX = a.x;
    if (a.y > maxY) maxY = a.y;
    if (a.z > maxZ) maxZ = a.z;
  }

  if (selectedRaw.length === 0) {
    minX = minY = minZ = -1;
    maxX = maxY = maxZ = 1;
  }

  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const cz = (minZ + maxZ) / 2;

  let maxDistSq = 1;
  const atoms: PdbAtom[] = [];
  const caAtoms: PdbAtom[] = [];
  const chainSet = new Set<string>();
  const residueKeys = new Set<string>();
  const hetResidueSet = new Set<string>();

  let helixRes = 0;
  let sheetRes = 0;
  let hetatmCount = 0;

  for (const raw of selectedRaw) {
    const x = raw.x - cx;
    const y = raw.y - cy;
    const z = raw.z - cz;
    const dSq = x * x + y * y + z * z;
    if (dSq > maxDistSq) maxDistSq = dSq;

    let ss: SecondaryStructureType = 'coil';
    const ranges = rangeMap.get(raw.chainId);
    if (ranges) {
      for (const r of ranges) {
        if (raw.resSeq >= r.startSeq && raw.resSeq <= r.endSeq) {
          ss = r.type;
          break;
        }
      }
    }

    const atom: PdbAtom = {
      ...raw,
      x,
      y,
      z,
      secondaryStructure: ss,
    };
    atoms.push(atom);
    chainSet.add(atom.chainId);
    if (atom.isHetatm) {
      hetatmCount += 1;
      if (atom.resName) hetResidueSet.add(atom.resName);
    }

    const rKey = `${atom.chainId}:${atom.resSeq}`;
    if (!residueKeys.has(rKey)) {
      residueKeys.add(rKey);
      if (ss === 'helix') helixRes += 1;
      else if (ss === 'sheet') sheetRes += 1;
    }

    if (atom.name === 'CA' && !atom.isHetatm) {
      caAtoms.push(atom);
    }
  }

  const bonds = computeCovalentBonds(atoms);
  const totalRes = Math.max(residueKeys.size, 1);

  return {
    id: parsedId,
    title: titleParts.join(' ').trim() || fallbackTitle,
    method,
    resolution,
    atoms,
    caAtoms,
    chains: Array.from(chainSet),
    bonds,
    hetResidues: Array.from(hetResidueSet),
    bounds: {
      min: [minX - cx, minY - cy, minZ - cz],
      max: [maxX - cx, maxY - cy, maxZ - cz],
      center: [0, 0, 0],
      radius: Math.sqrt(maxDistSq),
    },
    stats: {
      atomCount: atoms.length,
      residueCount: residueKeys.size,
      chainCount: chainSet.size,
      helixRatio: helixRes / totalRes,
      sheetRatio: sheetRes / totalRes,
      coilRatio: Math.max(0, totalRes - helixRes - sheetRes) / totalRes,
      hetatmCount,
    },
  };
}

export function computeCovalentBonds(atoms: PdbAtom[]): PdbBond[] {
  const bonds: PdbBond[] = [];
  if (atoms.length === 0) return bonds;

  // Spatial grid hash with cell size 2.1 Angstroms for O(N) bond discovery
  const cellSize = 2.1;
  const grid = new Map<string, number[]>();

  for (let i = 0; i < atoms.length; i++) {
    const a = atoms[i];
    const gx = Math.floor(a.x / cellSize);
    const gy = Math.floor(a.y / cellSize);
    const gz = Math.floor(a.z / cellSize);
    const key = `${gx},${gy},${gz}`;
    const bucket = grid.get(key);
    if (bucket) bucket.push(i);
    else grid.set(key, [i]);
  }

  const maxBondSq = 1.95 * 1.95;
  const minBondSq = 0.4 * 0.4;

  for (let i = 0; i < atoms.length; i++) {
    const a = atoms[i];
    const gx = Math.floor(a.x / cellSize);
    const gy = Math.floor(a.y / cellSize);
    const gz = Math.floor(a.z / cellSize);

    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          const neighbors = grid.get(`${gx + dx},${gy + dy},${gz + dz}`);
          if (!neighbors) continue;
          for (const j of neighbors) {
            if (j <= i) continue;
            const b = atoms[j];
            if (a.chainId !== b.chainId) continue;
            if (Math.abs(a.resSeq - b.resSeq) > 1 && !a.isHetatm && !b.isHetatm) {
              continue;
            }
            const rx = a.x - b.x;
            const ry = a.y - b.y;
            const rz = a.z - b.z;
            const distSq = rx * rx + ry * ry + rz * rz;
            if (distSq >= minBondSq && distSq <= maxBondSq) {
              bonds.push({ a: i, b: j });
            }
          }
        }
      }
    }
  }

  return bonds;
}
