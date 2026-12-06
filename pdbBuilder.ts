import { CURATED_PROTEINS } from '../data/proteinCatalog';
import type { ProteinEntry, SecondaryStructureType } from '../types/protein';

const AA_CODES = [
  'ALA',
  'VAL',
  'LEU',
  'ILE',
  'GLY',
  'SER',
  'THR',
  'ASP',
  'GLU',
  'LYS',
  'ARG',
  'PHE',
  'TYR',
  'ASN',
  'GLN',
  'HIS',
  'PRO',
  'TRP',
  'MET',
  'CYS',
];

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createRng(seed: number) {
  let state = seed || 1;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function padLeft(val: string | number, width: number): string {
  return String(val).padStart(width, ' ');
}

function padRight(val: string, width: number): string {
  return val.padEnd(width, ' ');
}

function formatCoord(n: number): string {
  return n.toFixed(3).padStart(8, ' ');
}

interface BackbonePoint {
  x: number;
  y: number;
  z: number;
  ss: SecondaryStructureType;
}

function generateChainPath(
  motif: ProteinEntry['motif'],
  chainIndex: number,
  totalChains: number,
  length: number,
  rng: () => number
): BackbonePoint[] {
  const pts: BackbonePoint[] = [];
  const angleOffset = (chainIndex / Math.max(totalChains, 1)) * Math.PI * 2;

  if (motif === 'beta_barrel') {
    // 11-stranded beta-barrel like GFP
    const strands = 11;
    const perStrand = Math.max(8, Math.floor(length / strands));
    const radius = 12.5;
    for (let i = 0; i < length; i++) {
      const s = Math.floor(i / perStrand);
      const t = (i % perStrand) / perStrand;
      const dir = s % 2 === 0 ? 1 : -1;
      const y = (dir === 1 ? t - 0.5 : 0.5 - t) * 32;
      const theta =
        (s / strands) * Math.PI * 2 + (t - 0.5) * 0.28 + angleOffset;
      const pleat = ((i % 2 === 0 ? 1 : -1) * 0.85);
      const r = radius + pleat;
      const isTurn = i % perStrand === 0 || i % perStrand === perStrand - 1;
      pts.push({
        x: Math.cos(theta) * r,
        y,
        z: Math.sin(theta) * r,
        ss: isTurn ? 'coil' : 'sheet',
      });
    }
    return pts;
  }

  if (motif === 'triple_helix') {
    // Collagen triple superhelix or extended helical fibril
    const phase = (chainIndex * Math.PI * 2) / Math.max(totalChains, 1);
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const superTheta = t * Math.PI * 5 + phase;
      const microTheta = i * 2.09 + phase;
      const x =
        Math.cos(superTheta) * 3.4 + Math.cos(microTheta) * 1.1;
      const z =
        Math.sin(superTheta) * 3.4 + Math.sin(microTheta) * 1.1;
      const y = (t - 0.5) * 64;
      pts.push({ x, y, z, ss: 'helix' });
    }
    return pts;
  }

  if (motif === 'transmembrane_channel') {
    // Tetrameric / 7-TM barrel pore
    const bundleRadius = totalChains > 1 ? 11.5 : 8.5;
    const cx = totalChains > 1 ? Math.cos(angleOffset) * bundleRadius : 0;
    const cz = totalChains > 1 ? Math.sin(angleOffset) * bundleRadius : 0;
    const helices = totalChains > 1 ? 5 : 7;
    const perHelix = Math.max(12, Math.floor(length / helices));

    for (let i = 0; i < length; i++) {
      const h = Math.floor(i / perHelix);
      const u = (i % perHelix) / perHelix;
      const dir = h % 2 === 0 ? 1 : -1;
      const hAngle = (h / helices) * Math.PI * 2 + angleOffset;
      const hx = cx + Math.cos(hAngle) * 5.2;
      const hz = cz + Math.sin(hAngle) * 5.2;
      const y = (dir === 1 ? u - 0.5 : 0.5 - u) * 34;
      const isLoop = i % perHelix < 2 || i % perHelix > perHelix - 3;
      const spiral = i * 1.745; // 100 deg/res alpha helix
      pts.push({
        x: hx + Math.cos(spiral) * 2.2,
        y,
        z: hz + Math.sin(spiral) * 2.2,
        ss: isLoop ? 'coil' : 'helix',
      });
    }
    return pts;
  }

  if (motif === 'immunoglobulin_y') {
    // Y-shaped Fab/Fc domains
    const armSign = chainIndex % 2 === 0 ? -1 : 1;
    const isLight = chainIndex >= 2;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      let bx = 0;
      let by = 0;
      let bz = (isLight ? 3.2 : -1.5) + Math.sin(t * 28) * 2.4;
      if (!isLight && t < 0.45) {
        // Fc stem
        const u = t / 0.45;
        bx = armSign * 4.2 + Math.cos(u * 24) * 2.1;
        by = -24 + u * 22;
      } else {
        // Fab arm splayed out
        const u = isLight ? t : (t - 0.45) / 0.55;
        bx = armSign * (4.5 + u * 20) + Math.cos(u * 22) * 2.2;
        by = -2 + u * 24;
      }
      const ss: SecondaryStructureType =
        i % 11 < 7 ? 'sheet' : 'coil';
      pts.push({ x: bx, y: by, z: bz, ss });
    }
    return pts;
  }

  if (motif === 'viral_trimer') {
    // Tall club-like spike trimer with receptor-binding head and fusion stalk
    const rAngle = angleOffset;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const y = (t - 0.5) * 58;
      const stalkRadius = t < 0.45 ? 4.5 + t * 5 : 9 + Math.sin((t - 0.45) * Math.PI * 1.4) * 8;
      const twist = rAngle + t * 1.9 + Math.sin(i * 0.45) * 0.45;
      const radialJitter = Math.cos(i * 1.65) * 2.1;
      const x = Math.cos(twist) * (stalkRadius + radialJitter);
      const z = Math.sin(twist) * (stalkRadius + radialJitter);
      const ss: SecondaryStructureType =
        t < 0.4 ? 'helix' : i % 14 < 8 ? 'sheet' : 'coil';
      pts.push({ x, y, z, ss });
    }
    return pts;
  }

  if (motif === 'chaperonin_ring' || motif === 'photosystem_complex') {
    // Multi-subunit ring / crown architecture
    const ringRadius = motif === 'chaperonin_ring' ? 19 : 16;
    const tier = chainIndex % 2 === 0 ? 1 : -1;
    const cx = Math.cos(angleOffset) * ringRadius;
    const cz = Math.sin(angleOffset) * ringRadius;
    const cy = motif === 'chaperonin_ring' ? tier * 7.5 : tier * 4.5;

    for (let i = 0; i < length; i++) {
      const t = i / length;
      const seg = Math.floor(t * 6);
      const theta = t * Math.PI * 6 + angleOffset;
      const r = 6.2 + Math.sin(t * Math.PI * 3) * 2.8;
      const x = cx + Math.cos(theta) * r;
      const z = cz + Math.sin(theta) * r;
      const y = cy + (t - 0.5) * 14 + Math.cos(i * 1.7) * 1.9;
      const ss: SecondaryStructureType =
        seg % 2 === 0 ? 'helix' : i % 9 < 5 ? 'sheet' : 'coil';
      pts.push({ x, y, z, ss });
    }
    return pts;
  }

  if (motif === 'dna_binding_complex') {
    // Bilobed clamp wrapping a central DNA-axis channel
    const lobeOffset = chainIndex % 2 === 0 ? -9.5 : 9.5;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const theta = t * Math.PI * 8 + angleOffset;
      const r = 9.5 + Math.sin(t * Math.PI * 5) * 4.5;
      const x = lobeOffset + Math.cos(theta) * r;
      const y = (t - 0.5) * 32 + Math.sin(i * 1.72) * 1.8;
      const z = Math.sin(theta) * r;
      const ss: SecondaryStructureType =
        i % 18 < 10 ? 'helix' : i % 18 < 15 ? 'sheet' : 'coil';
      pts.push({ x, y, z, ss });
    }
    return pts;
  }

  // Globin tetramer, alpha-helix bundle, dimer hormone, kinase fold
  const subunitDist = totalChains > 1 ? 11.2 : 0;
  const subAngle = angleOffset;
  const subY = totalChains === 4 ? (chainIndex % 2 === 0 ? 5.5 : -5.5) : 0;
  const subX = Math.cos(subAngle) * subunitDist;
  const subZ = Math.sin(subAngle) * subunitDist;

  const helixCount = motif === 'kinase_fold' ? 7 : 8;
  const resPerSeg = Math.max(8, Math.floor(length / helixCount));
  let curX = subX;
  let curY = subY;
  let curZ = subZ;

  // Pick orthogonal helix orientations packed into a globular fold
  const dirVecs = [
    [0.85, 0.45, 0.25],
    [-0.4, 0.85, -0.32],
    [0.2, -0.5, 0.84],
    [-0.82, -0.25, -0.5],
    [0.5, 0.3, -0.8],
    [-0.3, -0.88, 0.36],
    [0.72, -0.6, -0.35],
    [-0.62, 0.55, 0.56],
  ];

  for (let i = 0; i < length; i++) {
    const seg = Math.floor(i / resPerSeg) % dirVecs.length;
    const localIdx = i % resPerSeg;
    const [dx, dy, dz] = dirVecs[seg];
    const isTurn = localIdx < 2 || localIdx >= resPerSeg - 2;

    if (localIdx === 0 && i > 0) {
      // Gentle turn pull back toward subunit center so domain stays compact
      curX = curX * 0.65 + subX * 0.35 + (rng() - 0.5) * 4;
      curY = curY * 0.65 + subY * 0.35 + (rng() - 0.5) * 4;
      curZ = curZ * 0.65 + subZ * 0.35 + (rng() - 0.5) * 4;
    }

    const step = 1.52;
    curX += dx * step;
    curY += dy * step;
    curZ += dz * step;

    const helixAngle = i * 1.7453; // 100 degrees per residue
    const radial = isTurn ? 0.6 : 2.3;
    // Perpendicular basis for helical spiral
    const px = -dz;
    const pz = dx;
    const pLen = Math.hypot(px, pz) || 1;
    const nx = px / pLen;
    const nz = pz / pLen;

    const x = curX + Math.cos(helixAngle) * radial * nx;
    const y = curY + Math.sin(helixAngle) * radial;
    const z = curZ + Math.cos(helixAngle) * radial * nz;

    const ss: SecondaryStructureType = isTurn
      ? 'coil'
      : motif === 'kinase_fold' && seg % 3 === 1
        ? 'sheet'
        : 'helix';

    pts.push({ x, y, z, ss });
  }

  return pts;
}

export function buildStructuredPdb(
  entryOrId: ProteinEntry | string
): string {
  const entry: ProteinEntry =
    typeof entryOrId === 'string'
      ? CURATED_PROTEINS.find(
          (p) => p.id.toUpperCase() === entryOrId.toUpperCase()
        ) ?? {
          id: entryOrId.toUpperCase().slice(0, 4).padEnd(4, 'X'),
          name: `Protein Structure ${entryOrId.toUpperCase()}`,
          shortName: entryOrId.toUpperCase(),
          category: 'Enzymes',
          organism: 'Homo sapiens',
          method: 'X-ray Diffraction',
          resolution: 2.1,
          molecularWeightKda: 48.0,
          chainCount: 2,
          residueCount: 160,
          motif: 'alpha_helix_bundle',
          summary: 'Generated protein coordinate model.',
          functionTags: ['Structural Model'],
          yearDeposited: 2024,
        }
      : entryOrId;

  const seed = hashString(entry.id);
  const rng = createRng(seed);
  const lines: string[] = [];

  lines.push(
    `HEADER    ${padRight(entry.category.toUpperCase(), 40)}01-JAN-24   ${entry.id}`
  );
  lines.push(`TITLE     ${entry.name.toUpperCase()}`);
  lines.push(`EXPDTA    ${entry.method.toUpperCase()}`);
  if (entry.resolution !== null) {
    lines.push(
      `REMARK   2 RESOLUTION.   ${entry.resolution.toFixed(2)} ANGSTROMS.`
    );
  }

  const chainsCount = Math.min(Math.max(entry.chainCount, 1), 8);
  const targetTotalResidues = Math.min(Math.max(entry.residueCount, 76), 420);
  const resPerChain = Math.max(24, Math.floor(targetTotalResidues / chainsCount));
  const chainLetters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

  const helixRecords: string[] = [];
  const sheetRecords: string[] = [];
  const atomLines: string[] = [];

  let serial = 1;
  let helixId = 1;
  let sheetId = 1;

  for (let c = 0; c < chainsCount; c++) {
    const chainId = chainLetters[c];
    const backbone = generateChainPath(
      entry.motif,
      c,
      chainsCount,
      resPerChain,
      rng
    );

    // Track continuous helix/sheet segments for HELIX and SHEET records
    let activeType: SecondaryStructureType = 'coil';
    let segStart = 1;

    const flushSegment = (endSeq: number) => {
      if (endSeq - segStart < 3) return;
      if (activeType === 'helix') {
        const startRes = AA_CODES[(segStart + c * 3) % AA_CODES.length];
        const endRes = AA_CODES[(endSeq + c * 3) % AA_CODES.length];
        helixRecords.push(
          `HELIX  ${padLeft(helixId, 3)} ${padLeft(
            `H${helixId}`,
            3
          )} ${startRes} ${chainId} ${padLeft(segStart, 4)}  ${endRes} ${chainId} ${padLeft(
            endSeq,
            4
          )}  1${padLeft(endSeq - segStart + 1, 36)}`
        );
        helixId += 1;
      } else if (activeType === 'sheet') {
        const startRes = AA_CODES[(segStart + c * 3) % AA_CODES.length];
        const endRes = AA_CODES[(endSeq + c * 3) % AA_CODES.length];
        sheetRecords.push(
          `SHEET  ${padLeft(1, 3)} ${padLeft(
            `S${sheetId}`,
            3
          )} 1 ${startRes} ${chainId}${padLeft(segStart, 4)}  ${endRes} ${chainId}${padLeft(
            endSeq,
            4
          )}  0`
        );
        sheetId += 1;
      }
    };

    for (let i = 0; i < backbone.length; i++) {
      const pt = backbone[i];
      const next = backbone[Math.min(i + 1, backbone.length - 1)];
      const prev = backbone[Math.max(i - 1, 0)];
      const resSeq = i + 1;
      const resName = AA_CODES[(i + c * 7 + (seed % 19)) % AA_CODES.length];

      if (pt.ss !== activeType) {
        flushSegment(resSeq - 1);
        activeType = pt.ss;
        segStart = resSeq;
      }

      // Tangent direction along backbone
      let tx = next.x - prev.x;
      let ty = next.y - prev.y;
      let tz = next.z - prev.z;
      const tLen = Math.hypot(tx, ty, tz) || 1;
      tx /= tLen;
      ty /= tLen;
      tz /= tLen;

      // Radial normal vector away from local origin for sidechain & carbonyl O
      const rLen = Math.hypot(pt.x, pt.z) || 1;
      const nx = pt.x / rLen;
      const nz = pt.z / rLen;

      const emitAtom = (
        atomName: string,
        ax: number,
        ay: number,
        az: number,
        element: string,
        het = false
      ) => {
        const rec = het ? 'HETATM' : 'ATOM  ';
        const formattedName =
          atomName.length === 4 ? atomName : ` ${padRight(atomName, 3)}`;
        atomLines.push(
          `${rec}${padLeft(serial, 5)} ${formattedName} ${padLeft(
            resName,
            3
          )} ${chainId}${padLeft(resSeq, 4)}    ${formatCoord(ax)}${formatCoord(
            ay
          )}${formatCoord(az)}  1.00 20.00          ${padLeft(element, 2)}`
        );
        serial += 1;
      };

      // Standard peptide backbone atoms: N, CA, C, O + CB sidechain stub
      emitAtom('N', pt.x - tx * 1.15, pt.y - ty * 1.15, pt.z - tz * 1.15, 'N');
      emitAtom('CA', pt.x, pt.y, pt.z, 'C');
      emitAtom('C', pt.x + tx * 1.18, pt.y + ty * 1.18, pt.z + tz * 1.18, 'C');
      emitAtom(
        'O',
        pt.x + tx * 1.25 - nx * 1.05,
        pt.y + ty * 1.25 + 0.55,
        pt.z + tz * 1.25 - nz * 1.05,
        'O'
      );

      if (resName !== 'GLY') {
        emitAtom(
          'CB',
          pt.x + nx * 1.38,
          pt.y + (i % 2 === 0 ? 0.55 : -0.55),
          pt.z + nz * 1.38,
          'C'
        );
      }
    }

    flushSegment(backbone.length);

    // Add cofactor / prosthetic HETATM ligands for globin & enzyme motifs
    if (entry.motif === 'globin_tetramer' || entry.id === '1MBN' || entry.id === '1HRC') {
      const angle = (c / chainsCount) * Math.PI * 2;
      const hx = chainsCount > 1 ? Math.cos(angle) * 10.5 : 0;
      const hz = chainsCount > 1 ? Math.sin(angle) * 10.5 : 0;
      const hy = chainsCount === 4 ? (c % 2 === 0 ? 5.5 : -5.5) : 0;
      atomLines.push(
        `HETATM${padLeft(serial++, 5)} FE   HEM ${chainId}${padLeft(
          900 + c,
          4
        )}    ${formatCoord(hx)}${formatCoord(hy)}${formatCoord(
          hz
        )}  1.00 18.00          FE`
      );
    }
  }

  lines.push(...helixRecords, ...sheetRecords, ...atomLines, 'END');
  return lines.join('\n');
}
