"use client";

import { Children, useEffect, useRef, useState, type ReactNode } from "react";

const SPEED_PX_PER_MS = 0.04; // ~40px per detik, gerak perlahan dan terus-menerus
const MAX_STATIC = 4; // sampai 4 trainer tampil sebagai grid biasa, tanpa slider

// Trainer > 3: marquee tanpa henti. Daftar disalin dua kali, posisi digeser
// dengan transform tiap frame, dan saat mencapai salinan kedua posisinya
// dikembalikan ke awal (visualnya sama, jadi tidak terlihat lompatan).
// Berhenti sementara saat kursor/fokus ada di dalamnya.
export function TrainerCarousel({
  count,
  children,
}: {
  count: number;
  children: ReactNode;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const x = useRef(0);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const loop = count > MAX_STATIC;
  const paused = hovered || focused;

  useEffect(() => {
    if (!loop || paused) return;
    const el = trackRef.current;
    if (!el) return;
    // Lebar satu set (salinan pertama) = posisi awal salinan kedua.
    const setWidth = () => (el.children[count] as HTMLElement | undefined)?.offsetLeft ?? 0;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      x.current += (now - last) * SPEED_PX_PER_MS;
      last = now;
      const w = setWidth();
      if (w > 0 && x.current >= w) x.current -= w;
      el.style.transform = `translate3d(${-x.current}px,0,0)`;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [loop, paused, count]);

  if (!loop) {
    const gridCols =
      count === 4 ? "sm:grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-2 lg:grid-cols-3";
    return <div className={`grid gap-6 items-stretch ${gridCols}`}>{children}</div>;
  }

  const items = Children.toArray(children);
  const loopItems = [...items, ...items];

  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
    >
      <div className="overflow-hidden py-2 [mask-image:linear-gradient(to_right,transparent_0%,rgba(0,0,0,0.25)_5%,#000_14%,#000_86%,rgba(0,0,0,0.25)_95%,transparent_100%)] [-webkit-mask-image:linear-gradient(to_right,transparent_0%,rgba(0,0,0,0.25)_5%,#000_14%,#000_86%,rgba(0,0,0,0.25)_95%,transparent_100%)]">
        <div ref={trackRef} className="flex w-max gap-6 will-change-transform">
          {loopItems.map((child, i) => (
            <div
              key={i}
              inert={i >= items.length}
              className="flex w-72 shrink-0 [&>*]:w-full"
            >
              {child}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
