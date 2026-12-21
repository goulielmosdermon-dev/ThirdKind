'use client';

import { useEffect, useRef } from 'react';

// The cursor as a green dot trailing a soft ribbon in the fingerprint's
// colours: green at the dot, through purple, fading out in light pink.
// Only for a mouse (fine pointer) and not under reduced motion; everyone
// else keeps their normal cursor.

const POINTS = 40; // trail length, in links
const HEAD = 0.42; // how fast the trail's head catches the pointer, per frame
const FOLLOW = 0.62; // how fast each link catches the one ahead
const WIDTH = 9; // ribbon width at the dot, in CSS px
const DOT = 6; // dot radius
const OPACITY = 0.4; // the ribbon's opacity at the dot; it fades to 0

// Along the trail, 0 = at the dot, 1 = the tail.
const STOPS: [number, [number, number, number]][] = [
  [0, [78, 224, 138]], // shape green
  [0.45, [143, 155, 255]], // shape purple
  [1, [255, 198, 236]], // light pink
];

function colourAt(t: number) {
  for (let i = 1; i < STOPS.length; i++) {
    const [t1, c1] = STOPS[i]!;
    const [t0, c0] = STOPS[i - 1]!;
    if (t <= t1) {
      const k = (t - t0) / (t1 - t0);
      return c0.map((v, j) => Math.round(v + (c1[j]! - v) * k)) as [
        number,
        number,
        number,
      ];
    }
  }
  return STOPS[STOPS.length - 1]![1];
}

export function CursorTrail() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const fine = window.matchMedia('(pointer: fine)');
    const still = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!fine.matches || still.matches) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    document.documentElement.classList.add('dyania-cursor');

    // The image viewer is a modal <dialog>, which the browser lays in the
    // top layer above every z-index. The trail is a popover so it lives in
    // the top layer too, and it is shown again whenever a dialog opens, since
    // the newest entry in the top layer sits on top.
    const raise = () => {
      if (canvas.matches(':popover-open')) canvas.hidePopover();
      canvas.showPopover();
    };
    raise();
    const dialogs = new MutationObserver((records) => {
      if (
        records.some(
          (r) => r.target instanceof HTMLDialogElement && r.target.open,
        )
      )
        raise();
    });
    dialogs.observe(document.body, {
      subtree: true,
      attributes: true,
      attributeFilter: ['open'],
    });

    const pointer = { x: -100, y: -100, shown: false };
    const trail = Array.from({ length: POINTS }, () => ({ x: -100, y: -100 }));
    let frame = 0;
    let dpr = 1;

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(innerWidth * dpr);
      canvas.height = Math.round(innerHeight * dpr);
      request();
    };

    const draw = () => {
      frame = 0;
      const head = trail[0]!;
      head.x += (pointer.x - head.x) * HEAD;
      head.y += (pointer.y - head.y) * HEAD;
      let moving = Math.hypot(pointer.x - head.x, pointer.y - head.y) > 0.3;
      for (let i = 1; i < POINTS; i++) {
        const a = trail[i - 1]!;
        const b = trail[i]!;
        b.x += (a.x - b.x) * FOLLOW;
        b.y += (a.y - b.y) * FOLLOW;
        if (Math.hypot(a.x - b.x, a.y - b.y) > 0.3) moving = true;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      if (!pointer.shown) return;

      // Flat ends: the links meet end to end along a shared tangent, and round
      // caps would overlap there and bead the faded tail. Each link runs
      // between midpoints, curving through the point between, and carries
      // its own linear gradient from the colour and opacity at its start to
      // those at its end, so neither steps from one link to the next.
      ctx.lineCap = 'butt';
      ctx.lineJoin = 'round';
      const rgba = (t: number) => {
        const [r, g, b] = colourAt(t);
        return `rgba(${r},${g},${b},${OPACITY * (1 - t) ** 1.6})`;
      };
      const mid = (i: number) => {
        const a = i === 0 ? pointer : trail[i - 1]!;
        const b = trail[i]!;
        return i === 0 ? a : { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      };
      for (let i = 0; i < POINTS - 1; i++) {
        const t0 = i / (POINTS - 1);
        const t1 = (i + 1) / (POINTS - 1);
        const start = mid(i);
        const end = mid(i + 1);
        const control = trail[i]!;
        if (Math.hypot(end.x - start.x, end.y - start.y) < 0.1) continue;
        const gradient = ctx.createLinearGradient(
          start.x,
          start.y,
          end.x,
          end.y,
        );
        gradient.addColorStop(0, rgba(t0));
        gradient.addColorStop(1, rgba(t1));
        ctx.strokeStyle = gradient;
        ctx.lineWidth = WIDTH * (1 - ((t0 + t1) / 2) * 0.8);
        ctx.beginPath();
        ctx.moveTo(start.x, start.y);
        ctx.quadraticCurveTo(control.x, control.y, end.x, end.y);
        ctx.stroke();
      }

      const [r, g, b] = STOPS[0]![1];
      // The dot sits right on the pointer, ahead of the easing trail.
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.beginPath();
      ctx.arc(pointer.x, pointer.y, DOT, 0, Math.PI * 2);
      ctx.fill();

      if (moving) request();
    };

    function request() {
      if (!frame) frame = requestAnimationFrame(draw);
    }

    const move = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      if (!pointer.shown) {
        // Arriving: start the whole trail at the pointer rather than
        // streaking in from wherever it was left.
        for (const p of trail) {
          p.x = pointer.x;
          p.y = pointer.y;
        }
        pointer.shown = true;
      }
      request();
    };
    const leave = () => {
      pointer.shown = false;
      request();
    };

    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', move, { passive: true });
    document.documentElement.addEventListener('pointerleave', leave);
    return () => {
      cancelAnimationFrame(frame);
      dialogs.disconnect();
      if (canvas.matches(':popover-open')) canvas.hidePopover();
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', move);
      document.documentElement.removeEventListener('pointerleave', leave);
      document.documentElement.classList.remove('dyania-cursor');
    };
  }, []);

  return (
    <canvas
      ref={ref}
      className="dyania-cursor-trail"
      popover="manual"
      aria-hidden="true"
    />
  );
}
