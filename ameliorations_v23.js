/* Poids & Sommeil V2.3 extension, loaded AFTER app.js. */
(() => {
  'use strict';
  const metric = document.getElementById('metric');
  const periodMetric = document.getElementById('periodMetric');
  for (const sel of [metric, periodMetric]) {
    if (!sel || [...sel.options].some(o => o.value === 'firstStretch')) continue;
    const opt = document.createElement('option');
    opt.value = 'firstStretch';
    opt.textContent = 'Sommeil avant le premier réveil';
    sel.append(opt);
  }
  const originalValue = value;
  value = function(entry, name) {
    if (name !== 'firstStretch') return originalValue(entry, name);
    const s = stats(entry);
    if (!s || !s.wakes.length) return null;
    return (s.wakes[0].time - s.bed + 1440) % 1440;
  };
  const originalLabelValue = labelValue;
  labelValue = function(v, m, avg = false) {
    if (m === 'firstStretch') return v == null ? '—' : duration(v);
    return originalLabelValue(v, m, avg);
  };
  const originalParseAxis = parseAxis;
  parseAxis = function(s, m) {
    return originalParseAxis(s, m === 'firstStretch' ? 'sleep' : m);
  };

  // Show a calendar cue without falsely assigning a weekly mean to a single weekend day.
  const style = document.createElement('style');
  style.textContent = `
    #periodRows tr.weekend-day, #periodRows tr.weekend-day td { background: #f6eefa !important; }
    #periodRows tr.weekend-day:hover, #periodRows tr.weekend-day:hover td { background: #eee0f6 !important; }
    .weekend-cue { display:inline-block; margin-left:7px; padding:2px 6px;
      background:#f1e5f8; color:#67417b; border-radius:6px; font-size:11px; white-space:nowrap; }
    #wakeType { margin: 6px 0 14px; }
  `;
  document.head.append(style);
  function localDate(s) { return new Date(s + 'T12:00:00'); }
  function isWeekend(s) { return [0,6].includes(localDate(s).getDay()); }
  function countWeekend(start, end) {
    let n = 0, d = localDate(start), last = localDate(end);
    for (; d <= last; d.setDate(d.getDate()+1)) if ([0,6].includes(d.getDay())) n++;
    return n;
  }
  const oldPeriods = periods;
  periods = function() {
    oldPeriods();
    if (document.getElementById('period').hidden) return;
    const g = document.getElementById('group').value;
    const maxDate = document.getElementById('pto').value;
    const blockSize = Math.min(365, Math.max(1, Number(document.getElementById('block').value) || 10));
    for (const tr of document.querySelectorAll('#periodRows tr')) {
      const cell = tr.cells[0];
      if (!cell) continue;
      const key = cell.textContent.trim();
      let n = 0;
      if (g === 'day') {
        if (isWeekend(key)) { tr.classList.add('weekend-day'); n = 1; }
      } else {
        let start = key, end;
        if (g === 'week') end = add(start, 6);
        else if (g === 'month') {
          start = key + '-01';
          const d = localDate(start); d.setMonth(d.getMonth()+1); d.setDate(0);
          end = iso(d);
        } else end = add(start, blockSize-1);
        if (maxDate && end > maxDate) end = maxDate;
        n = countWeekend(start,end);
      }
      if (n) {
        const chip = document.createElement('span');
        chip.className = 'weekend-cue';
        chip.textContent = g === 'day' ? 'WE' : n + ' j WE';
        chip.title = g === 'day' ? 'Samedi ou dimanche' : 'Nombre de samedis et dimanches dans cette période';
        cell.append(chip);
      }
    }
  };

  // Three simultaneous half-hour histograms; the night filter applies to all three.
  const filter = document.getElementById('filter');
  if (filter) filter.options[0].textContent = 'Toutes les nuits';
  const originalCard = document.getElementById('hist')?.closest('.card');
  if (originalCard) {
    const heading = originalCard.querySelector('h2');
    if (heading) heading.textContent = 'Réveils intermédiaires (par 30 min)';
    const note = originalCard.querySelector('p.hint');
    if (note) note.textContent = 'Tous les horaires de réveil au milieu de la nuit, sans le lever définitif. Le filtre ci-dessus s’applique aux trois histogrammes.';
    let anchor = originalCard;
    for (const [id,tip,title,description] of [
      ['histFinal','histFinalTip','Réveils définitifs (par 30 min)','Une observation par nuit : heure du lever définitif.'],
      ['histCombined','histCombinedTip','Tous les réveils confondus (par 30 min)','Réveils intermédiaires et réveils définitifs additionnés.']
    ]) {
      const card = document.createElement('div');
      card.className = 'card';
      const h = document.createElement('h2');h.textContent = title;
      const wrap = document.createElement('div');wrap.className='chartwrap';
      const canvas = document.createElement('canvas');canvas.id=id;
      const tooltip = document.createElement('div');tooltip.id=tip;tooltip.className='tooltip';tooltip.hidden=true;
      wrap.append(canvas,tooltip);
      const note = document.createElement('p');note.className='hint';note.textContent=description;
      card.append(h,wrap,note);anchor.insertAdjacentElement('afterend',card);anchor=card;
      bindTip(id,tip);
    }
  }
  const binControls=document.createElement('div');
  binControls.style.cssText='display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin:12px 0';
  binControls.innerHTML='<label for="binPreset">Largeur des classes</label><select id="binPreset"><option value="60">1 heure</option><option value="30" selected>30 minutes</option><option value="custom">Personnalisée</option></select><label id="binCustomLabel" hidden>Minutes <input id="binCustom" type="number" min="1" max="720" step="1" value="15" style="width:80px"></label>';
  if(originalCard)originalCard.insertBefore(binControls,originalCard.querySelector('.chartwrap'));
  const preset=binControls.querySelector('#binPreset'),custom=binControls.querySelector('#binCustom');
  preset.addEventListener('change',()=>{binControls.querySelector('#binCustomLabel').hidden=preset.value!=='custom';histogram()});
  custom.addEventListener('change',histogram);
  function clock(min){min=((Math.round(min)%1440)+1440)%1440;return String(Math.floor(min/60)).padStart(2,'0')+':'+String(min%60).padStart(2,'0')}
  function drawHistogram(id,type) {
    const width=preset.value==='custom'?Math.max(1,Math.min(720,Math.round(Number(custom.value)||15))):Number(preset.value);
    const count=Math.ceil(1440/width);
    const bins=Array(count).fill(0),[from,to]=range(),nightFilter=document.getElementById('filter').value;
    for (const [day,entry] of Object.entries(db)) {
      if (day<from||day>to) continue;
      const s=stats(entry);if(!s)continue;
      if(nightFilter==='single'&&s.count!==1)continue;
      if(nightFilter==='multi'&&s.count<2)continue;
      if(nightFilter==='awake'&&s.awake<=0)continue;
      const times=[];
      if(type!=='final')times.push(...s.wakes.map(w=>w.time));
      if(type!=='intermediate')times.push(s.rise);
      for(const t of times)bins[Math.floor((((t%1440)+1440)%1440)/width)]++;
    }
    const canvas=document.getElementById(id);
    if(!canvas)return;
    const w=Math.max(260,canvas.getBoundingClientRect().width),h=canvas.getBoundingClientRect().height||300,ratio=devicePixelRatio||1;
    canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);
    const c=canvas.getContext('2d');c.scale(ratio,ratio);hits[id]=[];
    const max=Math.max(1,...bins),step=max<=10?1:Math.ceil(max/5),topMax=Math.ceil(max/step)*step;
    const left=48,right=w-14,top=16,bottom=h-42;
    c.font='12px sans-serif';
    for(let n=0;n<=topMax;n+=step){const y=bottom-n/topMax*(bottom-top);c.strokeStyle='#e0e7ef';c.beginPath();c.moveTo(left,y);c.lineTo(right,y);c.stroke();c.fillStyle='#5d6f82';c.textAlign='right';c.fillText(String(n),left-8,y+4)}
    const bw=(right-left)/count;
    for(let i=0;i<count;i++){
      const bh=bins[i]/topMax*(bottom-top),x=left+i*bw,y=bottom-bh;
      c.fillStyle=type==='final'?'#18a38c':type==='both'?'#915fd2':'#126db8';
      c.fillRect(x+0.6,y,Math.max(1,bw-1.2),bh);
      if(i%Math.max(1,Math.ceil(count/8))===0){c.fillStyle='#5d6f82';c.textAlign='center';c.fillText(clock(i*width),x+bw/2,bottom+20)}
      const start=clock(i*width),end=clock(Math.min(1440,(i+1)*width));
      hits[id].push({x:x+bw/2,y:Math.max(top+10,y+Math.max(4,bh/2)),text:`${start}–${end}\n${bins[i]} réveil(s)`});
    }
  }
  histogram=function(){if(document.getElementById('trend').hidden)return;drawHistogram('hist','intermediate');drawHistogram('histFinal','final');drawHistogram('histCombined','both')};
  // Existing handlers call the globally reassigned histogram()/periods() functions.
  if (!document.getElementById('period').hidden) periods();
  if (!document.getElementById('trend').hidden) trend();
})();
