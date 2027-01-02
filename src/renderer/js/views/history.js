import { $, h, icon, toast, errMsg } from '../ui.js';
import { tr, code } from '../i18n.js';
import { S, cur } from '../state.js';

const seconds = n => (n / 1000).toFixed(1) + ' s';
const mean = list => list.reduce((total,n) => total + n,0) / list.length;
const metric = (name,value) => h('div', {}, h('small', {},name), h('strong', {},value));
const stamp = record => record.t ? new Date(record.t).toLocaleDateString(code,{day:'numeric',month:'short'}) : '';

function graph(records, key, format, label) {
  const values = records.map(r => r[key]);
  const valid = values.filter(v => v > 0);
  if (!valid.length) return h('div',{class:'no-readings'},icon('gauge'),key === 'fps' ? 'No FPS readings yet' : 'No startup times yet');
  const ceiling = Math.max(...valid) * 1.12;
  const chart = h('div',{class:'session-graph', role:'group', 'aria-label':tr(label)});
  const readout = h('output', {});
  const cols = h('div',{class:'trace'});
  const show = i => {
    const r = records[i];
    readout.textContent = [stamp(r),values[i] ? format(values[i]) : '—'].filter(Boolean).join('  ·  ');
    Array.from(cols.children).forEach((c,j) => c.classList.toggle('current',j === i));
  };
  values.forEach((value,i) => {
    const column = h('button',{type:'button', title:[stamp(records[i]),value ? format(value) : '—'].join('  ·  '),
      onpointerenter:() => show(i), onfocus:() => show(i), onclick:() => show(i) });
    if (value > 0) column.append(h('i',{style:'height:' + (100 * value / ceiling) + '%'}));
    cols.append(column);
  });
  show(values.findLastIndex(v => v > 0));
  chart.append(h('div',{class:'card-head'},h('b',{},label),readout),cols,
    h('div',{class:'axis'},h('span',{},stamp(records[0])),records.length > 1 ? h('span',{},stamp(records.at(-1))) : null));
  return chart;
}

export function renderHistory() {
  const p = cur(), box = $('#hist');
  const all = S.stats[p.id]?.history || [];
  if (!all.length) return box.replaceChildren(h('div',{class:'empty'},'No sessions yet - play once to start recording'));
  const expanded = box.dataset.range === 'all';
  const recent = expanded ? all : all.slice(-14);
  const starts = recent.map(x=>x.startMs).filter(n=>n>0);
  const fps = recent.map(x=>x.fps).filter(n=>n>0);
  const plot = h('div',{class:'history-plot'});
  const modes = h('div',{class:'seg'});
  function choose(key) {
    for (const button of modes.children) {
      const on = button.dataset.metric === key;
      button.classList.toggle('on', on);
      button.setAttribute('aria-pressed', String(on));
    }
    plot.replaceChildren(key === 'fps' ? graph(recent,key,v => v + ' FPS','FPS you logged') :
      graph(recent,key,seconds,'Startup time (click to main menu)'));
  }
  for (const [key,name] of [['startMs','Startup'],['fps','FPS']])
    modes.append(h('button',{'data-metric':key,onclick:()=>choose(key)},name));
  choose(starts.length ? 'startMs' : 'fps');
  const input = h('input',{class:'input',id:'fps-entry',type:'number',min:1,max:4999,required:true,placeholder:'Avg FPS'});
  const save = h('button',{class:'btn',type:'submit'},icon('gauge',16),'Save');
  const form = h('form',{class:'record-fps',onsubmit:async e => {
    e.preventDefault();
    save.disabled = true;
    try {
      S.stats = await nexo.logFps(p.id,input.value);
      if (p === cur()) { renderHistory(); $('#hist [data-metric=fps]')?.click(); }
      toast('FPS saved for your last session','ok');
    } catch (error) { toast(errMsg(error),'err'); save.disabled = false; }
  }},h('label',{for:'fps-entry'},'Log FPS for last session'),h('small',{},'Press F3 in game and enter your average FPS.'),
    h('div',{class:'row'},input,save));
  box.replaceChildren(
    h('div',{class:'history-head'},all.length > 14 ? h('select',{class:'input sm','aria-label':tr('Sessions'),onchange:e => {
      box.dataset.range = e.target.value;
      const key = $('.on',modes).dataset.metric;
      renderHistory();
      $('#hist [data-metric=' + key + ']').click();
    }}, h('option',{value:'recent',selected:!expanded}, 'Last 14 sessions'),
    h('option',{value:'all',selected:expanded},tr('Sessions') + ' · ' + all.length)) : h('small',{},tr('Sessions') + ' · ' + all.length),modes),
    h('div',{class:'metrics'},metric('Avg startup',starts.length ? seconds(mean(starts)) : '—'),
      metric('Fastest',starts.length ? seconds(Math.min(...starts)) : '—'),
      metric('Avg FPS (logged)',fps.length ? Math.round(mean(fps)) : '—'),
      metric('Sessions',all.length)),
    h('div',{class:'history-bottom'},plot,form));
}
