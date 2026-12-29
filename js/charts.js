/* Leaflight — tiny canvas line charts (no dependencies). */
(function () {
  function lineChart(canvas, o) {
    const dpr = window.devicePixelRatio || 1;
    const W = canvas.clientWidth, H = canvas.clientHeight;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const L = 34, R = 8, T = 8, B = 16;
    const n = o.series[0].data.length;
    let lo = o.yMin != null ? o.yMin : Infinity, hi = o.yMax != null ? o.yMax : -Infinity;
    if (o.yMin == null || o.yMax == null) for (const s of o.series) for (const v of s.data) {
      if (o.yMin == null) lo = Math.min(lo, v);
      if (o.yMax == null) hi = Math.max(hi, v);
    }
    if (o.lines) for (const l of o.lines) { if (o.yMax == null) hi = Math.max(hi, l.y + 1); if (o.yMin == null) lo = Math.min(lo, l.y - 1); }
    if (hi - lo < 1e-6) hi = lo + 1;
    const pad = (hi - lo) * 0.06;
    if (o.yMin == null) lo -= pad;
    if (o.yMax == null) hi += pad;
    const X = i => L + (i / Math.max(1, n - 1)) * (W - L - R);
    const Y = v => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);

    // grid
    ctx.strokeStyle = 'rgba(31,61,43,0.10)'; ctx.lineWidth = 1;
    ctx.fillStyle = 'rgba(31,61,43,0.55)'; ctx.font = '10px ui-monospace, Menlo, monospace'; ctx.textAlign = 'right';
    for (let k = 0; k <= 3; k++) {
      const v = lo + (hi - lo) * (k / 3), y = Y(v);
      ctx.beginPath(); ctx.moveTo(L, y); ctx.lineTo(W - R, y); ctx.stroke();
      ctx.fillText(o.fmt ? o.fmt(v) : Math.round(v), L - 4, y + 3);
    }
    ctx.textAlign = 'left';
    ctx.fillText('day 1', L, H - 3);
    ctx.textAlign = 'right';
    ctx.fillText('day ' + n, W - R, H - 3);

    if (o.band) {
      ctx.fillStyle = o.band.color;
      ctx.fillRect(L, Y(o.band.hi), W - L - R, Y(o.band.lo) - Y(o.band.hi));
    }
    if (o.lines) for (const l of o.lines) {
      ctx.strokeStyle = l.color; ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.moveTo(L, Y(l.y)); ctx.lineTo(W - R, Y(l.y)); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = l.color; ctx.textAlign = 'left'; ctx.fillText(l.label, L + 4, Y(l.y) - 3);
    }
    for (const s of o.series) {
      ctx.strokeStyle = s.color; ctx.lineWidth = s.width || 2; ctx.lineJoin = 'round';
      if (s.dash) ctx.setLineDash(s.dash);
      ctx.beginPath();
      s.data.forEach((v, i) => i ? ctx.lineTo(X(i), Y(v)) : ctx.moveTo(X(i), Y(v)));
      ctx.stroke(); ctx.setLineDash([]);
    }
    if (o.cursor != null) {
      const x = X(o.cursor);
      ctx.strokeStyle = 'rgba(31,61,43,0.45)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x, T); ctx.lineTo(x, H - B); ctx.stroke();
      const i = Math.min(n - 1, Math.round(o.cursor));
      for (const s of o.series) {
        ctx.fillStyle = s.color;
        ctx.beginPath(); ctx.arc(X(i), Y(s.data[i]), 3, 0, Math.PI * 2); ctx.fill();
      }
    }
  }
  window.Charts = { lineChart };
})();
