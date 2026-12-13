// Dependency-free SVG multi-line chart: time axis, trend lines, shared tooltip, and a horizontally
// scrollable plot (drag or swipe) when the data spans more than the chosen window.
import { MONTHS, toUTC as toTime, fmtDate } from './format.js';

const DAY = 864e5;
const niceStep = (range, n) => {
  const raw = range / n, p = 10 ** Math.floor(Math.log10(raw)), f = raw / p;
  return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p;
};

function xTicks(t0, t1, maxTicks) {
  const span = (t1 - t0) / DAY, out = [];
  const d0 = new Date(t0);
  if (span > 730) {
    const years = Math.ceil(span / 365 / maxTicks);
    for (let y = d0.getUTCFullYear() + 1; Date.UTC(y, 0, 1) <= t1; y += years) out.push({ t: Date.UTC(y, 0, 1), label: String(y) });
    return out;
  }
  if (span > 50) {
    const step = [1, 2, 3, 6].find(s => span / 30.4 / s <= maxTicks) || 6;
    let m = d0.getUTCFullYear() * 12 + d0.getUTCMonth() + 1;
    m += (step - (m % step)) % step;
    for (; ; m += step) {
      const y = Math.floor(m / 12), mo = m % 12, t = Date.UTC(y, mo, 1);
      if (t > t1) break;
      out.push({ t, label: mo === 0 ? String(y) : `${MONTHS[mo]} ${String(y).slice(2)}` });
    }
    return out;
  }
  const step = [1, 2, 7, 14].find(s => span / s <= maxTicks) || 14;
  for (let t = Math.ceil(t0 / DAY / step) * step * DAY; t <= t1; t += step * DAY) {
    const d = new Date(t); out.push({ t, label: `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}` });
  }
  return out;
}

// opts: { series:[{key,label,color,unit,dec,points:[{date,v,change}],trend:[v|null]|null}],
//         normalize:boolean, windowDays:number (0 = fit everything), onWindow:({from,to})=>void }
// normalize: each line is scaled to its own min..max (over all its data) so different fields can share one chart.
export function drawChart(host, opts) {
  const { series, windowDays = 0, onWindow } = opts;
  const normalize = !!opts.normalize && series.length > 1;
  host.classList.add('chart-host');
  const dates = [...new Set(series.flatMap(s => s.points.map(p => p.date)))].sort();
  const stats = series.map(s => { const v = s.points.map(p => p.v); return { mn: Math.min(...v), mx: Math.max(...v) }; });
  const AX = normalize ? 0 : 44;
  let raf = 0, frac = 1, scroller = null;

  const render = () => {
    if (scroller) { const max = scroller.scrollWidth - scroller.clientWidth; frac = max > 0 ? scroller.scrollLeft / max : 1; }
    const viewW = Math.max(200, host.clientWidth - AX), H = viewW < 480 ? 280 : 340;
    const m = { l: 8, r: 12, t: 12, b: 26 };
    let t0 = toTime(dates[0]), t1 = toTime(dates[dates.length - 1]);
    if (t0 === t1) { t0 -= DAY * 3; t1 += DAY * 3; }
    const spanDays = (t1 - t0) / DAY;
    const W = windowDays && spanDays > windowDays ? Math.round(viewW * spanDays / windowDays) : viewW;
    const iw = W - m.l - m.r, ih = H - m.t - m.b;
    let lo, hi;
    if (normalize) { lo = -0.06; hi = 1.06; } else {
      lo = Math.min(...stats.map(s => s.mn)); hi = Math.max(...stats.map(s => s.mx));
      if (lo === hi) { lo -= 1; hi += 1; }
      const pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
    }
    const X = t => m.l + (t - t0) / (t1 - t0) * iw, Y = v => m.t + (1 - (v - lo) / (hi - lo)) * ih;
    const sc = (i, v) => (normalize ? (v - stats[i].mn) / ((stats[i].mx - stats[i].mn) || 1) : v);
    let grid = '', yax = '';
    if (normalize) grid = [0, .25, .5, .75, 1].map(f => `<line class="grid" x1="0" x2="${W}" y1="${Y(f).toFixed(1)}" y2="${Y(f).toFixed(1)}"/>`).join('');
    else {
      const step = niceStep(hi - lo, 5); const ticks = [];
      for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) ticks.push(+v.toFixed(6));
      grid = ticks.map(v => `<line class="grid" x1="0" x2="${W}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/>`).join('');
      yax = `<svg class="yax" width="${AX}" height="${H}" aria-hidden="true">${ticks.map(v => `<text class="ax" x="${AX - 6}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end">${+v.toFixed(2)}</text>`).join('')}</svg>`;
    }
    const xt = xTicks(t0, t1, Math.max(2, Math.floor(iw / 80))).map(k => `<text class="ax" x="${X(k.t).toFixed(1)}" y="${H - 7}" text-anchor="middle">${k.label}</text>`).join('');
    const path = (s, i, vals) => s.points.map((p, j) => (vals[j] == null ? '' : `${j && vals[j - 1] != null ? 'L' : 'M'}${X(toTime(p.date)).toFixed(1)},${Y(sc(i, vals[j])).toFixed(1)}`)).join('');
    const lines = series.map((s, i) => {
      const hasTrend = !!s.trend, dots = s.points.length <= 150 || W / s.points.length > 7;
      return `<g class="ser" data-k="${s.key}"><path d="${path(s, i, s.points.map(p => p.v))}" fill="none" stroke="${s.color}" stroke-width="${hasTrend ? 1.1 : 2.2}" stroke-opacity="${hasTrend ? .5 : 1}" stroke-linejoin="round"/>
        ${dots ? s.points.map(p => `<circle cx="${X(toTime(p.date)).toFixed(1)}" cy="${Y(sc(i, p.v)).toFixed(1)}" r="${hasTrend ? 1.8 : 2.4}" fill="${s.color}" fill-opacity="${hasTrend ? .65 : 1}"/>`).join('') : ''}
        ${hasTrend ? `<path d="${path(s, i, s.trend)}" fill="none" stroke="${s.color}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>` : ''}</g>`;
    }).join('');
    host.innerHTML = `<div class="cwrap">${yax}<div class="scroller"><div class="pw" style="width:${W}px">
      <svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Chart of ${series.map(s => s.label).join(', ')}, ${dates.length} dates">
      ${grid}${xt}${lines}
      <line class="cross" y1="${m.t}" y2="${m.t + ih}" x1="0" x2="0" style="display:none"/><g class="hots"></g>
      <rect class="hit" x="${m.l}" y="${m.t}" width="${iw}" height="${ih}" fill="transparent"/></svg><div class="tip" role="status" hidden></div></div></div></div>
      ${W > viewW ? '<p class="muted small hint">Drag or swipe sideways to move through time</p>' : ''}`;
    scroller = host.querySelector('.scroller');
    const tip = host.querySelector('.tip'), hit = host.querySelector('.hit'), cross = host.querySelector('.cross'), hots = host.querySelector('.hots');
    scroller.scrollLeft = frac * (scroller.scrollWidth - scroller.clientWidth);

    const show = ev => {
      const r = hit.getBoundingClientRect(), px = ev.clientX - r.left + m.l;
      let best = dates[0], bd = Infinity;
      for (const d of dates) { const dd = Math.abs(X(toTime(d)) - px); if (dd < bd) { bd = dd; best = d; } }
      const x = X(toTime(best));
      cross.setAttribute('x1', x); cross.setAttribute('x2', x); cross.style.display = '';
      let dotsHtml = '', rowsHtml = '', topY = Infinity;
      series.forEach((s, i) => {
        const p = s.points.find(q => q.date === best);
        if (!p) return;
        const y = Y(sc(i, p.v)); topY = Math.min(topY, y);
        dotsHtml += `<circle cx="${x}" cy="${y}" r="5" fill="${s.color}" stroke="var(--surface)" stroke-width="2"/>`;
        rowsHtml += `<div><span class="sw" style="background:${s.color}"></span>${s.label} <b>${p.v.toFixed(s.dec)}${s.unit ? ' ' + s.unit : ''}</b>${p.change ? ` <span class="muted">${p.change}</span>` : ''}</div>`;
      });
      hots.innerHTML = dotsHtml;
      tip.hidden = false; tip.innerHTML = `<b>${fmtDate(best)}</b>${rowsHtml}`;
      const tw = tip.offsetWidth, th = tip.offsetHeight, sl = scroller.scrollLeft;
      tip.style.left = Math.min(Math.max(x - tw / 2, sl), sl + viewW - tw) + 'px';
      tip.style.top = Math.max(0, Math.min(topY - th - 12, H - th - 4)) + 'px';
    };
    const hide = () => { cross.style.display = 'none'; hots.innerHTML = ''; tip.hidden = true; };
    let drag = null;
    hit.addEventListener('pointerdown', e => {
      show(e);
      if (e.pointerType === 'mouse') { drag = { x: e.clientX, sl: scroller.scrollLeft }; hit.setPointerCapture(e.pointerId); scroller.classList.add('grab'); }
    });
    hit.addEventListener('pointermove', e => { if (drag) { scroller.scrollLeft = drag.sl - (e.clientX - drag.x); hide(); } else show(e); });
    const end = () => { drag = null; scroller.classList.remove('grab'); };
    hit.addEventListener('pointerup', end); hit.addEventListener('pointercancel', () => { end(); hide(); });
    hit.addEventListener('pointerleave', () => { if (!drag) hide(); });
    scroller.addEventListener('scroll', () => { hide(); cancelAnimationFrame(raf); raf = requestAnimationFrame(win); }, { passive: true });

    const iso = px => new Date(t0 + (Math.min(Math.max(px, m.l), m.l + iw) - m.l) / iw * (t1 - t0)).toISOString().slice(0, 10);
    function win() { if (onWindow) onWindow({ from: iso(scroller.scrollLeft), to: iso(scroller.scrollLeft + viewW) }); }
    win();
  };
  render();
  let w = host.clientWidth;
  const ro = new ResizeObserver(() => { if (Math.abs(host.clientWidth - w) > 1) { w = host.clientWidth; render(); } });
  ro.observe(host);
  return { destroy: () => { ro.disconnect(); cancelAnimationFrame(raf); } };
}
