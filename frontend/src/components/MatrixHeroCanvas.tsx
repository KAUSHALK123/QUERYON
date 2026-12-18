import { useEffect, useRef } from 'react';
import { useReducedMotion } from 'motion/react';

interface MatrixHeroCanvasProps {
  containerRef: React.RefObject<HTMLElement | null>;
}

const TILE_SIZE = 10;
const TILE_GAP = 1;
const PITCH = TILE_SIZE + TILE_GAP;
const RADIUS = 125;

export function MatrixHeroCanvas({ containerRef }: MatrixHeroCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const prefersReduced = useReducedMotion();

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const isTouch = window.matchMedia('(pointer: coarse)').matches;
    let cols = 0;
    let rows = 0;
    let angles = new Float32Array(0);
    let mouseX = -9999;
    let mouseY = -9999;
    let targetMouseX = -9999;
    let targetMouseY = -9999;
    let rafId: number | null = null;
    let width = 0;
    let height = 0;
    const waves: { x: number; y: number; start: number }[] = [];

    const drawStatic = () => {
      ctx.clearRect(0, 0, width, height);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
      ctx.lineWidth = 1;
      for (let r = 0; r < rows; r++) {
        const y = r * PITCH;
        for (let c = 0; c < cols; c++) {
          ctx.strokeRect(c * PITCH + 0.5, y + 0.5, TILE_SIZE, TILE_SIZE);
        }
      }
    };

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, Math.floor(rect.width));
      height = Math.max(1, Math.floor(rect.height));
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      cols = Math.ceil(width / PITCH);
      rows = Math.ceil(height / PITCH);
      angles = new Float32Array(cols * rows);
      if (prefersReduced || isTouch) {
        drawStatic();
      } else {
        scheduleFrame();
      }
    };

    const renderFrame = (now: number) => {
      rafId = null;
      ctx.clearRect(0, 0, width, height);
      let needsNext = false;

      // Smooth cursor interpolation
      if (targetMouseX > -1000 && targetMouseY > -1000) {
        if (mouseX < -1000) {
          mouseX = targetMouseX;
          mouseY = targetMouseY;
        } else {
          const mdx = targetMouseX - mouseX;
          const mdy = targetMouseY - mouseY;
          if (Math.abs(mdx) > 0.3 || Math.abs(mdy) > 0.3) {
            mouseX += mdx * 0.16;
            mouseY += mdy * 0.16;
            needsNext = true;
          }
        }
      } else if (mouseX > -1000) {
        mouseX = -9999;
        mouseY = -9999;
      }

      // Prune finished click ripple waves
      const maxWaveR = Math.hypot(width, height) + 80;
      for (let i = waves.length - 1; i >= 0; i--) {
        const ageSec = (now - waves[i].start) / 1000;
        if (ageSec * 700 > maxWaveR) {
          waves.splice(i, 1);
        }
      }
      const hasWaves = waves.length > 0;
      if (hasWaves) needsNext = true;

      for (let r = 0; r < rows; r++) {
        const cy = r * PITCH + TILE_SIZE * 0.5;
        const y = r * PITCH;
        for (let c = 0; c < cols; c++) {
          const idx = r * cols + c;
          const cx = c * PITCH + TILE_SIZE * 0.5;
          const dx = cx - mouseX;
          const dy = cy - mouseY;
          const distSq = dx * dx + dy * dy;

          let target = 0;
          if (distSq < RADIUS * RADIUS) {
            const dist = Math.sqrt(distSq);
            const t = 1 - dist / RADIUS;
            target = t * Math.PI;
          }

          if (hasWaves) {
            for (let w = 0; w < waves.length; w++) {
              const wv = waves[w];
              const waveR = ((now - wv.start) / 1000) * 700;
              const wDist = Math.hypot(cx - wv.x, cy - wv.y);
              const band = Math.abs(wDist - waveR);
              if (band < 70) {
                const waveStrength = (1 - band / 70) * Math.PI;
                if (waveStrength > target) target = waveStrength;
              }
            }
          }

          let angle = angles[idx];
          const diff = target - angle;
          if (Math.abs(diff) > 0.004) {
            angle += diff * 0.14;
            angles[idx] = angle;
            needsNext = true;
          } else if (angle !== target) {
            angle = target;
            angles[idx] = angle;
          }

          // Idle tile: subtle dark micro-grid cell
          if (angle < 0.02) {
            ctx.fillStyle = 'rgba(10, 15, 24, 0.26)';
            ctx.fillRect(c * PITCH, y, TILE_SIZE, TILE_SIZE);
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
            ctx.strokeRect(c * PITCH + 0.5, y + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
            continue;
          }

          // 3D rotateY projection: horizontal width scales by |cos(angle)|
          const cosA = Math.cos(angle);
          const scaleX = Math.max(0.08, Math.abs(cosA));
          const drawW = TILE_SIZE * scaleX;
          const drawX = cx - drawW * 0.5;

          if (cosA < 0) {
            // Back side revealed -> slightly brighter balanced Matrix green
            const lum = Math.min(0.76, 0.28 + Math.abs(cosA) * 0.48);
            ctx.fillStyle = `rgba(0, 235, 72, ${lum.toFixed(3)})`;
            ctx.fillRect(drawX, y, drawW, TILE_SIZE);
          } else {
            // Front side rotating toward edge-on
            const edgeGlow = 1 - scaleX;
            ctx.fillStyle = `rgba(22, 34, 46, ${(0.42 + edgeGlow * 0.28).toFixed(3)})`;
            ctx.fillRect(drawX, y, drawW, TILE_SIZE);
            ctx.strokeStyle = `rgba(0, 235, 72, ${(edgeGlow * 0.36).toFixed(3)})`;
            ctx.strokeRect(drawX + 0.5, y + 0.5, Math.max(0.5, drawW - 1), TILE_SIZE - 1);
          }
        }
      }

      if (needsNext || mouseX > -1000) {
        // Keep animating while tiles are settling back to 0
        if (needsNext) {
          rafId = requestAnimationFrame(renderFrame);
        }
      }
    };

    const scheduleFrame = () => {
      if (rafId === null) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    const handleMouseMove = (e: MouseEvent) => {
      if (prefersReduced || isTouch) return;
      const rect = container.getBoundingClientRect();
      targetMouseX = e.clientX - rect.left;
      targetMouseY = e.clientY - rect.top;
      scheduleFrame();
    };

    const handleMouseLeave = () => {
      targetMouseX = -9999;
      targetMouseY = -9999;
      if (!prefersReduced && !isTouch) scheduleFrame();
    };

    const handleClick = (e: MouseEvent) => {
      if (prefersReduced) return;
      const rect = container.getBoundingClientRect();
      waves.push({
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
        start: performance.now(),
      });
      scheduleFrame();
    };

    resize();
    window.addEventListener('resize', resize);
    container.addEventListener('mousemove', handleMouseMove);
    container.addEventListener('mouseleave', handleMouseLeave);
    container.addEventListener('click', handleClick);

    return () => {
      window.removeEventListener('resize', resize);
      container.removeEventListener('mousemove', handleMouseMove);
      container.removeEventListener('mouseleave', handleMouseLeave);
      container.removeEventListener('click', handleClick);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [containerRef, prefersReduced]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 w-full h-full"
    />
  );
}
