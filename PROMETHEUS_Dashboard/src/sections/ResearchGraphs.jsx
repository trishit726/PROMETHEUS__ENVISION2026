import { useEffect, useMemo, useState } from 'react';
import { Plot } from '../components/PlotlyChart';
import { loadMonitor } from '../data/eventMonitor';

const entries=[
  ['anomaly_intervals_by_channel','Anomaly count per channel','Mission EDA','/eda/figures/anomaly_intervals_by_channel.png'],
  ['sampling_intervals','Median sampling intervals','Mission EDA','/eda/figures/sampling_intervals.png'],
  ['annotation_categories','Annotation categories','Mission EDA','/eda/figures/annotation_categories.png'],
  ['annotation_timeline','Annotation timeline','Mission EDA','/eda/figures/annotation_timeline.png'],
  ['hourly_correlations','Hourly channel correlations','Mission EDA','/eda/figures/hourly_correlations.png'],
  ['example_telemetry','Example telemetry','Mission EDA',null],
  ['combined_metrics','Window and event metrics','Event Monitor','/eda/model/combined_metrics.png'],
  ['confusion_matrix','Window confusion matrix','Event Monitor','/eda/model/confusion_matrix.png'],
  ['event_recall','Event recall by category','Event Monitor','/eda/model/event_recall.png'],
  ['alert_example','Alert example','Event Monitor','/eda/model/alert_example.png'],
  ['geometry','Euclidean and Riemannian geometry','Illustration','/eda/figures/riemannian_vs_euclidean.png']
];
const white='#f3f3f3', grey='#a3a3a3', grid='#282828';
const axis={gridcolor:grid,zerolinecolor:'#444',linecolor:'#444',tickfont:{color:grey,size:11},automargin:true};
const monoScale=[[0,'#111111'],[0.5,'#555555'],[1,'#ffffff']];
const snapshots=[
  ['original-cell-13-2.png','Sampling intervals'],
  ['original-cell-13-4.png','Annotation categories'],
  ['original-cell-13-6.png','Channel correlations'],
  ['original-cell-18-2.png','Anomaly intervals'],
  ['original-cell-18-4.png','Annotation timeline'],
  ['original-cell-27-2.png','SPD geometry']
];

function modelFigure(id,metrics,replay) {
  if(!metrics) return null;
  const ev=metrics.event;
  const bar=(x,y)=>[{type:'bar',orientation:'h',x,y,text:x.map(v=>v.toFixed(2)+'%'),
    textposition:'outside',cliponaxis:false,marker:{color:white},hovertemplate:'%{y}: %{x:.2f}%<extra></extra>'}];
  if(id==='combined_metrics') return {data:bar(
    [metrics.precision*100,metrics.recall*100,100*ev.matched_alert_episodes/ev.alert_episodes,100*ev.event_recall],
    ['Window precision','Window recall','Event precision','Event recall']),
    layout:{xaxis:{title:'Percent',range:[0,110]}}};
  if(id==='event_recall') return {data:bar(
    [100*ev.event_recall,100*ev.rare_event_recall,100*ev.strict_anomaly_event_recall],
    ['All target events','Rare Event','Strict Anomaly']),layout:{xaxis:{title:'Any-overlap recall (%)',range:[0,110]}}};
  if(id==='confusion_matrix') return {data:[{type:'heatmap',z:metrics.confusion_matrix,
    x:['Predicted normal','Predicted alert'],y:['Actual normal','Actual target'],
    text:metrics.confusion_matrix.map(row=>row.map(String)),texttemplate:'%{text}',colorscale:monoScale,
    hovertemplate:'%{y} · %{x}: %{z}<extra></extra>'}],layout:{xaxis:{title:'Prediction'},yaxis:{title:'Reference'}}};
  if(id==='alert_example'&&replay) {
    const i=replay.rows.findIndex(r=>r.flag);
    const rows=replay.rows.slice(Math.max(0,i-12),i+13);
    const x=rows.map(r=>new Date(r.t).toISOString());
    return {data:[
      {type:'scatter',mode:'lines+markers',x,y:rows.map(r=>r.score),name:'Model score',line:{color:white,width:2}},
      {type:'scatter',mode:'lines',x:[x[0],x.at(-1)],y:[replay.config.threshold,replay.config.threshold],
        name:'Threshold',line:{color:grey,dash:'dash'}}
    ],layout:{xaxis:{title:'Recorded time (UTC)'},yaxis:{title:'Model score'}}};
  }
  return null;
}

function styleFigure(figure,id) {
  if(!figure) return null;
  const data=figure.data.map((trace,i)=>{
    const t={...trace};
    if(t.type==='bar') {
      t.marker={color:white};
      if(t.orientation==='h'&&Array.isArray(t.y)) {
        t.y=t.y.map(v=>String(v).split(' · ')[0]);
        t.text=t.x.map(String);t.textposition='outside';t.cliponaxis=false;
      }
    } else if(t.type==='heatmap') {
      t.colorscale=monoScale;
    } else if(t.type==='scatter') {
      t.line={...t.line,color:i===0?white:grey};
      t.marker={...t.marker,color:i===0?white:grey};
    }
    return t;
  });
  const old=figure.layout||{};
  const height=data.some(t=>t.type==='bar'&&t.orientation==='h')?Math.max(470,data[0].y.length*25+115):470;
  return {data,layout:{...old,title:undefined,autosize:true,width:undefined,height,
    paper_bgcolor:'#0a0a0a',plot_bgcolor:'#0a0a0a',
    font:{family:'JetBrains Mono, monospace',color:white,size:12},
    margin:{l:id==='anomaly_intervals_by_channel'||id==='sampling_intervals'?105:80,r:65,t:24,b:75},
    xaxis:{...old.xaxis,...axis},yaxis:{...old.yaxis,...axis},
    legend:{...old.legend,orientation:'h',y:-0.22,font:{color:grey,size:11}},
    hoverlabel:{bgcolor:'#111',font:{color:white}}}};
}

export function ResearchGraphs() {
  const [index,setIndex]=useState(0);
  const [figures,setFigures]=useState(null);
  const [metrics,setMetrics]=useState(null);
  const [replay,setReplay]=useState(null);
  const [error,setError]=useState('');
  const [imageOpen,setImageOpen]=useState(null);
  const [id,title,group,image]=entries[index];
  useEffect(()=>{
    Promise.all(['/eda/research-figures.json','/event-monitor/model.json'].map(async url=>{
      const r=await fetch(url); if(!r.ok) throw new Error('Unable to load research data'); return r.json();
    })).then(([f,m])=>{setFigures(f);setMetrics(m.metrics);}).catch(e=>setError(e.message));
  },[]);
  useEffect(()=>{
    if(id==='alert_example'&&!replay) loadMonitor().then(setReplay).catch(e=>setError(e.message));
  },[id,replay]);
  const figure=useMemo(()=>styleFigure(figures?.[id]||modelFigure(id,metrics,replay),id),[figures,metrics,replay,id]);
  function select(i){setIndex(i);setImageOpen(null);}
  useEffect(()=>{
    if(!imageOpen) return;
    const key=e=>{if(e.key==='Escape') setImageOpen(false);};
    window.addEventListener('keydown',key);return ()=>window.removeEventListener('keydown',key);
  },[imageOpen]);
  return <div className="min-h-screen bg-bg text-fg">
    <header className="border-b border-line">
      <div className="mx-auto flex max-w-shell items-center justify-between px-5 py-4 font-mono text-xs">
        <span className="tracking-widest">PROMETHEUS / RESEARCH</span>
        <a href="#/dashboard" className="border border-line px-4 py-2 hover:bg-inv-bg hover:text-inv-fg">← Dashboard</a>
      </div>
    </header>
    <main className="mx-auto max-w-shell px-5 py-10 md:px-8">
      <p className="font-mono text-xs uppercase tracking-widest text-fg-muted">ESA Mission 2 / Colab outputs</p>
      <h1 className="mt-3 font-display text-5xl md:text-7xl">Research graphs</h1>
      <p className="mt-3 max-w-2xl font-sans text-sm text-fg-muted">Explore the original notebook results with interactive charts. Hover for values, zoom and reset using the chart controls.</p>
      <div className="mt-8 grid gap-5 lg:grid-cols-[230px_minmax(0,1fr)]">
        <nav aria-label="Research graphs" className="border border-line p-3">
          {['Mission EDA','Event Monitor','Illustration'].map(g=><div key={g} className="mb-4 last:mb-0">
            <p className="px-2 py-2 font-mono text-[10px] uppercase tracking-widest text-fg-muted">{g}</p>
            {entries.map(([key,label,section],i)=>section===g&&<button key={key} onClick={()=>select(i)}
              aria-current={i===index?'true':undefined}
              className={`block w-full px-2 py-2 text-left font-mono text-xs ${i===index?'bg-inv-bg text-inv-fg':'text-fg-muted hover:bg-surface'}`}>{label}</button>)}
          </div>)}
        </nav>
        <section className="relative min-w-0 self-start border border-line bg-surface p-3 md:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3 font-mono text-xs uppercase tracking-widest text-fg-muted">
            <h2>{title}</h2><span>{String(index+1).padStart(2,'0')} / {entries.length}</span>
          </div>
          {error?<p role="alert" className="py-8">{error}</p>:id==='geometry'?
            <iframe title={title} src="/eda/figures/riemannian_vs_euclidean.html" className="mt-3 h-[480px] w-full border-0"/>:
            figure?<Plot data={figure.data} layout={figure.layout}
              config={{responsive:true,displaylogo:false,scrollZoom:true,modeBarButtonsToRemove:['lasso2d','select2d']}}
              useResizeHandler style={{width:'100%',height:figure.layout.height+'px'}}/>:
              <p role="status" className="py-12">Loading graph…</p>}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3 font-mono text-xs">
            <div className="flex gap-2">
              <button disabled={index===0} onClick={()=>select(index-1)} className="border border-line px-3 py-2 disabled:opacity-30">← Previous</button>
              <button disabled={index===entries.length-1} onClick={()=>select(index+1)} className="border border-line px-3 py-2 disabled:opacity-30">Next →</button>
            </div>
            {image&&<button onClick={()=>setImageOpen({src:image,title})} className="underline">View original Colab image</button>}
          </div>
          {group==='Illustration'&&<p className="mt-3 text-xs text-fg-muted">Synthetic SPD example. Event Monitor v1 uses robust channel deviations.</p>}
        </section>
      </div>
      <section className="mt-10 border-t border-line pt-5">
        <h2 className="font-display text-3xl">Original notebook images</h2>
        <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
          {snapshots.map(([file,label])=><button key={file} onClick={()=>setImageOpen({src:'/eda/figures/'+file,title:label})}
            className="border border-line p-2 text-left font-mono text-xs">
            <img src={'/eda/figures/'+file} alt="" loading="lazy" className="h-20 w-full bg-surface object-contain"/>
            <span className="mt-2 block text-fg-muted">{label}</span>
          </button>)}
        </div>
      </section>
    </main>
    {imageOpen&&<div role="dialog" aria-modal="true" aria-label="Original Colab image" className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4" onClick={()=>setImageOpen(null)}>
      <div className="max-h-full max-w-5xl overflow-auto border border-line bg-surface p-3" onClick={e=>e.stopPropagation()}>
        <button autoFocus onClick={()=>setImageOpen(null)} className="mb-3 block ml-auto border border-line px-3 py-2 font-mono text-xs">Close ×</button>
        <img src={imageOpen.src} alt={imageOpen.title+' original notebook output'} className="max-h-[75vh] max-w-full object-contain"/>
      </div>
    </div>}
  </div>;
}
