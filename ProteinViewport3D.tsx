import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  Crosshair,
  Download,
  Layers,
  Pause,
  Play,
  Plus,
  Check,
  RotateCcw,
} from 'lucide-react';
import type {
  ColorScheme,
  DataSourceOrigin,
  ParsedPdbStructure,
  PdbAtom,
  ProteinEntry,
  RenderStyle,
} from '../types/protein';
import { classifyHydrophobicity } from '../utils/pdbParser';

interface ProteinViewport3DProps {
  protein: ProteinEntry;
  structure: ParsedPdbStructure | null;
  sourceOrigin: DataSourceOrigin;
  loading: boolean;
  renderStyle: RenderStyle;
  colorScheme: ColorScheme;
  explodeFactor: number;
  autoSpin: boolean;
  isInQueue: boolean;
  onRenderStyleChange: (style: RenderStyle) => void;
  onColorSchemeChange: (scheme: ColorScheme) => void;
  onExplodeChange: (val: number) => void;
  onAutoSpinChange: (val: boolean) => void;
  onToggleQueue: (protein: ProteinEntry) => void;
  onDownloadSinglePdb: (protein: ProteinEntry) => void;
}

const CHAIN_PALETTE = [
  0x76b900,
  0x22d3ee,
  0xa78bfa,
  0xf59e0b,
  0x34d399,
  0xfb7185,
  0x38bdf8,
  0xe2e8f0,
];

const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _color = new THREE.Color();

function getAtomColorHex(
  atom: PdbAtom,
  chainIndex: number,
  scheme: ColorScheme
): number {
  if (atom.isHetatm) return 0xf59e0b;

  if (scheme === 'nvidia') {
    if (atom.secondaryStructure === 'helix') return 0x76b900;
    if (atom.secondaryStructure === 'sheet') return 0xa6e22e;
    return 0x3b593b;
  }

  if (scheme === 'chain') {
    return CHAIN_PALETTE[chainIndex % CHAIN_PALETTE.length];
  }

  if (scheme === 'secondary') {
    if (atom.secondaryStructure === 'helix') return 0x76b900;
    if (atom.secondaryStructure === 'sheet') return 0x38bdf8;
    return 0x64748b;
  }

  if (scheme === 'hydrophobicity') {
    const cls = classifyHydrophobicity(atom.resName);
    if (cls === 'hydrophobic') return 0xf59e0b;
    if (cls === 'polar') return 0x76b900;
    return 0x38bdf8;
  }

  // Element CPK
  switch (atom.element) {
    case 'N':
      return 0x3b82f6;
    case 'O':
      return 0xef4444;
    case 'S':
      return 0xeab308;
    case 'P':
      return 0xf97316;
    case 'FE':
    case 'ZN':
    case 'MG':
      return 0x76b900;
    default:
      return 0x94a3b8;
  }
}

function getElementRadius(element: string, style: RenderStyle): number {
  const base =
    element === 'FE' || element === 'ZN'
      ? 0.95
      : element === 'S' || element === 'P'
        ? 0.88
        : element === 'C'
          ? 0.72
          : element === 'N'
            ? 0.68
            : 0.64;

  return style === 'spacefill' ? base * 2.25 : base * 0.62;
}

interface ChainNodeData {
  chainId: string;
  group: THREE.Group;
  explodeDir: THREE.Vector3;
  pickableMesh: THREE.Object3D | null;
  pickAtoms: PdbAtom[];
}

export const ProteinViewport3D: React.FC<ProteinViewport3DProps> = ({
  protein,
  structure,
  loading,
  renderStyle,
  colorScheme,
  explodeFactor,
  autoSpin,
  isInQueue,
  onExplodeChange,
  onAutoSpinChange,
  onToggleQueue,
  onDownloadSinglePdb,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [selectedAtom, setSelectedAtom] = useState<PdbAtom | null>(null);
  const [webglLost, setWebglLost] = useState(false);

  // Refs bridging React state into the single-mount WebGL engine
  const stateRef = useRef({
    explodeTarget: explodeFactor,
    explodeCurrent: explodeFactor,
    autoSpin,
    cameraPresetTrigger: 0,
  });

  stateRef.current.explodeTarget = explodeFactor;
  stateRef.current.autoSpin = autoSpin;

  const engineRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    renderer: THREE.WebGLRenderer;
    controls: OrbitControls;
    proteinRoot: THREE.Group;
    gridGroup: THREE.Group;
    chainNodes: ChainNodeData[];
    isSoftwareGl: boolean;
    requestRender: () => void;
    cameraGoalPos: THREE.Vector3 | null;
    cameraGoalTarget: THREE.Vector3 | null;
    baseRadius: number;
    disposeCurrentModel: () => void;
  } | null>(null);

  // Initialize Three.js WebGLRenderer & Scene ONCE
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 320);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2)
    );
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.cursor = 'grab';
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglLost(true);
    };
    const onContextRestored = () => {
      setWebglLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener(
      'webglcontextrestored',
      onContextRestored
    );

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x060906);
    scene.fog = new THREE.FogExp2(0x060906, 0.0042);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(
      new RoomEnvironment(),
      0.04
    ).texture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.2, 600);
    camera.position.set(0, 14, 62);

    // Three-point studio rig
    const hemiLight = new THREE.HemisphereLight(0xaad4b8, 0x090f09, 0.75);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff6e5, 1.85);
    keyLight.position.set(45, 65, 50);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x76b900, 1.15);
    rimLight.position.set(-50, 20, -45);
    scene.add(rimLight);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.enablePan = true;
    controls.minDistance = 8;
    controls.maxDistance = 260;
    controls.rotateSpeed = 0.85;
    controls.zoomSpeed = 0.95;

    const proteinRoot = new THREE.Group();
    scene.add(proteinRoot);

    // Calibration floor ring & grid beneath the protein for spatial grounding
    const gridGroup = new THREE.Group();
    const gridHelper = new THREE.GridHelper(110, 22, 0x2f4d11, 0x121a12);
    gridHelper.position.y = -28;
    const gridMat = gridHelper.material as THREE.Material;
    gridMat.transparent = true;
    gridMat.opacity = 0.45;
    gridMat.polygonOffset = true;
    gridMat.polygonOffsetFactor = -1;
    gridMat.polygonOffsetUnits = -1;
    gridGroup.add(gridHelper);

    const ringGeo = new THREE.RingGeometry(24, 24.4, 64);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x76b900,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.position.y = -27.95;
    gridGroup.add(ringMesh);
    scene.add(gridGroup);

    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let disposed = false;
    let lastTime = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const requestRender = () => {
      if (disposed || renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;
        const now = performance.now();
        const dt = Math.min((now - lastTime) / 1000, 0.1);
        lastTime = now;

        const engine = engineRef.current;
        let needsAnotherFrame = false;

        if (engine) {
          // Smoothly damp explode factor across chains
          const diff =
            stateRef.current.explodeTarget - stateRef.current.explodeCurrent;
          if (Math.abs(diff) > 0.002) {
            stateRef.current.explodeCurrent = THREE.MathUtils.damp(
              stateRef.current.explodeCurrent,
              stateRef.current.explodeTarget,
              8,
              dt
            );
            for (const node of engine.chainNodes) {
              node.group.position
                .copy(node.explodeDir)
                .multiplyScalar(stateRef.current.explodeCurrent * 18);
            }
            needsAnotherFrame = true;
          } else if (
            stateRef.current.explodeCurrent !== stateRef.current.explodeTarget
          ) {
            stateRef.current.explodeCurrent = stateRef.current.explodeTarget;
            for (const node of engine.chainNodes) {
              node.group.position
                .copy(node.explodeDir)
                .multiplyScalar(stateRef.current.explodeCurrent * 18);
            }
          }

          // Smooth camera preset transition
          if (engine.cameraGoalPos && engine.cameraGoalTarget) {
            camera.position.lerp(
              engine.cameraGoalPos,
              1 - Math.exp(-8 * dt)
            );
            controls.target.lerp(
              engine.cameraGoalTarget,
              1 - Math.exp(-8 * dt)
            );
            if (
              camera.position.distanceTo(engine.cameraGoalPos) < 0.08 &&
              controls.target.distanceTo(engine.cameraGoalTarget) < 0.08
            ) {
              camera.position.copy(engine.cameraGoalPos);
              controls.target.copy(engine.cameraGoalTarget);
              engine.cameraGoalPos = null;
              engine.cameraGoalTarget = null;
            } else {
              needsAnotherFrame = true;
            }
          }

          // Continuous spin only when enabled on GPU (not software GL idle)
          if (stateRef.current.autoSpin && !isSoftwareGl) {
            proteinRoot.rotation.y += dt * 0.35;
            needsAnotherFrame = true;
          }
        }

        const controlsChanged = controls.update();
        if (controlsChanged && !isSoftwareGl) {
          needsAnotherFrame = true;
        }

        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (renderDirty || needsAnotherFrame) {
            requestRender();
          }
        };

        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    controls.addEventListener('start', () => {
      renderer.domElement.style.cursor = 'grabbing';
      if (engineRef.current) {
        engineRef.current.cameraGoalPos = null;
        engineRef.current.cameraGoalTarget = null;
      }
    });
    controls.addEventListener('end', () => {
      renderer.domElement.style.cursor = 'grab';
    });
    controls.addEventListener('change', () => {
      requestRender();
    });

    // Click raycasting for inspecting individual atoms/residues
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let downPos = { x: 0, y: 0 };

    const onPointerDown = (e: PointerEvent) => {
      downPos = { x: e.clientX, y: e.clientY };
    };

    const onPointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
      if (dist > 5) return; // Was a drag, not a click

      const engine = engineRef.current;
      if (!engine || engine.chainNodes.length === 0) return;

      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(pointerNdc, camera);
      const targets: THREE.Object3D[] = [];
      for (const cn of engine.chainNodes) {
        if (cn.pickableMesh) targets.push(cn.pickableMesh);
      }

      const hits = raycaster.intersectObjects(targets, false);
      if (hits.length > 0) {
        const hit = hits[0];
        const node = engine.chainNodes.find(
          (cn) => cn.pickableMesh === hit.object
        );
        if (node) {
          if (
            typeof hit.instanceId === 'number' &&
            node.pickAtoms[hit.instanceId]
          ) {
            setSelectedAtom(node.pickAtoms[hit.instanceId]);
            return;
          }
          // Tube mesh fallback: find nearest CA atom to hit point in local space
          const localPt = hit.point.clone();
          node.group.worldToLocal(localPt);
          let bestAtom: PdbAtom | null = null;
          let bestDist = Infinity;
          for (const a of node.pickAtoms) {
            const d =
              (a.x - localPt.x) ** 2 +
              (a.y - localPt.y) ** 2 +
              (a.z - localPt.z) ** 2;
            if (d < bestDist) {
              bestDist = d;
              bestAtom = a;
            }
          }
          setSelectedAtom(bestAtom);
        }
      } else {
        setSelectedAtom(null);
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const disposeCurrentModel = () => {
      const engine = engineRef.current;
      if (!engine) return;
      for (const node of engine.chainNodes) {
        node.group.traverse((obj) => {
          if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
            obj.geometry.dispose();
            if (Array.isArray(obj.material)) {
              obj.material.forEach((m) => m.dispose());
            } else {
              obj.material.dispose();
            }
          }
        });
        engine.proteinRoot.remove(node.group);
      }
      engine.chainNodes = [];
    };

    engineRef.current = {
      scene,
      camera,
      renderer,
      controls,
      proteinRoot,
      gridGroup,
      chainNodes: [],
      isSoftwareGl,
      requestRender,
      cameraGoalPos: null,
      cameraGoalTarget: null,
      baseRadius: 24,
      disposeCurrentModel,
    };

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry || disposed) return;
      const w = Math.max(entry.contentRect.width, 200);
      const h = Math.max(entry.contentRect.height, 200);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    resizeObserver.observe(container);

    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener(
        'webglcontextrestored',
        onContextRestored
      );
      disposeCurrentModel();
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
      engineRef.current = null;
    };
  }, []);

  // Trigger autoSpin animation frames when toggled on
  useEffect(() => {
    const engine = engineRef.current;
    if (engine && autoSpin && !engine.isSoftwareGl) {
      engine.requestRender();
    }
  }, [autoSpin]);

  // Trigger smooth explode updates when slider moves
  useEffect(() => {
    const engine = engineRef.current;
    if (engine) {
      engine.requestRender();
    }
  }, [explodeFactor]);

  // Rebuild 3D molecular geometry whenever structure, renderStyle, or colorScheme changes
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine || !structure) return;

    engine.disposeCurrentModel();
    setSelectedAtom(null);

    const { atoms, caAtoms, chains, bonds, bounds } = structure;
    const radius = Math.max(bounds.radius, 8);
    engine.baseRadius = radius;

    // Position grounding grid just beneath bounding sphere
    engine.gridGroup.position.y = -(radius + 6) + 28;
    const gridScale = Math.max(0.6, radius / 26);
    engine.gridGroup.scale.setScalar(gridScale);

    const newChainNodes: ChainNodeData[] = [];

    // Group atoms and bonds by chain for per-chain exploding & material batching
    const chainIndexMap = new Map<string, number>();
    chains.forEach((c, idx) => chainIndexMap.set(c, idx));

    const chainAtomIndices = new Map<string, number[]>();
    const chainCaAtoms = new Map<string, PdbAtom[]>();

    for (const c of chains) {
      chainAtomIndices.set(c, []);
      chainCaAtoms.set(c, []);
    }

    atoms.forEach((a, idx) => {
      chainAtomIndices.get(a.chainId)?.push(idx);
    });
    caAtoms.forEach((a) => {
      chainCaAtoms.get(a.chainId)?.push(a);
    });

    const sphereDetail = engine.isSoftwareGl ? 10 : 16;
    const sharedSphereGeo = new THREE.SphereGeometry(1, sphereDetail, sphereDetail);
    const sharedCylGeo = new THREE.CylinderGeometry(0.16, 0.16, 1, 8, 1);

    chains.forEach((chainId, cIdx) => {
      const group = new THREE.Group();
      const indices = chainAtomIndices.get(chainId) ?? [];
      const caList = chainCaAtoms.get(chainId) ?? [];

      // Compute chain centroid for subunit explode vector
      const centroid = new THREE.Vector3();
      if (indices.length > 0) {
        for (const idx of indices) {
          const a = atoms[idx];
          centroid.x += a.x;
          centroid.y += a.y;
          centroid.z += a.z;
        }
        centroid.divideScalar(indices.length);
      }
      if (centroid.lengthSq() < 0.01) {
        const angle = (cIdx / Math.max(chains.length, 1)) * Math.PI * 2;
        centroid.set(Math.cos(angle), 0, Math.sin(angle));
      } else {
        centroid.normalize();
      }

      let pickableMesh: THREE.Object3D | null = null;
      let pickAtoms: PdbAtom[] = [];

      if (renderStyle === 'ribbon' || renderStyle === 'trace') {
        if (caList.length >= 2) {
          const curvePts = caList.map((a) => new THREE.Vector3(a.x, a.y, a.z));
          const curve = new THREE.CatmullRomCurve3(curvePts, false, 'catmullrom', 0.45);
          const tubularSegments = Math.min(caList.length * 4, 480);
          const tubeRadius = renderStyle === 'ribbon' ? 0.58 : 0.26;
          const radialSegments = renderStyle === 'ribbon' ? 10 : 7;

          const tubeGeo = new THREE.TubeGeometry(
            curve,
            tubularSegments,
            tubeRadius,
            radialSegments,
            false
          );

          // Apply smooth per-vertex coloring along the backbone curve
          const posAttr = tubeGeo.attributes.position;
          const vertCount = posAttr.count;
          const colors = new Float32Array(vertCount * 3);
          const ringVerts = radialSegments + 1;

          for (let s = 0; s <= tubularSegments; s++) {
            const t = s / tubularSegments;
            const caIdx = Math.min(
              Math.floor(t * (caList.length - 1)),
              caList.length - 1
            );
            const hex = getAtomColorHex(caList[caIdx], cIdx, colorScheme);
            _color.setHex(hex);
            for (let r = 0; r < ringVerts; r++) {
              const vIdx = s * ringVerts + r;
              if (vIdx < vertCount) {
                colors[vIdx * 3] = _color.r;
                colors[vIdx * 3 + 1] = _color.g;
                colors[vIdx * 3 + 2] = _color.b;
              }
            }
          }
          tubeGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

          const tubeMat = new THREE.MeshPhysicalMaterial({
            vertexColors: true,
            roughness: renderStyle === 'ribbon' ? 0.28 : 0.42,
            metalness: 0.14,
            clearcoat: renderStyle === 'ribbon' ? 0.55 : 0.2,
            clearcoatRoughness: 0.22,
          });

          const tubeMesh = new THREE.Mesh(tubeGeo, tubeMat);
          group.add(tubeMesh);
          pickableMesh = tubeMesh;
          pickAtoms = caList;
        }

        // Add subtle helix highlight beads or HETATM cofactor spheres
        const hetAtoms = indices
          .map((i) => atoms[i])
          .filter((a) => a.isHetatm);

        const markerAtoms =
          renderStyle === 'trace'
            ? [...caList.filter((_, idx) => idx % 2 === 0), ...hetAtoms]
            : hetAtoms;

        if (markerAtoms.length > 0) {
          const markerMat = new THREE.MeshPhysicalMaterial({
            color: 0xffffff,
            roughness: 0.2,
            metalness: 0.45,
            clearcoat: 0.8,
          });
          const inst = new THREE.InstancedMesh(
            sharedSphereGeo.clone(),
            markerMat,
            markerAtoms.length
          );
          markerAtoms.forEach((a, i) => {
            const r = a.isHetatm ? 1.15 : 0.42;
            _vec3A.set(a.x, a.y, a.z);
            _scale.setScalar(r);
            _quat.identity();
            _mat4.compose(_vec3A, _quat, _scale);
            inst.setMatrixAt(i, _mat4);
            _color.setHex(getAtomColorHex(a, cIdx, colorScheme));
            inst.setColorAt(i, _color);
          });
          inst.instanceMatrix.needsUpdate = true;
          if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
          inst.computeBoundingSphere();
          group.add(inst);
        }
      } else {
        // Ball & Stick OR Spacefill
        const chainAtoms = indices.map((i) => atoms[i]);
        if (chainAtoms.length > 0) {
          const atomMat = new THREE.MeshPhysicalMaterial({
            color: 0xffffff,
            roughness: renderStyle === 'spacefill' ? 0.34 : 0.24,
            metalness: 0.12,
            clearcoat: 0.45,
            clearcoatRoughness: 0.25,
          });

          const instAtoms = new THREE.InstancedMesh(
            sharedSphereGeo.clone(),
            atomMat,
            chainAtoms.length
          );

          chainAtoms.forEach((a, i) => {
            const rad = getElementRadius(a.element, renderStyle);
            _vec3A.set(a.x, a.y, a.z);
            _scale.setScalar(rad);
            _quat.identity();
            _mat4.compose(_vec3A, _quat, _scale);
            instAtoms.setMatrixAt(i, _mat4);
            _color.setHex(getAtomColorHex(a, cIdx, colorScheme));
            instAtoms.setColorAt(i, _color);
          });

          instAtoms.instanceMatrix.needsUpdate = true;
          if (instAtoms.instanceColor) instAtoms.instanceColor.needsUpdate = true;
          instAtoms.computeBoundingSphere();
          group.add(instAtoms);
          pickableMesh = instAtoms;
          pickAtoms = chainAtoms;
        }

        if (renderStyle === 'ball_stick') {
          const chainBonds = bonds.filter(
            (b) => atoms[b.a].chainId === chainId
          );
          if (chainBonds.length > 0) {
            const bondMat = new THREE.MeshStandardMaterial({
              color: 0x475569,
              roughness: 0.45,
              metalness: 0.35,
            });
            const instBonds = new THREE.InstancedMesh(
              sharedCylGeo.clone(),
              bondMat,
              chainBonds.length
            );

            chainBonds.forEach((b, i) => {
              const a1 = atoms[b.a];
              const a2 = atoms[b.b];
              _vec3A.set(a1.x, a1.y, a1.z);
              _vec3B.set(a2.x, a2.y, a2.z);
              _dir.subVectors(_vec3B, _vec3A);
              const len = _dir.length();
              if (len > 0.001) {
                _dir.divideScalar(len);
                _quat.setFromUnitVectors(_up, _dir);
              } else {
                _quat.identity();
              }
              _vec3A.add(_vec3B).multiplyScalar(0.5);
              _scale.set(1, len, 1);
              _mat4.compose(_vec3A, _quat, _scale);
              instBonds.setMatrixAt(i, _mat4);
            });
            instBonds.instanceMatrix.needsUpdate = true;
            instBonds.computeBoundingSphere();
            group.add(instBonds);
          }
        }
      }

      group.position
        .copy(centroid)
        .multiplyScalar(stateRef.current.explodeCurrent * 18);
      engine.proteinRoot.add(group);

      newChainNodes.push({
        chainId,
        group,
        explodeDir: centroid,
        pickableMesh,
        pickAtoms,
      });
    });

    sharedSphereGeo.dispose();
    sharedCylGeo.dispose();

    engine.chainNodes = newChainNodes;
    engine.proteinRoot.rotation.set(0, 0, 0);

    // Frame camera smoothly onto the new protein
    const camDist = Math.max(radius * 2.35, 28);
    engine.cameraGoalPos = new THREE.Vector3(
      camDist * 0.32,
      camDist * 0.24,
      camDist * 0.92
    );
    engine.cameraGoalTarget = new THREE.Vector3(0, 0, 0);

    if (engine.isSoftwareGl) {
      engine.camera.position.copy(engine.cameraGoalPos);
      engine.controls.target.copy(engine.cameraGoalTarget);
      engine.cameraGoalPos = null;
      engine.cameraGoalTarget = null;
    }

    engine.requestRender();
  }, [structure, renderStyle, colorScheme]);

  const applyCameraPreset = (preset: 'reset' | 'front' | 'top' | 'closeup') => {
    const engine = engineRef.current;
    if (!engine) return;
    const d = Math.max(engine.baseRadius * 2.35, 28);

    const pos =
      preset === 'top'
        ? new THREE.Vector3(0, d, 0.01)
        : preset === 'front'
          ? new THREE.Vector3(0, 0, d)
          : preset === 'closeup'
            ? new THREE.Vector3(d * 0.18, d * 0.12, d * 0.52)
            : new THREE.Vector3(d * 0.32, d * 0.24, d * 0.92);

    if (engine.isSoftwareGl) {
      engine.camera.position.copy(pos);
      engine.controls.target.set(0, 0, 0);
      engine.proteinRoot.rotation.set(0, 0, 0);
      engine.cameraGoalPos = null;
      engine.cameraGoalTarget = null;
    } else {
      engine.cameraGoalPos = pos;
      engine.cameraGoalTarget = new THREE.Vector3(0, 0, 0);
    }
    engine.requestRender();
  };

  return (
    <section
      aria-label="3D Protein Structure Viewport"
      className="relative flex-1 h-[560px] sm:h-[600px] lg:h-full min-h-[540px] bg-[#060906] overflow-hidden select-none"
    >
      {/* Dedicated empty Three.js WebGL mount container */}
      <div
        ref={mountRef}
        data-testid="protein-3d-canvas-container"
        data-protein-id={protein.id}
        data-render-style={renderStyle}
        data-color-scheme={colorScheme}
        className="absolute inset-0 w-full h-full"
      />

      {/* WebGL Context Lost Fallback */}
      {webglLost && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#060906]/95 p-6 text-center">
          <div className="max-w-md border border-[#222B22] bg-[#0D110D] p-6 rounded-lg">
            <h3 className="font-display text-lg font-semibold text-[#EDF2ED]">
              3D Graphics Context Suspended
            </h3>
            <p className="mt-2 text-sm text-[#94A394]">
              WebGL rendering paused by browser resource management. Reload or
              restore tab focus to resume interactive 3D inspection.
            </p>
          </div>
        </div>
      )}

      {/* Top-Right Quick Actions */}
      <div className="pointer-events-none absolute top-3 left-3 right-3 sm:top-4 sm:left-4 sm:right-4 z-10 flex flex-wrap items-start justify-end gap-2.5">
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => onToggleQueue(protein)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isInQueue
                ? 'bg-[#76B900]/15 border-[#76B900] text-[#A6E22E]'
                : 'bg-[#0D110D]/95 border-[#222E22] text-[#EDF2ED] hover:border-[#76B900]'
            }`}
          >
            {isInQueue ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            {isInQueue ? 'Queued' : 'Add to ZIP'}
          </button>

          <button
            type="button"
            onClick={() => onDownloadSinglePdb(protein)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-lg text-xs font-medium bg-[#0D110D]/95 border border-[#222E22] text-[#EDF2ED] hover:border-[#76B900] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#76B900]" />
            Save .PDB
          </button>
        </div>
      </div>

      {/* Selected Atom / Residue Inspector Callout (when clicked in 3D) */}
      {selectedAtom && (
        <div className="pointer-events-auto absolute top-32 right-4 z-10 bg-[#0B100B]/95 border border-[#2C3F19] rounded-lg px-3.5 py-2.5 text-xs">
          <div className="flex items-center justify-between gap-4">
            <span className="font-mono-tabular font-semibold text-[#A6E22E]">
              Chain {selectedAtom.chainId} · {selectedAtom.resName}{' '}
              {selectedAtom.resSeq}
            </span>
            <button
              type="button"
              onClick={() => setSelectedAtom(null)}
              aria-label="Close atom inspector"
              className="text-[#8C9B8C] hover:text-[#EDF2ED] cursor-pointer"
            >
              ×
            </button>
          </div>
          <div className="mt-1 font-mono-tabular text-[#94A394]">
            Atom {selectedAtom.name} ({selectedAtom.element}) ·{' '}
            {selectedAtom.secondaryStructure}
          </div>
          <div className="mt-0.5 font-mono-tabular text-[#697869]">
            XYZ ({selectedAtom.x.toFixed(1)}, {selectedAtom.y.toFixed(1)},{' '}
            {selectedAtom.z.toFixed(1)}) Å
          </div>
        </div>
      )}

      {/* Loading Indicator */}
      {loading && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-[#060806]/60">
          <div className="bg-[#0D110D] border border-[#2C3F19] rounded-lg px-5 py-3 text-sm font-medium text-[#EDF2ED]">
            Loading 3D coordinates for {protein.id}...
          </div>
        </div>
      )}

      {/* Bottom Control Dock */}
      <div className="absolute bottom-3 sm:bottom-4 left-1/2 -translate-x-1/2 z-20 w-[min(920px,95vw)]">

        <div className="bg-[#0B0F0B]/95 border border-[#212D21] rounded-xl p-3 flex flex-col gap-2.5 shadow-2xl">
          {/* Explode Chains, Spin & Camera Presets */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-[200px] flex-1 max-w-xs">
              <Layers className="w-3.5 h-3.5 text-[#76B900] shrink-0" />
              <label
                htmlFor="explode-chains-range"
                className="text-xs text-[#94A394] whitespace-nowrap"
              >
                Explode Subunits
              </label>
              <input
                id="explode-chains-range"
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={explodeFactor}
                onChange={(e) => onExplodeChange(Number(e.target.value))}
                className="nvidia-range flex-1"
              />
              <span className="font-mono-tabular text-xs text-[#A6E22E] w-9 text-right">
                {Math.round(explodeFactor * 100)}%
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => onAutoSpinChange(!autoSpin)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                  autoSpin
                    ? 'bg-[#76B900]/15 border-[#76B900] text-[#A6E22E]'
                    : 'bg-[#121812] border-[#212D21] text-[#9BA99B] hover:text-[#EDF2ED]'
                }`}
              >
                {autoSpin ? (
                  <Pause className="w-3 h-3" />
                ) : (
                  <Play className="w-3 h-3" />
                )}
                {autoSpin ? 'Pause Spin' : 'Auto Spin'}
              </button>

              <button
                type="button"
                onClick={() => applyCameraPreset('front')}
                className="px-2.5 py-1.5 rounded-md text-xs font-medium bg-[#121812] border border-[#212D21] text-[#9BA99B] hover:text-[#EDF2ED] hover:border-[#76B900] transition-colors whitespace-nowrap cursor-pointer"
              >
                Front
              </button>
              <button
                type="button"
                onClick={() => applyCameraPreset('top')}
                className="px-2.5 py-1.5 rounded-md text-xs font-medium bg-[#121812] border border-[#212D21] text-[#9BA99B] hover:text-[#EDF2ED] hover:border-[#76B900] transition-colors whitespace-nowrap cursor-pointer"
              >
                Top
              </button>
              <button
                type="button"
                onClick={() => applyCameraPreset('closeup')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium bg-[#121812] border border-[#212D21] text-[#9BA99B] hover:text-[#EDF2ED] hover:border-[#76B900] transition-colors whitespace-nowrap cursor-pointer"
              >
                <Crosshair className="w-3 h-3" />
                Close-Up
              </button>
              <button
                type="button"
                onClick={() => applyCameraPreset('reset')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium bg-[#121812] border border-[#212D21] text-[#9BA99B] hover:text-[#EDF2ED] hover:border-[#76B900] transition-colors whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
