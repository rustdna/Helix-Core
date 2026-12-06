HelixCore Protein Atlas
Text
5'- A==T  C===G  G===C  T==A  A==T  G===C  C===G  T==A -3'
         \ /    \ /    \ /    \ /    \ /    \ /    \ /    \ /
          X      X      X      X      X      X      X      X
         / \    / \    / \    / \    / \    / \    / \    / \
    3'- T==A  G===C  C===G  A==T  T==A  C===G  G===C  A==T -5'
                       @rustdna · Mohnish Senapati
Interactive 3D Protein Structure Explorer, Cross-Database Sequence Browser, and Batch .zip Archive Builder.
Built with a green-and-black precision workstation UI powered by React, Three.js, TypeScript, Tailwind CSS, and Express.
Key Features
Interactive 3D Protein Viewport: Drag to orbit, scroll to zoom, right-drag to pan, click individual atoms/residues to inspect coordinates, explode multi-chain subunits in real time, toggle auto-spin, snap camera presets (Front, Top, Close-Up, Reset), and export individual .pdb structure files.
Collapsible & Searchable Protein Directory: Filter the curated 32+ macromolecular atlas by name, PDB ID, organism, gene name, or function, or query live RCSB Protein Data Bank entries directly from the sidebar.
Unified Biological Databases Tab:
UniProtKB — Look up curated protein sequences, gene names (TP53, HBB, EGFR, BRCA1), functional annotations, natural variants, and launch linked PDB or AlphaFold 3D models.
NCBI Protein (GenBank / RefSeq) — Search protein sequence records across species and organisms, view FASTA sequences on demand, and queue them for export.
RCSB Protein Data Bank (PDB) — Explore experimental 3D macromolecular structures, binding sites, and co-crystallized ligands (HETATM).
Batch .zip Archive Export: Bundle queued 3D .pdb coordinate files alongside queued .fasta sequences into helixcore-proteins-3d.zip, complete with a machine-readable manifest.json and README.txt.
Usable Reference DNA & Translated Protein Snippet
Below is a verified, copy-paste-ready human Hemoglobin Subunit Beta (HBB) coding DNA sequence (CDS start of NM_000518.5) paired with its translated amino acid sequence (NP_000509.1 / UniProt: P68871 / PDB: 4HHB). You can use this DNA for BLAST/alignment testing or look up HBB / P68871 / 4HHB directly inside HelixCore.
Coding DNA Sequence (FASTA — Homo sapiens HBB, bases 1–93)
Fasta
>NM_000518.5:51-143 Homo sapiens hemoglobin subunit beta (HBB) partial CDS
ATGGTGCATCTGACTCCTGAGGAGAAGTCTGCCGTTACTGCCCTGTGGGGCAAGGTGAAC
GTGGATGAAGTTGGTGGTGAGGCCCTGGGCAGG
Complementary Strand Mapping (First 30 bp)
Text
5'- A T G G T G C A T C T G A C T C C T G A G G A G A A G T C T -3'  (Coding / Sense)
    | | | | | | | | | | | | | | | | | | | | | | | | | | | | | |
3'- T A C A C G T A G A C T G A G G A C T C C T C T T C A G A -5'  (Template / Antisense)
    M     V     H     L     T     P     E     E     K     S        (Amino Acid Translation)
Translated Protein Sequence (FASTA — Homo sapiens P68871)
Fasta
>sp|P68871|HBB_HUMAN Hemoglobin subunit beta (residues 1-31) OS=Homo sapiens GN=HBB
MVHLTPEEKSAVTALWGKVNVDEVGGEALGR
Quick Start
1. Install Dependencies
Bash
npm install
2. Run in Development Mode
Starts the Express API server on port 3000 with Vite middleware mounted:
Bash
npm run dev
Open http://localhost:3000 in your browser.
3. Build, Type-Check & Test
Bash
npm run lint
npm run build
npx tsx --test src/utils/pdbParser.test.ts src/utils/databaseParsers.test.ts
4. Production Start
Bash
npm run build
npm start
Architecture Overview
Component / Endpoint	Purpose
src/components/ProteinViewport3D.tsx	Three.js WebGL renderer with OrbitControls, RoomEnvironment, raycast atom picking, and subunit explosion
src/components/ProteinSidebar.tsx	Collapsible protein directory with instant filtering and live RCSB PDB lookup
src/components/DatabasesView.tsx	Unified search across UniProtKB, NCBI Protein (RefSeq / GenBank), and RCSB PDB
src/components/CategoriesView.tsx	Category-grouped directory with one-click category .zip archive downloads
src/components/ZipArchiveView.tsx	Queue manager for bundling .pdb 3D structures and .fasta sequences
GET /api/uniprot/search	Proxies UniProtKB search with structured variants, PDB refs, and fallback cache
GET /api/ncbi/search & /api/ncbi/fasta/:accession	Queries NCBI Entrez esearch / esummary / efetch for protein records & FASTA
GET /api/pdb/:id	Fetches experimental coordinates from RCSB PDB or AlphaFold DB (?uniprot=...)
POST /api/archive/zip	Generates helixcore-proteins-3d.zip containing proteins/*.pdb, sequences/*.fasta, manifest.json, and README.txt
Author & Copyright
Mohnish Senapati (@rustdna)
GitHub: https://github.com/rustdna
Email: rustdna@gmail.com
© 2026 Mohnish Senapati (@rustdna). See copyrights.txt.
