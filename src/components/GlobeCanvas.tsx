import { useEffect, useMemo, useRef, useState } from 'react';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import worldAtlas from 'world-atlas/countries-110m.json';
import { heatColorCss, regionMatches, type MarketMetrics } from '../lib/analytics';
import type { GlobalSnapshot, HeatLens, Locale, RegionCode } from '../types';

interface LonLatRing {
  coords: Array<[number, number]>;
}

interface CountryPoly {
  iso: string;
  rings: LonLatRing[];
}

interface GlobeCanvasProps {
  snapshot: GlobalSnapshot;
  metrics: Map<string, MarketMetrics>;
  selectedKey: string;
  regionFilter: RegionCode;
  lens: HeatLens;
  locale: Locale;
  isDark: boolean;
  autoSpin: boolean;
  resetSignal: number;
  onSelectCountry: (countryKey: string) => void;
}

interface ProjectedMarker {
  key: string;
  x: number;
  y: number;
  tx: number;
  ty: number;
  lx: number;
  ly: number;
  lw: number;
  lh: number;
}

function extractPolygons(): CountryPoly[] {
  const topo = worldAtlas as unknown as Topology<{
    countries: GeometryCollection<{ name: string }>;
  }>;
  const fc = feature(topo, topo.objects.countries);
  const out: CountryPoly[] = [];

  for (const f of fc.features) {
    const iso = String(f.id ?? '').padStart(3, '0');
    const geom = f.geometry;
    if (!geom) continue;
    const rings: LonLatRing[] = [];
    if (geom.type === 'Polygon') {
      for (const ring of geom.coordinates) {
        rings.push({ coords: ring as Array<[number, number]> });
      }
    } else if (geom.type === 'MultiPolygon') {
      for (const poly of geom.coordinates) {
        for (const ring of poly) {
          rings.push({ coords: ring as Array<[number, number]> });
        }
      }
    }
    out.push({ iso, rings });
  }
  return out;
}

const REGION_CAMERA: Record<RegionCode, { lon: number; lat: number }> = {
  all: { lon: 18, lat: 24 },
  na: { lon: -96, lat: 36 },
  latam: { lon: -60, lat: -14 },
  eu: { lon: 12, lat: 49 },
  mea: { lon: 34, lat: 8 },
  apac: { lon: 118, lat: 20 },
};

const MAJOR_LABELS = new Set([
  'us', 'ca', 'br', 'gb', 'de', 'fr', 'ch', 'se', 'ae', 'za', 'in', 'cn', 'jp', 'kr', 'tw', 'hk', 'sg', 'au',
]);

export function GlobeCanvas({
  snapshot,
  metrics,
  selectedKey,
  regionFilter,
  lens,
  locale,
  isDark,
  autoSpin,
  resetSignal,
  onSelectCountry,
}: GlobeCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const markersRef = useRef<ProjectedMarker[]>([]);

  const polygons = useMemo(() => extractPolygons(), []);

  // Camera & drag physics live strictly in refs so animation runs at 60fps with zero React re-renders
  const camRef = useRef({
    rotLon: 18,
    rotLat: 26,
    zoom: 1,
    targetLon: null as number | null,
    targetLat: null as number | null,
    targetZoom: null as number | null,
    velLon: 0,
    velLat: 0,
    dragging: false,
    moved: false,
    lx: 0,
    ly: 0,
    pulse: 0,
    hovered: null as string | null,
  });

  // React tooltip state updated only when hovered country changes
  const [tooltip, setTooltip] = useState<{
    key: string;
    x: number;
    y: number;
  } | null>(null);

  // Latest props ref for rAF loop
  const stateRef = useRef({
    snapshot,
    metrics,
    selectedKey,
    regionFilter,
    lens,
    locale,
    isDark,
    autoSpin,
  });
  stateRef.current = {
    snapshot,
    metrics,
    selectedKey,
    regionFilter,
    lens,
    locale,
    isDark,
    autoSpin,
  };

  // Fly smoothly to newly selected country
  useEffect(() => {
    const m = snapshot.markets[selectedKey];
    if (!m) return;
    camRef.current.targetLon = m.lon;
    camRef.current.targetLat = Math.max(-34, Math.min(50, m.lat * 0.72));
    camRef.current.velLon = 0;
    camRef.current.velLat = 0;
  }, [selectedKey, snapshot.markets]);

  // Fly smoothly when continent filter changes
  useEffect(() => {
    if (regionFilter === 'all') return;
    const target = REGION_CAMERA[regionFilter];
    camRef.current.targetLon = target.lon;
    camRef.current.targetLat = target.lat;
    camRef.current.targetZoom = regionFilter === 'eu' ? 1.48 : 1.15;
  }, [regionFilter]);

  // Reset camera button
  useEffect(() => {
    if (resetSignal === 0) return;
    camRef.current.targetLon = 18;
    camRef.current.targetLat = 26;
    camRef.current.targetZoom = 1;
    camRef.current.velLon = 0;
    camRef.current.velLat = 0;
  }, [resetSignal]);

  // Build ISO -> marketKey lookup for choropleth coloring
  const isoToKey = useMemo(() => {
    const map = new Map<string, string>();
    for (const [k, m] of Object.entries(snapshot.markets)) {
      map.set(String(m.iso).padStart(3, '0'), k);
    }
    return map;
  }, [snapshot.markets]);

  // Main 60fps Natural Earth Orthographic Globe Renderer
  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    // Pre-compute app footprint arcs (shared countries with selected market's #1 app)
    const project = (
      latDeg: number,
      lonDeg: number,
      cx: number,
      cy: number,
      R: number,
      alt = 1,
    ) => {
      const cam = camRef.current;
      const lat = (latDeg * Math.PI) / 180;
      const lon = ((lonDeg - cam.rotLon) * Math.PI) / 180;
      const rLat = (cam.rotLat * Math.PI) / 180;
      const cosLat = Math.cos(lat);
      const x0 = cosLat * Math.sin(lon);
      const y0 = Math.sin(lat);
      const z0 = cosLat * Math.cos(lon);
      const cosR = Math.cos(rLat);
      const sinR = Math.sin(rLat);
      return {
        x: cx + x0 * R * alt,
        y: cy - (y0 * cosR - z0 * sinR) * R * alt,
        z: y0 * sinR + z0 * cosR,
      };
    };

    let rafId = 0;
    const renderFrame = () => {
      const st = stateRef.current;
      const cam = camRef.current;
      cam.pulse += 0.028;

      if (cam.targetLon !== null && !cam.dragging) {
        const dl = ((cam.targetLon - cam.rotLon + 540) % 360) - 180;
        const dlat = (cam.targetLat ?? cam.rotLat) - cam.rotLat;
        cam.rotLon = (cam.rotLon + dl * 0.085 + 360) % 360;
        cam.rotLat += dlat * 0.085;
        if (Math.abs(dl) < 0.25 && Math.abs(dlat) < 0.25) {
          cam.targetLon = null;
          cam.targetLat = null;
        }
      } else if (!cam.dragging) {
        if (Math.abs(cam.velLon) > 0.015 || Math.abs(cam.velLat) > 0.015) {
          cam.rotLon = (cam.rotLon + cam.velLon + 360) % 360;
          cam.rotLat = Math.max(-58, Math.min(68, cam.rotLat + cam.velLat));
          cam.velLon *= 0.93;
          cam.velLat *= 0.92;
        } else if (st.autoSpin) {
          cam.rotLon = (cam.rotLon + 0.06) % 360;
        }
      }

      if (cam.targetZoom !== null) {
        const dz = cam.targetZoom - cam.zoom;
        cam.zoom += dz * 0.09;
        if (Math.abs(dz) < 0.008) cam.targetZoom = null;
      }

      const w = wrap.clientWidth;
      const h = wrap.clientHeight;
      const isWide = w >= 1024;
      const cx = isWide ? w * 0.44 : w * 0.5;
      const cy = isWide ? h * 0.49 : h * 0.46;
      const baseR = Math.min(isWide ? w * 0.275 : w * 0.39, isWide ? h * 0.41 : h * 0.37, 285);
      const R = baseR * cam.zoom;
      const dark = st.isDark;

      ctx.clearRect(0, 0, w, h);

      // Atmospheric rim glow
      const halo = ctx.createRadialGradient(cx, cy, R * 0.78, cx, cy, R * 1.19);
      if (dark) {
        halo.addColorStop(0, 'rgba(56, 189, 248, 0.05)');
        halo.addColorStop(0.5, 'rgba(56, 189, 248, 0.14)');
        halo.addColorStop(1, 'rgba(6, 9, 17, 0)');
      } else {
        halo.addColorStop(0, 'rgba(2, 132, 199, 0.01)');
        halo.addColorStop(0.62, 'rgba(2, 132, 199, 0.08)');
        halo.addColorStop(1, 'rgba(241, 245, 249, 0)');
      }
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 1.19, 0, Math.PI * 2);
      ctx.fill();

      // Clip interior of sphere for crisp Natural Earth choropleth + graticule
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.clip();

      // Ocean body shading
      const ocean = ctx.createRadialGradient(
        cx - R * 0.32,
        cy - R * 0.32,
        R * 0.05,
        cx,
        cy,
        R,
      );
      if (dark) {
        ocean.addColorStop(0, '#142038');
        ocean.addColorStop(0.65, '#0b1221');
        ocean.addColorStop(1, '#060a13');
      } else {
        ocean.addColorStop(0, '#ffffff');
        ocean.addColorStop(0.65, '#edf2f7');
        ocean.addColorStop(1, '#d8e1ec');
      }
      ctx.fillStyle = ocean;
      ctx.fillRect(cx - R - 2, cy - R - 2, R * 2 + 4, R * 2 + 4);

      // Subtle latitude / longitude grid
      ctx.strokeStyle = dark ? 'rgba(148,163,184,0.065)' : 'rgba(15,23,42,0.055)';
      ctx.lineWidth = 0.7;
      for (let lat = -60; lat <= 60; lat += 30) {
        ctx.beginPath();
        let start = false;
        for (let lon = -180; lon <= 180; lon += 6) {
          const p = project(lat, lon, cx, cy, R);
          if (p.z > 0) {
            if (!start) {
              ctx.moveTo(p.x, p.y);
              start = true;
            } else {
              ctx.lineTo(p.x, p.y);
            }
          } else {
            start = false;
          }
        }
        ctx.stroke();
      }
      for (let lon = -180; lon < 180; lon += 30) {
        ctx.beginPath();
        let start = false;
        for (let lat = -84; lat <= 84; lat += 6) {
          const p = project(lat, lon, cx, cy, R);
          if (p.z > 0) {
            if (!start) {
              ctx.moveTo(p.x, p.y);
              start = true;
            } else {
              ctx.lineTo(p.x, p.y);
            }
          } else {
            start = false;
          }
        }
        ctx.stroke();
      }

      // Draw REAL Natural Earth country polygons colored by live heat metric
      for (let i = 0; i < polygons.length; i++) {
        const poly = polygons[i];
        const mKey = isoToKey.get(poly.iso);
        const mm = mKey ? st.metrics.get(mKey) : undefined;
        const inRegion = mm ? regionMatches(mm.market, st.regionFilter) : false;
        const isSel = mKey === st.selectedKey;
        const isHov = mKey === cam.hovered;

        let anyVisible = false;
        ctx.beginPath();
        for (let rIdx = 0; rIdx < poly.rings.length; rIdx++) {
          const coords = poly.rings[rIdx].coords;
          let drawing = false;
          for (let j = 0; j < coords.length; j += 1) {
            const [lon, lat] = coords[j];
            const p = project(lat, lon, cx, cy, R);
            if (p.z > -0.04) {
              anyVisible = true;
              if (!drawing) {
                ctx.moveTo(p.x, p.y);
                drawing = true;
              } else {
                ctx.lineTo(p.x, p.y);
              }
            } else {
              drawing = false;
            }
          }
          ctx.closePath();
        }
        if (!anyVisible) continue;

        if (mm && inRegion && mm.rows.length > 0) {
          const baseColor = heatColorCss(mm.heatNorm, dark);
          const alpha = isSel ? (dark ? 0.56 : 0.48) : isHov ? 0.44 : dark ? 0.25 : 0.22;
          ctx.fillStyle = baseColor;
          ctx.globalAlpha = alpha;
          ctx.fill();
          ctx.globalAlpha = isSel || isHov ? 0.95 : dark ? 0.48 : 0.42;
          ctx.strokeStyle = isSel || isHov ? (dark ? '#ffffff' : '#0f172a') : baseColor;
          ctx.lineWidth = isSel || isHov ? 1.4 : 0.7;
          ctx.stroke();
          ctx.globalAlpha = 1;
        } else {
          ctx.fillStyle = dark ? 'rgba(51, 65, 92, 0.42)' : 'rgba(148, 163, 184, 0.24)';
          ctx.fill();
          ctx.strokeStyle = dark ? 'rgba(148, 178, 220, 0.16)' : 'rgba(71, 85, 105, 0.18)';
          ctx.lineWidth = 0.55;
          ctx.stroke();
        }
      }

      // Soft inner spherical highlight
      const rimShade = ctx.createRadialGradient(cx, cy, R * 0.65, cx, cy, R);
      rimShade.addColorStop(0, 'rgba(0,0,0,0)');
      rimShade.addColorStop(1, dark ? 'rgba(2, 6, 15, 0.42)' : 'rgba(15, 23, 42, 0.08)');
      ctx.fillStyle = rimShade;
      ctx.fillRect(cx - R, cy - R, R * 2, R * 2);

      ctx.restore();

      // Crisp sphere outline
      ctx.strokeStyle = dark ? 'rgba(148, 178, 220, 0.26)' : 'rgba(15, 23, 42, 0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.stroke();

      // Great-circle sweeping arcs: connect selected country's #1 app to every other country where it ranks!
      const selMetric = st.metrics.get(st.selectedKey);
      const selMarket = st.snapshot.markets[st.selectedKey];
      if (selMarket && selMetric && selMetric.rows.length > 0) {
        const topId = selMetric.rows[0].id;
        const chartKey = selMetric.chartKey;
        const targetKeys = Object.entries(st.snapshot.markets)
          .filter(([k, m]) => k !== st.selectedKey && (m.charts[chartKey] ?? []).some((r) => r.id === topId))
          .map(([k]) => k);

        const drawTargets =
          st.lens === 'arcs' || targetKeys.length > 0
            ? targetKeys
            : Object.keys(st.snapshot.markets).filter((k) => MAJOR_LABELS.has(k) && k !== st.selectedKey);

        for (const tk of drawTargets) {
          const tm = st.snapshot.markets[tk];
          if (!tm) continue;
          ctx.beginPath();
          let started = false;
          const steps = 36;
          for (let s = 0; s <= steps; s++) {
            const f = s / steps;
            let dl = tm.lon - selMarket.lon;
            if (dl > 180) dl -= 360;
            if (dl < -180) dl += 360;
            const lat = selMarket.lat + (tm.lat - selMarket.lat) * f + Math.sin(f * Math.PI) * 9;
            const lon = selMarket.lon + dl * f;
            const alt = 1 + Math.sin(f * Math.PI) * (st.lens === 'arcs' ? 0.24 : 0.15);
            const p = project(lat, lon, cx, cy, R, alt);
            if (p.z > -0.14) {
              if (!started) {
                ctx.moveTo(p.x, p.y);
                started = true;
              } else {
                ctx.lineTo(p.x, p.y);
              }
            } else {
              started = false;
            }
          }
          ctx.strokeStyle =
            st.lens === 'arcs'
              ? dark
                ? 'rgba(56, 189, 248, 0.72)'
                : 'rgba(2, 132, 199, 0.62)'
              : dark
                ? 'rgba(251, 191, 36, 0.34)'
                : 'rgba(217, 119, 6, 0.28)';
          ctx.lineWidth = st.lens === 'arcs' ? 1.5 : 0.95;
          ctx.stroke();
        }
      }

      // Draw all 40 elevated heat beacons sorted back-to-front
      const projectedList = Object.entries(st.snapshot.markets)
        .map(([k, market]) => ({
          k,
          market,
          mm: st.metrics.get(k),
          p: project(market.lat, market.lon, cx, cy, R),
        }))
        .sort((a, b) => a.p.z - b.p.z);

      const newMarkers: ProjectedMarker[] = [];
      const placedLabels: Array<{ x: number; y: number; w: number; h: number }> = [];

      // Pre-reserve selected & hovered label bounding boxes first so passive labels never collide behind them
      for (const { k, market, mm, p } of projectedList) {
        if (p.z <= -0.02) continue;
        if (k !== st.selectedKey && k !== cam.hovered) continue;
        const norm = mm?.heatNorm ?? 0.1;
        const alt = 1 + 0.03 + norm * (k === st.selectedKey ? 0.18 : 0.13);
        const tip = project(market.lat, market.lon, cx, cy, R, alt);
        const text = `${market.code} · ${mm?.displayValue ?? '—'}`;
        ctx.font = '700 11.5px ui-monospace, SFMono-Regular, monospace';
        const bw = ctx.measureText(text).width + 12;
        placedLabels.push({ x: tip.x + 6, y: tip.y - 12, w: bw, h: 19 });
      }

      for (const { k, market, mm, p } of projectedList) {
        if (p.z <= -0.02) continue;
        const inReg = regionMatches(market, st.regionFilter);
        if (!inReg && st.regionFilter !== 'all') continue;

        const norm = mm?.heatNorm ?? 0.1;
        const col = heatColorCss(norm, dark);
        const isSel = k === st.selectedKey;
        const isHov = k === cam.hovered;
        const alt = 1 + 0.03 + norm * (isSel ? 0.18 : 0.13);
        const tip = project(market.lat, market.lon, cx, cy, R, alt);
        const vis = Math.min(1, Math.max(0.28, (p.z + 0.1) * 1.4));

        // Animated pulse ring for selected / hovered beacon
        if (isSel || isHov) {
          const wave = (cam.pulse + k.charCodeAt(0) * 0.17) % 1;
          ctx.globalAlpha = (1 - wave) * 0.85;
          ctx.strokeStyle = col;
          ctx.lineWidth = isSel ? 1.8 : 1.3;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 7 + wave * 18, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Elevation needle
        ctx.globalAlpha = vis;
        const grad = ctx.createLinearGradient(p.x, p.y, tip.x, tip.y);
        grad.addColorStop(0, col);
        grad.addColorStop(1, dark ? '#ffffff' : col);
        ctx.strokeStyle = grad;
        ctx.lineWidth = isSel || isHov ? 2.9 : 1.6;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(tip.x, tip.y);
        ctx.stroke();

        // Anchor dot
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(p.x, p.y, isSel || isHov ? 4.8 : 2.6, 0, Math.PI * 2);
        ctx.fill();

        // Luminous tip bead
        ctx.fillStyle = dark ? '#ffffff' : '#0f172a';
        ctx.beginPath();
        ctx.arc(tip.x, tip.y, isSel || isHov ? 2.9 : 1.6, 0, Math.PI * 2);
        ctx.fill();

        // Collision-checked inline pill label
        let lx = 0, ly = 0, lw = 0, lh = 0;
        const wantLabel =
          isSel ||
          isHov ||
          (st.regionFilter !== 'all' && p.z > 0.25) ||
          (MAJOR_LABELS.has(k) && p.z > 0.42);

        if (wantLabel) {
          const text =
            isSel || isHov
              ? `${market.code} · ${mm?.displayValue ?? '—'}`
              : market.code;
          ctx.font = `${isSel || isHov ? '700' : '600'} 11.5px ui-monospace, SFMono-Regular, monospace`;
          const tw = ctx.measureText(text).width;
          const bw = tw + 12;
          const bh = 19;
          const bx = tip.x + 6;
          const by = tip.y - 12;

          const overlaps =
            !isSel &&
            !isHov &&
            placedLabels.some(
              (r) => bx < r.x + r.w + 4 && bx + bw + 4 > r.x && by < r.y + r.h + 3 && by + bh + 3 > r.y,
            );

          if (!overlaps) {
            if (!isSel && !isHov) placedLabels.push({ x: bx, y: by, w: bw, h: bh });
            lx = bx;
            ly = by;
            lw = bw;
            lh = bh;
            ctx.globalAlpha = isSel || isHov ? 1 : vis * 0.9;
            ctx.fillStyle = dark ? 'rgba(9, 13, 22, 0.88)' : 'rgba(255, 255, 255, 0.94)';
            ctx.strokeStyle = isSel ? col : dark ? 'rgba(148,163,184,0.28)' : 'rgba(15,23,42,0.16)';
            ctx.lineWidth = isSel ? 1.3 : 1;
            ctx.beginPath();
            ctx.roundRect(bx, by, bw, bh, 6);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = dark ? '#f8fafc' : '#0f172a';
            ctx.fillText(text, bx + 6, by + 13);
          }
        }

        ctx.globalAlpha = 1;
        newMarkers.push({ key: k, x: p.x, y: p.y, tx: tip.x, ty: tip.y, lx, ly, lw, lh });
      }

      markersRef.current = newMarkers;
      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [polygons, isoToKey]);

  const hitTest = (clientX: number, clientY: number): string | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const arr = markersRef.current;
    for (let i = arr.length - 1; i >= 0; i--) {
      const m = arr[i];
      if (m.lw > 0 && x >= m.lx && x <= m.lx + m.lw && y >= m.ly && y <= m.ly + m.lh) return m.key;
      if (Math.hypot(x - m.x, y - m.y) < 16 || Math.hypot(x - m.tx, y - m.ty) < 15) return m.key;
    }
    return null;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const cam = camRef.current;
    cam.dragging = true;
    cam.moved = false;
    cam.lx = e.clientX;
    cam.ly = e.clientY;
    cam.targetLon = null;
    cam.targetLat = null;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const cam = camRef.current;
    if (cam.dragging) {
      const dx = e.clientX - cam.lx;
      const dy = e.clientY - cam.ly;
      if (Math.abs(dx) + Math.abs(dy) > 3) cam.moved = true;
      const sens = 0.34 / Math.max(0.8, cam.zoom);
      cam.rotLon = (cam.rotLon - dx * sens + 360) % 360;
      cam.rotLat = Math.max(-58, Math.min(68, cam.rotLat + dy * sens * 0.8));
      cam.velLon = -dx * 0.08;
      cam.velLat = dy * 0.05;
      cam.lx = e.clientX;
      cam.ly = e.clientY;
      setTooltip(null);
      return;
    }
    const hit = hitTest(e.clientX, e.clientY);
    cam.hovered = hit;
    if (hit) {
      e.currentTarget.style.cursor = 'pointer';
      setTooltip({ key: hit, x: e.clientX, y: e.clientY });
    } else {
      e.currentTarget.style.cursor = 'grab';
      setTooltip(null);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const cam = camRef.current;
    cam.dragging = false;
    if (!cam.moved) {
      const hit = hitTest(e.clientX, e.clientY);
      if (hit) onSelectCountry(hit);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const cam = camRef.current;
    cam.targetZoom = null;
    cam.zoom = Math.max(0.82, Math.min(2.15, cam.zoom - e.deltaY * 0.001));
  };

  const hoverMarket = tooltip ? snapshot.markets[tooltip.key] : null;
  const hoverMetric = tooltip ? metrics.get(tooltip.key) : null;
  const topAppName =
    hoverMetric && hoverMetric.rows[0]
      ? snapshot.apps[hoverMetric.rows[0].id]?.name ?? ''
      : '';

  return (
    <div ref={wrapRef} className="relative h-full w-full">
      <canvas
        ref={canvasRef}
        className="globe-canvas block h-full w-full"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          camRef.current.hovered = null;
          setTooltip(null);
        }}
        onWheel={handleWheel}
        onDoubleClick={() => {
          camRef.current.targetZoom = camRef.current.zoom > 1.25 ? 1 : 1.5;
        }}
        aria-label={locale === 'zh' ? '全球付费 App 热度 3D 地球仪' : 'Global Paid App Heat 3D Globe'}
      />

      {tooltip && hoverMarket && hoverMetric && (
        <div
          className="glass-panel pointer-events-none fixed z-40 rounded-xl px-3 py-2 text-xs shadow-2xl"
          style={{
            left: Math.min(window.innerWidth - 230, tooltip.x + 14),
            top: Math.max(12, tooltip.y - 12),
            color: 'var(--fg)',
          }}
        >
          <div className="flex items-center justify-between gap-4">
            <span className="font-semibold">
              {locale === 'zh' ? hoverMarket.zh : hoverMarket.en}{' '}
              <span className="font-mono-num opacity-60">{hoverMarket.code}</span>
            </span>
            <span className="font-mono-num font-bold" style={{ color: 'var(--accent)' }}>
              {hoverMetric.displayValue}
            </span>
          </div>
          {topAppName && (
            <div className="mt-0.5 truncate max-w-[200px]" style={{ color: 'var(--fg-muted)' }}>
              #1 {topAppName}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
