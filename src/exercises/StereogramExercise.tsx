import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { AlertTriangle } from 'lucide-react';
import type { ExerciseProps, ExerciseStageMode, ThemeMode } from '../types/vision';
import {
  loadStereogramPrefs,
  saveStereogramPrefs,
} from '../store/storage';
import { ExerciseWallClock } from './exerciseClock';
import {
  clamp01,
  easeFluidOut,
  easeOrganicBloom,
  easeSmoother,
  lerp,
  windowEase,
} from './morphMath';
import './trainersB.css';

type StereogramSubMode = 'two-dot' | 'sirds';
type SirdsShape = 'sphere' | 'wave';

const MIN_DOT_SPACING_PX = 100;
const ABSOLUTE_MAX_DOT_SPACING_PX = 480;
const DEFAULT_MORPH_MS = 1_800;

function computeMaxDotSpacingPx(viewportWidth: number): number {
  return Math.max(
    220,
    Math.min(ABSOLUTE_MAX_DOT_SPACING_PX, Math.round(viewportWidth * 0.36)),
  );
}

const SIRDS_CELL_SIZE = 2;
const SIRDS_GRID_W = 380;
const SIRDS_GRID_H = 180;
const SIRDS_CANVAS_W = SIRDS_GRID_W * SIRDS_CELL_SIZE; // 760
const SIRDS_CANVAS_H = SIRDS_GRID_H * SIRDS_CELL_SIZE; // 360
const SIRDS_STRIP_CELLS = 54;
const SIRDS_MAX_SHIFT_CELLS = 12;
const SIRDS_GUIDE_SPACING_PCT = (SIRDS_STRIP_CELLS / SIRDS_GRID_W) * 100;

const DAY_PALETTE: ReadonlyArray<readonly [number, number, number]> = [
  [230, 236, 227],
  [201, 218, 205],
  [155, 187, 174],
  [99, 148, 133],
  [59, 116, 101],
  [39, 87, 75],
];

const NIGHT_PALETTE: ReadonlyArray<readonly [number, number, number]> = [
  [43, 48, 45],
  [57, 67, 62],
  [76, 94, 86],
  [96, 126, 114],
  [120, 158, 143],
  [149, 185, 170],
];

function computeDepth(nx: number, ny: number, shape: SirdsShape): number {
  const ax = nx * 1.72;
  const ay = ny;
  const r = Math.hypot(ax, ay);

  if (shape === 'sphere') {
    const domeRadius = 0.56;
    const dome =
      r < domeRadius ? Math.sqrt(Math.max(0, 1 - (r / domeRadius) * (r / domeRadius))) * 0.92 : 0;

    const ringCenter = 0.8;
    const ringHalfWidth = 0.16;
    const distToRing = Math.abs(r - ringCenter);
    const ring =
      distToRing < ringHalfWidth
        ? Math.cos((distToRing / ringHalfWidth) * (Math.PI / 2)) * 0.44
        : 0;

    return Math.min(1, Math.max(dome, ring));
  }

  const envelope = Math.exp(-r * r * 1.4);
  const wave = 0.5 + 0.5 * Math.cos(r * Math.PI * 3.2);
  return Math.min(1, Math.max(0, envelope * (0.28 + 0.72 * wave)));
}

function renderSirdsCanvas(canvas: HTMLCanvasElement, theme: ThemeMode, shape: SirdsShape): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return;
  }

  const palette = theme === 'night' ? NIGHT_PALETTE : DAY_PALETTE;
  const imageData = ctx.createImageData(SIRDS_CANVAS_W, SIRDS_CANVAS_H);
  const pixels = imageData.data;

  let seed = shape === 'sphere' ? 0x51a3c9e1 : 0x2f7d4b19;
  const nextRand = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const same = new Int32Array(SIRDS_GRID_W);
  const colorIdx = new Uint8Array(SIRDS_GRID_W);

  for (let gy = 0; gy < SIRDS_GRID_H; gy += 1) {
    const ny = (gy / (SIRDS_GRID_H - 1)) * 2 - 1;

    for (let gx = 0; gx < SIRDS_GRID_W; gx += 1) {
      same[gx] = gx;
    }

    for (let gx = 0; gx < SIRDS_GRID_W; gx += 1) {
      const nx = (gx / (SIRDS_GRID_W - 1)) * 2 - 1;
      const depth = computeDepth(nx, ny, shape);
      const sep = Math.round(SIRDS_STRIP_CELLS - depth * SIRDS_MAX_SHIFT_CELLS);
      const left = gx - Math.floor(sep / 2);
      const right = left + sep;

      if (left >= 0 && right < SIRDS_GRID_W) {
        let l = left;
        let r = right;
        while (same[l] !== l && same[l] !== r) {
          if (same[l] < r) {
            l = same[l];
          } else {
            const next = same[l];
            same[l] = r;
            l = r;
            r = next;
          }
        }
        same[l] = r;
      }
    }

    for (let gx = SIRDS_GRID_W - 1; gx >= 0; gx -= 1) {
      if (same[gx] === gx) {
        colorIdx[gx] = Math.floor(nextRand() * palette.length);
      } else {
        colorIdx[gx] = colorIdx[same[gx]];
      }
    }

    for (let gx = 0; gx < SIRDS_GRID_W; gx += 1) {
      const [r, g, b] = palette[colorIdx[gx]];
      const baseX = gx * SIRDS_CELL_SIZE;
      const baseY = gy * SIRDS_CELL_SIZE;

      for (let dy = 0; dy < SIRDS_CELL_SIZE; dy += 1) {
        const rowOffset = (baseY + dy) * SIRDS_CANVAS_W;
        for (let dx = 0; dx < SIRDS_CELL_SIZE; dx += 1) {
          const offset = (rowOffset + baseX + dx) * 4;
          pixels[offset] = r;
          pixels[offset + 1] = g;
          pixels[offset + 2] = b;
          pixels[offset + 3] = 255;
        }
      }
    }
  }

  ctx.putImageData(imageData, 0, 0);
}

const OphthalmicRingTarget: React.FC = () => (
  <svg
    className="sg-ring-svg"
    viewBox="0 0 88 88"
    preserveAspectRatio="xMidYMid meet"
    aria-hidden="true"
  >
    <circle className="sg-ring-outer" cx="44" cy="44" r="36" />
    <circle className="sg-ring-inner" cx="44" cy="44" r="19" />
    <line className="sg-ring-tick" x1="44" y1="12" x2="44" y2="21" />
    <line className="sg-ring-tick" x1="44" y1="67" x2="44" y2="76" />
    <line className="sg-ring-tick" x1="12" y1="44" x2="21" y2="44" />
    <line className="sg-ring-tick" x1="67" y1="44" x2="76" y2="44" />
    <circle className="sg-ring-center" cx="44" cy="44" r="2.6" />
  </svg>
);

export const StereogramExercise: React.FC<ExerciseProps> = ({
  durationSec,
  isPaused,
  theme,
  onComplete,
  stageMode = 'active',
  morphDurationMs = DEFAULT_MORPH_MS,
}) => {
  const totalMs = Math.max(1_000, durationSec * 1_000);
  const effectiveMorphMs = Math.max(250, morphDurationMs);

  const initialPrefsRef = useRef(loadStereogramPrefs());
  const [maxSpacingPx, setMaxSpacingPx] = useState<number>(() =>
    computeMaxDotSpacingPx(
      typeof window !== 'undefined' ? window.innerWidth : 1280,
    ),
  );
  const [subMode, setSubMode] = useState<StereogramSubMode>(
    () => initialPrefsRef.current.subMode,
  );
  const [dotSpacingPx, setDotSpacingPx] = useState<number>(() =>
    Math.min(
      computeMaxDotSpacingPx(
        typeof window !== 'undefined' ? window.innerWidth : 1280,
      ),
      Math.max(MIN_DOT_SPACING_PX, initialPrefsRef.current.dotSpacingPx),
    ),
  );
  const [sirdsShape, setSirdsShape] = useState<SirdsShape>(
    () => initialPrefsRef.current.sirdsShape,
  );

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const focalDotRef = useRef<HTMLDivElement | null>(null);
  const leftSplitDotRef = useRef<HTMLDivElement | null>(null);
  const rightSplitDotRef = useRef<HTMLDivElement | null>(null);
  const leftDotRef = useRef<HTMLDivElement | null>(null);
  const rightDotRef = useRef<HTMLDivElement | null>(null);
  const leftHaloRef = useRef<HTMLDivElement | null>(null);
  const rightHaloRef = useRef<HTMLDivElement | null>(null);
  const alignTicksRef = useRef<HTMLDivElement | null>(null);
  const twoDotCueRef = useRef<HTMLParagraphElement | null>(null);
  const sirdsMorphRef = useRef<HTMLDivElement | null>(null);
  const footerStackRef = useRef<HTMLDivElement | null>(null);
  const remainingTextRef = useRef<HTMLSpanElement | null>(null);
  const edgeWrapRef = useRef<HTMLDivElement | null>(null);
  const edgeFillRef = useRef<HTMLDivElement | null>(null);

  const activeClockRef = useRef<ExerciseWallClock>(new ExerciseWallClock());
  const morphClockRef = useRef<ExerciseWallClock>(new ExerciseWallClock());
  const elapsedMsRef = useRef<number>(0);
  const lastDampMsRef = useRef<number | null>(null);
  const completedRef = useRef<boolean>(false);
  const lastRemainingSecRef = useRef<number>(durationSec);
  const lastEdgeUpdateMsRef = useRef<number>(0);

  const targetHalfSpacingRef = useRef<number>(dotSpacingPx / 2);
  const currentHalfSpacingRef = useRef<number>(dotSpacingPx / 2);

  const subModeRef = useRef<StereogramSubMode>(subMode);
  subModeRef.current = subMode;

  const sirdsShapeRef = useRef<SirdsShape>(sirdsShape);
  sirdsShapeRef.current = sirdsShape;

  const stageModeRef = useRef<ExerciseStageMode>(stageMode);
  const morphDurMsRef = useRef<number>(effectiveMorphMs);
  const outroSubModeRef = useRef<StereogramSubMode>('two-dot');
  const sirdsGuideOriginRef = useRef<{ halfX: number; offsetY: number }>({
    halfX: 52,
    offsetY: 165,
  });

  const isPausedRef = useRef<boolean>(isPaused);
  const onCompleteRef = useRef(onComplete);
  isPausedRef.current = isPaused;
  onCompleteRef.current = onComplete;

  useEffect(() => {
    targetHalfSpacingRef.current = dotSpacingPx / 2;
  }, [dotSpacingPx]);

  const updateSubMode = useCallback((nextMode: StereogramSubMode) => {
    setSubMode(nextMode);
    saveStereogramPrefs({
      dotSpacingPx: Math.round(targetHalfSpacingRef.current * 2),
      subMode: nextMode,
      sirdsShape: sirdsShapeRef.current,
    });
  }, []);

  const updateSirdsShape = useCallback((nextShape: SirdsShape) => {
    setSirdsShape(nextShape);
    saveStereogramPrefs({
      dotSpacingPx: Math.round(targetHalfSpacingRef.current * 2),
      subMode: subModeRef.current,
      sirdsShape: nextShape,
    });
  }, []);

  const updateDotSpacing = useCallback((nextSpacing: number) => {
    setDotSpacingPx(nextSpacing);
    saveStereogramPrefs({
      dotSpacingPx: nextSpacing,
      subMode: subModeRef.current,
      sirdsShape: sirdsShapeRef.current,
    });
  }, []);

  // Dynamically adapt max spacing bound when display resolution / fullscreen changes
  // without overwriting the user's saved wide-monitor preference
  useEffect(() => {
    const handleResize = () => {
      const nextMax = computeMaxDotSpacingPx(window.innerWidth);
      setMaxSpacingPx(nextMax);
      const saved = loadStereogramPrefs().dotSpacingPx;
      setDotSpacingPx(Math.min(nextMax, Math.max(MIN_DOT_SPACING_PX, saved)));
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const setFocalDot = useCallback((scale: number, opacity: number) => {
    if (!focalDotRef.current) return;
    focalDotRef.current.style.opacity = clamp01(opacity).toFixed(3);
    focalDotRef.current.style.transform = `translate3d(-50%, -50%, 0) scale(${scale.toFixed(4)})`;
  }, []);

  const setSplitDots = useCallback(
    (offsetX: number, offsetY: number, scale: number, opacity: number) => {
      const op = clamp01(opacity).toFixed(3);
      const s = scale.toFixed(4);
      const x = offsetX.toFixed(2);
      const y = offsetY.toFixed(2);
      if (leftSplitDotRef.current) {
        leftSplitDotRef.current.style.opacity = op;
        leftSplitDotRef.current.style.transform = `translate3d(calc(-50% - ${x}px), calc(-50% + ${y}px), 0) scale(${s})`;
      }
      if (rightSplitDotRef.current) {
        rightSplitDotRef.current.style.opacity = op;
        rightSplitDotRef.current.style.transform = `translate3d(calc(-50% + ${x}px), calc(-50% + ${y}px), 0) scale(${s})`;
      }
    },
    [],
  );

  const setCalibrationRings = useCallback(
    (offsetX: number, scale: number, opacity: number, haloScale: number, haloOp: number) => {
      const op = clamp01(opacity).toFixed(3);
      const s = scale.toFixed(4);
      const x = offsetX.toFixed(2);
      if (leftDotRef.current) {
        leftDotRef.current.style.opacity = op;
        leftDotRef.current.style.transform = `translate3d(calc(-50% - ${x}px), -50%, 0) scale(${s})`;
      }
      if (rightDotRef.current) {
        rightDotRef.current.style.opacity = op;
        rightDotRef.current.style.transform = `translate3d(calc(-50% + ${x}px), -50%, 0) scale(${s})`;
      }
      const hS = `scale(${haloScale.toFixed(4)})`;
      const hO = clamp01(haloOp).toFixed(3);
      if (leftHaloRef.current) {
        leftHaloRef.current.style.transform = hS;
        leftHaloRef.current.style.opacity = hO;
      }
      if (rightHaloRef.current) {
        rightHaloRef.current.style.transform = hS;
        rightHaloRef.current.style.opacity = hO;
      }
    },
    [],
  );

  const setChrome = useCallback((opacity: number, shiftY: number) => {
    const op = clamp01(opacity).toFixed(3);
    const y = shiftY.toFixed(2);
    if (alignTicksRef.current) {
      alignTicksRef.current.style.opacity = (clamp01(opacity) * 0.82).toFixed(3);
    }
    if (twoDotCueRef.current) {
      twoDotCueRef.current.style.opacity = op;
      twoDotCueRef.current.style.transform = `translate3d(-50%, ${y}px, 0)`;
    }
    if (footerStackRef.current) {
      footerStackRef.current.style.opacity = op;
      footerStackRef.current.style.transform = `translate3d(-50%, ${y}px, 0)`;
    }
    if (edgeWrapRef.current) {
      edgeWrapRef.current.style.opacity = op;
    }
  }, []);

  /**
   * Intro choreography (Clean Mitosis Split -> Precision Calibration Rings Bloom):
   * 0%–14%  Center 24px dot softly breathes in anticipation
   * 8%–48%  Two clean crisp dots split cleanly horizontally from (50vw, 50vh) -> ±halfSpacing
   * 40%–86% Once separated (zero overlap!), precision concentric rings bloom around each dot
   * 68%–100% Alignment pips, single-line cue & bottom dock float softly into view
   */
  const applyIntroFrame = useCallback(
    (t: number) => {
      const halfSpacing = currentHalfSpacingRef.current;

      // 1. Center dot softens & hands off to the splitting twin dots
      const preBreath = 1 + 0.065 * Math.sin(windowEase(t, 0, 0.22, easeFluidOut) * Math.PI);
      const centerFade = 1 - windowEase(t, 0.1, 0.3, easeSmoother);
      setFocalDot(preBreath * lerp(0.86, 1, centerFade), centerFade);

      // 2. Clean twin dots glide horizontally apart to exact ±halfSpacing
      const splitT = windowEase(t, 0.08, 0.5, easeFluidOut);
      const offsetX = halfSpacing * splitT;
      const splitAppear = windowEase(t, 0.08, 0.22, easeFluidOut);
      const splitHandOff = 1 - windowEase(t, 0.44, 0.72, easeSmoother);
      const splitScale = lerp(0.32, 1, splitHandOff);
      setSplitDots(offsetX, 0, splitScale, splitAppear * splitHandOff);

      // 3. After separation, concentric calibration rings bloom organically around each dot
      const ringBloom = windowEase(t, 0.4, 0.86, easeOrganicBloom);
      const ringOp = windowEase(t, 0.4, 0.66, easeFluidOut);
      setCalibrationRings(
        offsetX,
        lerp(0.24, 1, ringBloom),
        ringOp,
        lerp(0.85, 0.94, ringOp),
        0.38 * ringOp,
      );

      // 4. SIRDS ready cleanly in background panel
      if (sirdsMorphRef.current) {
        sirdsMorphRef.current.style.opacity = '1';
        sirdsMorphRef.current.style.transform = 'scale(1)';
      }

      // 5. Chrome floats in quietly
      const uiT = windowEase(t, 0.68, 1.0, easeFluidOut);
      setChrome(uiT, (1 - uiT) * 8);
    },
    [setCalibrationRings, setChrome, setFocalDot, setSplitDots],
  );

  /**
   * Outro choreography (Sub-mode Aware):
   * - two-dot: Rings fold back into twin dots -> twins glide together & fuse into 24px Center Focal Dot
   * - sirds:   Canvas softens gracefully in place while top twin fusion guides arc down & fuse at center
   */
  const applyOutroFrame = useCallback(
    (t: number) => {
      const uiFade = 1 - windowEase(t, 0.0, 0.3, easeSmoother);
      setChrome(uiFade, (1 - uiFade) * 6);

      if (outroSubModeRef.current === 'two-dot') {
        const halfSpacing = currentHalfSpacingRef.current;

        // 1. Calibration rings fold neatly back into their centers
        const ringRemain = 1 - windowEase(t, 0.06, 0.46, easeSmoother);
        const mergeT = windowEase(t, 0.4, 0.86, easeSmoother);
        const offsetX = halfSpacing * (1 - mergeT);

        setCalibrationRings(
          offsetX,
          lerp(0.24, 1, ringRemain),
          ringRemain,
          0.94,
          0.38 * ringRemain,
        );

        // 2. Clean twin dots emerge from ring centers and glide horizontally together to fuse
        const dotAppear = windowEase(t, 0.16, 0.44, easeFluidOut);
        const dotDissolveAtFuse = 1 - windowEase(t, 0.74, 0.94, easeSmoother);
        const splitScale = lerp(0.36, 1, dotAppear) * lerp(0.86, 1, dotDissolveAtFuse);
        setSplitDots(offsetX, 0, splitScale, dotAppear * dotDissolveAtFuse);

        // 3. Canonical 24px Center Focal Dot blooms cleanly at fusion moment
        const centerBloom = windowEase(t, 0.72, 0.98, easeFluidOut);
        setFocalDot(lerp(0.84, 1, centerBloom), centerBloom);
      } else {
        // SIRDS outro: graceful in-place fade (no ugly pixelated box-crush!)
        const canvasFade = 1 - windowEase(t, 0.0, 0.54, easeSmoother);
        if (sirdsMorphRef.current) {
          sirdsMorphRef.current.style.opacity = canvasFade.toFixed(3);
          sirdsMorphRef.current.style.transform = `scale(${lerp(0.96, 1, canvasFade).toFixed(4)})`;
        }
        setCalibrationRings(currentHalfSpacingRef.current, 1, 0, 1, 0);

        // Twin fusion dots arc smoothly downward & inward from guide dots to exact (50vw, 50vh)
        const { halfX, offsetY } = sirdsGuideOriginRef.current;
        const arcT = windowEase(t, 0.12, 0.86, easeSmoother);
        const curX = lerp(halfX, 0, arcT);
        // Gentle curved descent into center (y goes from -offsetY -> 0)
        const curY = lerp(-offsetY, 0, Math.pow(arcT, 0.85));
        const dotAppear = windowEase(t, 0.08, 0.28, easeFluidOut);
        const dotFuseOut = 1 - windowEase(t, 0.74, 0.94, easeSmoother);
        setSplitDots(curX, curY, lerp(0.75, 1, dotAppear), dotAppear * dotFuseOut);

        const centerBloom = windowEase(t, 0.72, 0.98, easeFluidOut);
        setFocalDot(lerp(0.84, 1, centerBloom), centerBloom);
      }
    },
    [setCalibrationRings, setChrome, setFocalDot, setSplitDots],
  );

  // Sync stageMode transitions synchronously before paint (zero 1-frame flash)
  useLayoutEffect(() => {
    const prevMode = stageModeRef.current;
    stageModeRef.current = stageMode;
    morphDurMsRef.current = effectiveMorphMs;

    if (stageMode === 'intro') {
      activeClockRef.current.freeze();
      morphClockRef.current.reset(0);
      applyIntroFrame(0);
    } else if (stageMode === 'outro' && prevMode !== 'outro') {
      activeClockRef.current.freeze();
      morphClockRef.current.reset(0);
      outroSubModeRef.current = subModeRef.current;

      // Capture approximate top fusion-guide dot position relative to viewport center for SIRDS outro
      if (canvasRef.current) {
        const rect = canvasRef.current.getBoundingClientRect();
        const halfX = Math.max(36, (rect.width * (SIRDS_GUIDE_SPACING_PCT / 100)) * 0.5);
        const offsetY = Math.max(80, rect.height * 0.5 + 22);
        sirdsGuideOriginRef.current = { halfX, offsetY };
      }
    } else if (stageMode === 'active') {
      morphClockRef.current.freeze();
      setFocalDot(1, 0);
      setSplitDots(currentHalfSpacingRef.current, 0, 0.3, 0);
      setCalibrationRings(currentHalfSpacingRef.current, 1, 1, 0.94, 0.38);
      if (sirdsMorphRef.current) {
        sirdsMorphRef.current.style.opacity = '1';
        sirdsMorphRef.current.style.transform = 'scale(1)';
      }
      setChrome(1, 0);
    }
  }, [
    stageMode,
    effectiveMorphMs,
    applyIntroFrame,
    setFocalDot,
    setSplitDots,
    setCalibrationRings,
    setChrome,
  ]);

  useEffect(() => {
    activeClockRef.current.reset(0);
    morphClockRef.current.reset(0);
    elapsedMsRef.current = 0;
    lastDampMsRef.current = null;
    completedRef.current = false;
    lastRemainingSecRef.current = durationSec;
    lastEdgeUpdateMsRef.current = 0;
    if (remainingTextRef.current) {
      remainingTextRef.current.textContent = `${durationSec}s`;
    }

    if (edgeFillRef.current) {
      edgeFillRef.current.style.transform = 'scaleX(0)';
    }

    if (stageModeRef.current === 'intro') {
      applyIntroFrame(0);
    } else if (stageModeRef.current === 'active') {
      setFocalDot(1, 0);
      setSplitDots(currentHalfSpacingRef.current, 0, 0.3, 0);
      setCalibrationRings(currentHalfSpacingRef.current, 1, 1, 0.94, 0.38);
      setChrome(1, 0);
    }

    let rafId = 0;

    const advanceActiveLogic = (nowMs: number): number => {
      const running =
        stageModeRef.current === 'active' &&
        !isPausedRef.current &&
        !completedRef.current;
      const currentElapsed = Math.min(
        totalMs,
        activeClockRef.current.sampleMs(running, nowMs),
      );
      elapsedMsRef.current = currentElapsed;

      if (!running || completedRef.current) {
        return currentElapsed;
      }

      const nextRem = Math.max(0, Math.ceil((totalMs - currentElapsed) / 1_000));
      if (nextRem !== lastRemainingSecRef.current) {
        lastRemainingSecRef.current = nextRem;
        if (remainingTextRef.current) {
          remainingTextRef.current.textContent = `${nextRem}s`;
        }
      }

      if (currentElapsed >= totalMs) {
        if (edgeFillRef.current) {
          edgeFillRef.current.style.transform = 'scaleX(1)';
        }
        completedRef.current = true;
        activeClockRef.current.freeze(nowMs);
        onCompleteRef.current();
      }

      return currentElapsed;
    };

    const tick = (now: number) => {
      const dtSec =
        lastDampMsRef.current !== null && !isPausedRef.current
          ? Math.min(0.1, Math.max(0, (now - lastDampMsRef.current) / 1_000))
          : 0;
      lastDampMsRef.current = now;

      if (dtSec > 0) {
        const lerpAlpha = 1 - Math.exp(-dtSec * 14);
        currentHalfSpacingRef.current +=
          (targetHalfSpacingRef.current - currentHalfSpacingRef.current) * lerpAlpha;
        if (Math.abs(targetHalfSpacingRef.current - currentHalfSpacingRef.current) < 0.05) {
          currentHalfSpacingRef.current = targetHalfSpacingRef.current;
        }
      }

      const mode = stageModeRef.current;

      if (mode === 'intro') {
        activeClockRef.current.freeze(now);
        const morphElapsedMs = morphClockRef.current.sampleMs(!isPausedRef.current, now);
        const t = morphDurMsRef.current > 0 ? morphElapsedMs / morphDurMsRef.current : 1;
        applyIntroFrame(clamp01(t));
        rafId = window.requestAnimationFrame(tick);
        return;
      }

      if (mode === 'outro') {
        activeClockRef.current.freeze(now);
        const morphElapsedMs = morphClockRef.current.sampleMs(!isPausedRef.current, now);
        const t = morphDurMsRef.current > 0 ? morphElapsedMs / morphDurMsRef.current : 1;
        applyOutroFrame(clamp01(t));
        rafId = window.requestAnimationFrame(tick);
        return;
      }

      const currentElapsed = advanceActiveLogic(now);
      if (!completedRef.current) {
        if (edgeFillRef.current && now - lastEdgeUpdateMsRef.current >= 66) {
          lastEdgeUpdateMsRef.current = now;
          const progress = Math.min(1, Math.max(0, currentElapsed / totalMs));
          edgeFillRef.current.style.transform = `scaleX(${progress.toFixed(4)})`;
        }

        const wave = 0.5 + 0.5 * Math.sin((currentElapsed / 1_000) * 1.14);
        const haloScale = 0.94 + wave * 0.16;
        const haloOp = 0.38 + wave * 0.34;
        setCalibrationRings(currentHalfSpacingRef.current, 1, 1, haloScale, haloOp);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    const heartbeatId = window.setInterval(() => {
      if (stageModeRef.current === 'active') {
        advanceActiveLogic(performance.now());
      }
    }, 250);

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearInterval(heartbeatId);
    };
  }, [
    totalMs,
    durationSec,
    applyIntroFrame,
    applyOutroFrame,
    setFocalDot,
    setSplitDots,
    setCalibrationRings,
    setChrome,
  ]);

  // Keep SIRDS canvas pre-rendered so mode switching is instant & silky
  useEffect(() => {
    if (!canvasRef.current) {
      return;
    }
    renderSirdsCanvas(canvasRef.current, theme, sirdsShape);
  }, [theme, sirdsShape]);

  const isTwoDot = subMode === 'two-dot';

  return (
    <div className="tb-stage sg-stage" data-theme={theme}>
      {/* Canonical 24px Center Focal Dot at exact (50vw, 50vh) */}
      <div ref={focalDotRef} className="tb-focal-dot-layer" aria-hidden="true">
        <span className="tb-focal-dot-halo" />
        <span className="tb-focal-dot-core">
          <span className="tb-focal-dot-pinpoint" />
        </span>
      </div>

      {/* Clean twin split/merge dots used during intro mitosis & outro fusion */}
      <div ref={leftSplitDotRef} className="sg-split-dot" aria-hidden="true">
        <span className="sg-split-dot-halo" />
        <span className="sg-split-dot-core">
          <span className="sg-split-dot-pinpoint" />
        </span>
      </div>
      <div ref={rightSplitDotRef} className="sg-split-dot" aria-hidden="true">
        <span className="sg-split-dot-halo" />
        <span className="sg-split-dot-core">
          <span className="sg-split-dot-pinpoint" />
        </span>
      </div>

      {/* Completely seamless borderless visual stage anchored to exact (50vw, 50vh) */}
      <div className="sg-body">
        <div
          className={`sg-mode-panel ${
            isTwoDot ? 'sg-mode-panel--active' : 'sg-mode-panel--inactive'
          }`}
          aria-hidden={!isTwoDot}
        >
          <div ref={alignTicksRef} className="sg-align-ticks" aria-hidden="true">
            <span className="sg-align-pip" />
            <span className="sg-align-pip-center" />
            <span className="sg-align-pip" />
          </div>

          <div
            className="sg-dots-row"
            aria-label={`左右融合圆环，中心间距 ${dotSpacingPx} 像素`}
          >
            <div ref={leftDotRef} className="sg-dot-node">
              <div ref={leftHaloRef} className="sg-dot-halo" aria-hidden="true" />
              <OphthalmicRingTarget />
            </div>
            <div ref={rightDotRef} className="sg-dot-node">
              <div ref={rightHaloRef} className="sg-dot-halo" aria-hidden="true" />
              <OphthalmicRingTarget />
            </div>
          </div>

          <p ref={twoDotCueRef} className="sg-cue-line sg-twodot-cue">
            放松双眼望向屏幕后方，让左右圆环融合成中间第 3 个清晰圆环
          </p>
        </div>

        <div
          className={`sg-mode-panel ${
            !isTwoDot ? 'sg-mode-panel--active' : 'sg-mode-panel--inactive'
          }`}
          aria-hidden={isTwoDot}
        >
          <div className="sg-sirds-anchor">
            <div ref={sirdsMorphRef} className="sg-sirds-morph">
              <div
                className="sg-fusion-guides"
                style={{ columnGap: `calc(${SIRDS_GUIDE_SPACING_PCT.toFixed(2)}% - 14px)` }}
                aria-hidden="true"
              >
                <span className="sg-fusion-dot" />
                <span className="sg-fusion-dot" />
              </div>

              <canvas
                ref={canvasRef}
                width={SIRDS_CANVAS_W}
                height={SIRDS_CANVAS_H}
                className="sg-sirds-canvas"
                aria-label={
                  sirdsShape === 'sphere'
                    ? '柔光随机点立体图：中央悬浮同心球环'
                    : '柔光随机点立体图：中央柔和同心波纹'
                }
              />

              <p className="sg-cue-line">
                先用平行眼将上方两点融合成 3 点，再缓慢下移视线感受立体景深
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Quiet safety reminder + compact floating bottom-center dock */}
      <div ref={footerStackRef} className="sg-footer-stack">
        <div className="sg-safety-note" role="note">
          <AlertTriangle size={13} aria-hidden="true" />
          <span>若感头晕或眼胀请立即停止</span>
        </div>

        <div className="tb-floating-dock">
          <div className="sg-dock-pills" role="group" aria-label="训练子模式">
            <button
              type="button"
              className={`sg-dock-btn ${isTwoDot ? 'is-active' : ''}`}
              aria-pressed={isTwoDot}
              onClick={() => updateSubMode('two-dot')}
            >
              双点融合
            </button>
            <button
              type="button"
              className={`sg-dock-btn ${!isTwoDot ? 'is-active' : ''}`}
              aria-pressed={!isTwoDot}
              onClick={() => updateSubMode('sirds')}
            >
              随机点立体图
            </button>
          </div>

          <span className="tb-dock-divider" aria-hidden="true" />

          {isTwoDot ? (
            <label className="sg-dock-slider-wrap">
              <span>间距</span>
              <input
                type="range"
                className="sg-dock-slider"
                min={MIN_DOT_SPACING_PX}
                max={maxSpacingPx}
                step={1}
                value={dotSpacingPx}
                onChange={(e) => updateDotSpacing(Number(e.target.value))}
                aria-label="调整左右圆环水平间距"
              />
              <span className="sg-dock-slider-val">{dotSpacingPx}px</span>
            </label>
          ) : (
            <div className="sg-dock-pills" role="group" aria-label="立体图图案">
              <button
                type="button"
                className={`sg-dock-btn ${sirdsShape === 'sphere' ? 'is-active' : ''}`}
                aria-pressed={sirdsShape === 'sphere'}
                onClick={() => updateSirdsShape('sphere')}
              >
                悬浮球环
              </button>
              <button
                type="button"
                className={`sg-dock-btn ${sirdsShape === 'wave' ? 'is-active' : ''}`}
                aria-pressed={sirdsShape === 'wave'}
                onClick={() => updateSirdsShape('wave')}
              >
                静波涟漪
              </button>
            </div>
          )}

          <span className="tb-dock-divider" aria-hidden="true" />

          <span className="tb-dock-timer">
            {isPaused ? '已暂停 · ' : ''}
            <span ref={remainingTextRef}>{durationSec}s</span>
          </span>
        </div>
      </div>

      {/* Thin 2px bottom edge progress bar */}
      <div ref={edgeWrapRef} className="tb-edge-progress" aria-hidden="true">
        <div ref={edgeFillRef} className="tb-edge-progress-fill" />
      </div>
    </div>
  );
};
