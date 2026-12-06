export type ProteinCategory =
  | 'All'
  | 'Enzymes'
  | 'Structural'
  | 'Transport'
  | 'Immune'
  | 'Signaling'
  | 'Genetic'
  | 'Viral'
  | 'Membrane';

export type StructuralMotif =
  | 'globin_tetramer'
  | 'beta_barrel'
  | 'alpha_helix_bundle'
  | 'triple_helix'
  | 'immunoglobulin_y'
  | 'viral_trimer'
  | 'transmembrane_channel'
  | 'chaperonin_ring'
  | 'dna_binding_complex'
  | 'dimer_hormone'
  | 'kinase_fold'
  | 'photosystem_complex';

export type DatabaseSource = 'rcsb' | 'uniprot' | 'ncbi';

export interface ProteinEntry {
  id: string; // 4-char PDB ID (uppercase) or AlphaFold/UniProt derived key
  name: string;
  shortName: string;
  category: Exclude<ProteinCategory, 'All'>;
  organism: string;
  method: string;
  resolution: number | null; // Angstroms
  molecularWeightKda: number;
  chainCount: number;
  residueCount: number;
  motif: StructuralMotif;
  summary: string;
  functionTags: string[];
  yearDeposited: number;
  uniprotId?: string;
  geneName?: string;
  ncbiRefSeq?: string;
  bindingSites?: string[];
  isFromRcsbSearch?: boolean;
  alphafoldUrl?: string;
}

export interface UniProtVariant {
  location: string;
  description: string;
}

export interface UniProtRecord {
  accession: string;
  entryName: string;
  proteinName: string;
  geneName: string;
  organism: string;
  length: number;
  massKda: number | null;
  functionSummary: string;
  pdbIds: string[];
  variants: UniProtVariant[];
  sequence: string;
  reviewed: boolean;
}

export interface NcbiProteinRecord {
  uid: string;
  accession: string;
  title: string;
  organism: string;
  length: number;
  sourceDb: 'RefSeq' | 'GenBank' | 'PDB' | 'UniProt' | 'NCBI';
  updateDate: string;
  pdbId?: string;
  fasta?: string;
}

export interface SequenceQueueItem {
  id: string; // accession e.g. P68871 or NP_000509.1
  source: 'uniprot' | 'ncbi';
  name: string;
  organism: string;
  length: number;
  fasta?: string;
}

export type SecondaryStructureType = 'helix' | 'sheet' | 'coil';

export interface PdbAtom {
  serial: number;
  name: string;
  resName: string;
  chainId: string;
  resSeq: number;
  x: number;
  y: number;
  z: number;
  element: string;
  isHetatm: boolean;
  secondaryStructure: SecondaryStructureType;
}

export interface PdbBond {
  a: number;
  b: number;
}

export interface ParsedPdbStructure {
  id: string;
  title: string;
  method: string;
  resolution: number | null;
  atoms: PdbAtom[];
  caAtoms: PdbAtom[];
  chains: string[];
  bonds: PdbBond[];
  hetResidues: string[];
  bounds: {
    min: [number, number, number];
    max: [number, number, number];
    center: [number, number, number];
    radius: number;
  };
  stats: {
    atomCount: number;
    residueCount: number;
    chainCount: number;
    helixRatio: number;
    sheetRatio: number;
    coilRatio: number;
    hetatmCount: number;
  };
}

export type RenderStyle = 'ribbon' | 'ball_stick' | 'spacefill' | 'trace';

export type ColorScheme =
  | 'nvidia'
  | 'chain'
  | 'secondary'
  | 'hydrophobicity'
  | 'element';

export type DataSourceOrigin = 'rcsb' | 'alphafold' | 'local-atlas';
