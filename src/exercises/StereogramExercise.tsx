import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import type { ExerciseProps, ThemeMode } from '../types/vision';
import './trainersB.css';

type StereogramSubMode = 'two-dot' | 'sirds';
type SirdsShape = 'sphere' | 'wave';

const DEFAULT_DOT_SPACING_PX = 148;
const MIN_DOT_SPACING_PX = 100;
const MAX_DOT_SPACING_PX = 220;

// Generous SIRDS canvas (760x360 rendered from crisp 2x2 grain blocks -> 380x180 logical grid)
const SIRDS_CELL_SIZE = 2;
const SIRDS_GRID_W = 380;
const SIRDS_GRID_H = 180;
const SIRDS_CANVAS_W = SIRDS_GRID_W * SIRDS_CELL_SIZE; // 760
const SIRDS_CANVAS_H = SIRDS_GRID_H * SIRDS_CELL_SIZE; // 360
const SIRDS_STRIP_CELLS = 54; // 108px repeat period at 760px width (ideal parallel-eye spacing)
const SIRDS_MAX_SHIFT_CELLS = 12; // 24px gentle floating depth
const SIRDS_GUIDE_SPACING_PCT = (SIRDS_STRIP_CELLS / SIRDS_GRID_W) * 100;

// Low-glare ophthalmic sage/teal palettes (zero pure white or black)
const DAY_PALETTE: ReadonlyArray<readonly [number, number, number]> = [
  [230, 236, 227], // #E6ECE3 soft sage mist
  [201, 218, 205], // #C9DACD light moss
  [155, 187, 174], // #9BBBAE muted eucalyptus
  [99, 148, 133], // #639485 calm sage teal
  [59, 116, 101], // #3B7465 ophthalmic teal
  [39, 87, 75], // #27574B deep forest accent
];

const NIGHT_PALETTE: ReadonlyArray<readonly [number, number, number]> = [
  [43, 48, 45], // #2B302D warm charcoal
  [57, 67, 62], // #39433E muted slate moss
  [76, 94, 86], // #4C5E56 dark eucalyptus
  [96, 126, 114], // #607E72 calm night sage
  [120, 158, 143], // #789E8F soft night teal
  [149, 185, 170], // #95B9AA gentle sage highlight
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

  // Deterministic PRNG (Mulberry32) for clean, balanced low-glare grain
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
  <svg className="sg-ring-svg" viewBox="0 0 88 88" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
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
}) => {
  const totalMs = Math.max(1_000, durationSec * 1_000);

  const [subMode, setSubMode] = useState<StereogramSubMode>('two-dot');
  const [dotSpacingPx, setDotSpacingPx] = useState<number>(DEFAULT_DOT_SPACING_PX);
  const [sirdsShape, setSirdsShape] = useState<SirdsShape>('sphere');
  const [remainingSec, setRemainingSec] = useState<number>(durationSec);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  // Direct DOM refs updated inside rAF (zero 60Hz React re-renders)
  const edgeFillRef = useRef<HTMLDivElement | null>(null);
  const leftHaloRef = useRef<HTMLDivElement | null>(null);
  const rightHaloRef = useRef<HTMLDivElement | null>(null);

  const elapsedMsRef = useRef<number>(0);
  const lastWallTimeRef = useRef<number | null>(null);
  const completedRef = useRef<boolean>(false);
  const lastRemainingSecRef = useRef<number>(durationSec);

  const isPausedRef = useRef<boolean>(isPaused);
  const onCompleteRef = useRef(onComplete);

  useEffect(() => {
    isPausedRef.current = isPaused;
    if (isPaused) {
      lastWallTimeRef.current = null;
    }
  }, [isPaused]);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  // Smooth wall-clock timer + subtle breathing halo glow (never resets on mode toggle)
  useEffect(() => {
    elapsedMsRef.current = 0;
    lastWallTimeRef.current = null;
    completedRef.current = false;
    lastRemainingSecRef.current = durationSec;
    setRemainingSec(durationSec);

    if (edgeFillRef.current) {
      edgeFillRef.current.style.transform = 'scaleX(0)';
    }

    let rafId = 0;
    let active = true;

    const applyDirectDomMotion = (currentElapsed: number) => {
      const progress = Math.min(1, Math.max(0, currentElapsed / totalMs));
      if (edgeFillRef.current) {
        edgeFillRef.current.style.transform = `scaleX(${progress.toFixed(4)})`;
      }

      // Subtle ~5.5s breathing glow around the calibration rings so eyes relax naturally
      const wave = 0.5 + 0.5 * Math.sin((currentElapsed / 1_000) * 1.14);
      const haloScale = (0.94 + wave * 0.16).toFixed(4);
      const haloOpacity = (0.38 + wave * 0.34).toFixed(3);
      if (leftHaloRef.current) {
        leftHaloRef.current.style.transform = `scale(${haloScale})`;
        leftHaloRef.current.style.opacity = haloOpacity;
      }
      if (rightHaloRef.current) {
        rightHaloRef.current.style.transform = `scale(${haloScale})`;
        rightHaloRef.current.style.opacity = haloOpacity;
      }
    };

    const advance = () => {
      if (!active || completedRef.current) {
        return;
      }

      if (isPausedRef.current) {
        lastWallTimeRef.current = null;
        return;
      }

      const now = Date.now();
      if (lastWallTimeRef.current === null) {
        lastWallTimeRef.current = now;
      } else {
        const delta = Math.max(0, now - lastWallTimeRef.current);
        lastWallTimeRef.current = now;
        elapsedMsRef.current = Math.min(totalMs, elapsedMsRef.current + delta);
      }

      const currentElapsed = elapsedMsRef.current;
      applyDirectDomMotion(currentElapsed);

      const nextRem = Math.max(0, Math.ceil((totalMs - currentElapsed) / 1_000));
      if (nextRem !== lastRemainingSecRef.current) {
        lastRemainingSecRef.current = nextRem;
        setRemainingSec(nextRem);
      }

      if (currentElapsed >= totalMs) {
        completedRef.current = true;
        onCompleteRef.current();
      }
    };

    const tickFrame = () => {
      if (!active) {
        return;
      }
      advance();
      if (!completedRef.current) {
        rafId = window.requestAnimationFrame(tickFrame);
      }
    };

    rafId = window.requestAnimationFrame(tickFrame);
    const intervalId = window.setInterval(advance, 250);

    return () => {
      active = false;
      window.cancelAnimationFrame(rafId);
      window.clearInterval(intervalId);
    };
  }, [totalMs, durationSec]);

  // Keep SIRDS canvas pre-rendered so mode switching is instant & silky
  useEffect(() => {
    if (!canvasRef.current) {
      return;
    }
    renderSirdsCanvas(canvasRef.current, theme, sirdsShape);
  }, [theme, sirdsShape]);

  const halfSpacingPx = dotSpacingPx / 2;
  const isTwoDot = subMode === 'two-dot';

  return (
    <div className="tb-stage sg-stage" data-theme={theme}>
      {/* Completely seamless borderless visual stage anchored to exact (50vw, 50vh) */}
      <div className="sg-body">
        <div
          className={`sg-mode-panel ${
            isTwoDot ? 'sg-mode-panel--active' : 'sg-mode-panel--inactive'
          }`}
          aria-hidden={!isTwoDot}
        >
          <div className="sg-align-ticks" aria-hidden="true">
            <span className="sg-align-pip" />
            <span className="sg-align-pip-center" />
            <span className="sg-align-pip" />
          </div>

          <div
            className="sg-dots-row"
            aria-label={`左右融合圆环，中心间距 ${dotSpacingPx} 像素`}
          >
            <div
              className="sg-dot-node"
              style={{
                transform: `translate3d(calc(-50% - ${halfSpacingPx}px), -50%, 0)`,
              }}
            >
              <div ref={leftHaloRef} className="sg-dot-halo" aria-hidden="true" />
              <OphthalmicRingTarget />
            </div>
            <div
              className="sg-dot-node"
              style={{
                transform: `translate3d(calc(-50% + ${halfSpacingPx}px), -50%, 0)`,
              }}
            >
              <div ref={rightHaloRef} className="sg-dot-halo" aria-hidden="true" />
              <OphthalmicRingTarget />
            </div>
          </div>

          <p className="sg-cue-line sg-twodot-cue">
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
            {/* Two top fusion guide dots aligned strictly with SIRDS strip period */}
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

      {/* Quiet safety reminder + compact floating bottom-center dock */}
      <div className="sg-footer-stack">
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
              onClick={() => setSubMode('two-dot')}
            >
              双点融合
            </button>
            <button
              type="button"
              className={`sg-dock-btn ${!isTwoDot ? 'is-active' : ''}`}
              aria-pressed={!isTwoDot}
              onClick={() => setSubMode('sirds')}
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
                max={MAX_DOT_SPACING_PX}
                step={1}
                value={dotSpacingPx}
                onChange={(e) => setDotSpacingPx(Number(e.target.value))}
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
                onClick={() => setSirdsShape('sphere')}
              >
                悬浮球环
              </button>
              <button
                type="button"
                className={`sg-dock-btn ${sirdsShape === 'wave' ? 'is-active' : ''}`}
                aria-pressed={sirdsShape === 'wave'}
                onClick={() => setSirdsShape('wave')}
              >
                静波涟漪
              </button>
            </div>
          )}

          <span className="tb-dock-divider" aria-hidden="true" />

          <span className="tb-dock-timer">
            {isPaused ? '已暂停 · ' : ''}
            {remainingSec}s
          </span>
        </div>
      </div>

      {/* Thin 2px bottom edge progress bar (driven directly via DOM ref) */}
      <div className="tb-edge-progress" aria-hidden="true">
        <div ref={edgeFillRef} className="tb-edge-progress-fill" />
      </div>
    </div>
  );
};
