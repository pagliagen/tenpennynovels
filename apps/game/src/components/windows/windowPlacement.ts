/**
 * Dove nasce una finestra nuova: al centro o, se il posto è occupato, sfalsata.
 *
 * Conta solo dove sono le altre finestre adesso (anche quelle ridotte a icona,
 * che al ripristino tornano lì): se quella sotto è stata spostata, il centro è
 * libero. La finestra nuova non esce mai dallo schermo: finito lo spazio a
 * destra o in basso, la cascata riprende dall'altro lato.
 */
type Point = { x: number; y: number };
type Size = { width: number; height: number };

export const CASCADE_STEP = { x: 40, y: 28 } as const;
/** Entro questa distanza su entrambi gli assi due finestre risultano sovrapposte */
const OVERLAP = 24;

/** Posizioni lungo un asse: dal centro verso la fine, poi dall'inizio fino al centro */
function axisSlots(viewport: number, size: number, step: number): number[] {
  const max = Math.max(0, viewport - size);
  const center = Math.round(max / 2);
  const reach = Math.floor(center / step);
  const after = Math.floor((max - center) / step);
  const steps = [
    ...Array.from({ length: after + 1 }, (_, i) => i),
    ...Array.from({ length: reach }, (_, i) => i - reach)
  ];
  return steps.map((n) => center + n * step);
}

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

export function getNewWindowPosition(size: Size, viewport: Size, taken: Point[]): Point {
  const xs = axisSlots(viewport.width, size.width, CASCADE_STEP.x);
  const ys = axisSlots(viewport.height, size.height, CASCADE_STEP.y);
  const cycle = (xs.length * ys.length) / gcd(xs.length, ys.length);
  const isFree = (p: Point) => !taken.some((t) => Math.abs(t.x - p.x) < OVERLAP && Math.abs(t.y - p.y) < OVERLAP);

  // I due assi girano insieme; a ogni ciclo completo la verticale slitta di uno,
  // così si provano tutte le combinazioni
  for (let i = 0; i < xs.length * ys.length; i++) {
    const candidate = { x: xs[i % xs.length]!, y: ys[(i + Math.floor(i / cycle)) % ys.length]! };
    if (isFree(candidate)) return candidate;
  }
  return { x: xs[0]!, y: ys[0]! };
}
