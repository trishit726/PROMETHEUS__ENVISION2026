import { useMemo, useState } from 'react';
import { Plot } from '../components/PlotlyChart';
import { channelDeviation, pct, utc } from '../data/eventMonitor';
import { scoreLstm } from '../data/lstmMonitor';

export function Chart({data,layout={},theme,onClick}) {
  const dark=theme!=='light';
  const fg=dark?'#e5e7eb':'#222';
  const grid=dark?'#30343c':'#d8dce2';
  return <Plot data={data} layout={{
    autosize:true,height:340,margin:{l:65,r:20,t:20,b:55},
    paper_bgcolor:'transparent',plot_bgcolor:'transparent',
    font:{color:fg,family:'Inter Tight, sans-serif'},
    xaxis:{gridcolor:grid,automargin:true},
    yaxis:{gridcolor:grid,automargin:true},
    ...layout
  }} config={{responsive:true,displaylogo:false}} useResizeHandler onClick={onClick}
    style={{width:'100%',height:'100%'}}/>;
}

function Heading({number,title,children}) {
  return <header className="mb-6 border-t border-line pt-6">
    <p className="font-mono text-xs uppercase tracking-widest text-fg-muted">{number} / PROMETHEUS</p>
    <h2 className="mt-2 font-display text-4xl md:text-5xl">{title}</h2>
    {children && <p className="mt-3 max-w-3xl font-sans text-sm leading-relaxed text-fg-muted">{children}</p>}
  </header>;
}

export function EventMonitor({data,model,selectModel,modelLoading,modelError,cursor,setCursor,playing,setPlaying,speed,setSpeed,jump,theme}) {
  const {config,rows,means,episodes}=data;
  const [channel,setChannel]=useState(0);
  const [page,setPage]=useState(0);
  const [filter,setFilter]=useState('all');
  const current=rows[cursor];
  const metrics=config.metrics;
  const event=metrics.event;
  const n=config.channels.length;
  const reconstruction=useMemo(()=>data.lstm ? scoreLstm(data.lstm,cursor) : null,[data.lstm,cursor]);
  const top=useMemo(() => config.channels.map((ch,i)=>({
    ...ch,index:i,z:reconstruction ? reconstruction.errors[i] : channelDeviation(means[cursor*n+i],i,config)
  })).sort((a,b)=>b.z-a.z).slice(0,3),[cursor,means,n,config,reconstruction]);
  const view=useMemo(() => {
    const start=Math.max(0,cursor-48),end=Math.min(rows.length,cursor+49);
    return rows.slice(start,end).map((r,j)=>({...r,index:start+j}));
  },[rows,cursor]);
  const x=view.map(r=>new Date(r.t).toISOString());
  const chartScore=[
    {x,y:view.map(r=>r.score),customdata:view.map(r=>r.index),type:'scatter',mode:'lines+markers',
      name:'Model score',line:{color:'#55b9e8',width:2},marker:{size:5},
      hovertemplate:'%{x}<br>Score %{y:.3f}<extra></extra>'},
    {x:[x[0],x[x.length-1]],y:[config.threshold,config.threshold],type:'scatter',mode:'lines',
      name:'Fixed threshold',line:{color:'#e5a54c',dash:'dash'}},
    {x:view.filter(r=>r.flag).map(r=>new Date(r.t).toISOString()),y:view.filter(r=>r.flag).map(r=>r.score),
      customdata:view.filter(r=>r.flag).map(r=>r.index),type:'scatter',mode:'markers',
      name:'Flagged window',marker:{color:'#f27661',size:8},
      hovertemplate:'%{x}<br>Flagged score %{y:.3f}<extra></extra>'},
    {x:[new Date(current.t).toISOString()],y:[current.score],customdata:[cursor],type:'scatter',
      mode:'markers',name:'Current window',marker:{color:theme==='light'?'#111111':'#ffffff',size:15,symbol:'circle-open',line:{width:3}},
      hovertemplate:'Current window<br>%{x}<br>Score %{y:.3f}<extra></extra>'}
  ];
  const chartChannel=[{x,y:view.map(r=>means[r.index*n+channel]),type:'scatter',mode:'lines',
    name:config.channels[channel].key,line:{color:'#55b9e8',width:2}}];
  const filtered=useMemo(()=>episodes.filter(e=>{
    if(filter==='all') return true;
    const segment=rows.slice(e.index,e.lastIndex+1).filter(r=>r.flag);
    return segment.some(r=>r[filter]?.length);
  }),[episodes,rows,filter]);
  const pages=Math.max(1,Math.ceil(filtered.length/10));
  const safePage=Math.min(page,pages-1);
  const selectedRef=current.anomaly.length?'Anomaly':current.rare.length?'Rare Event':'Unlabelled';
  const cards=[
    ['Window precision',pct(metrics.precision)],['Window recall',pct(metrics.recall)],
    ['Event precision',pct(event.matched_alert_episodes/event.alert_episodes)],
    ['Event recall',pct(event.event_recall)]
  ];
  return <>
    <section id="overview" className="scroll-mt-20 py-10">
      <Heading number="01" title="Event Monitor">
        Frozen 47-channel models · ESA Mission 2 historical test. The alert target combines Anomaly and Rare Event annotations. A flagged window is a review signal.
      </Heading>
      <div className="mb-5 flex flex-wrap items-center gap-4 border border-line bg-surface p-4">
        <label className="flex flex-wrap items-center gap-3 font-mono text-xs uppercase text-fg-muted">
          Model
          <select value={model} disabled={modelLoading} onChange={e=>selectModel(e.target.value)}
            className="border border-line bg-surface px-3 py-2 font-sans text-sm normal-case text-fg">
            <option value="statistical">Statistical model (.npz)</option>
            <option value="lstm">LSTM autoencoder (.pt)</option>
          </select>
        </label>
        <p role="status" className="font-sans text-xs text-fg-muted">
          {modelLoading ? 'Loading LSTM weights and replay…' : modelError || 'Switch models to compare scores, alerts and test metrics.'}
        </p>
      </div>
      <div className="grid grid-cols-2 gap-px border border-line bg-line lg:grid-cols-4">
        {cards.map(([label,value])=><div key={label} className="bg-surface p-5">
          <p className="font-mono text-xs uppercase text-fg-muted">{label}</p>
          <p className="mt-2 font-display text-4xl">{value}</p>
        </div>)}
      </div>
      <p className="mt-4 font-sans text-sm text-fg-muted">
        Test event recall {pct(event.event_recall)} · {event.detected_events}/{event.event_count} matched events.
        Rare-event recall {pct(event.rare_event_recall)}. Strict anomaly recall {pct(event.strict_anomaly_event_recall)} ({Math.round(event.strict_anomaly_event_recall*event.strict_anomaly_event_count)}/{event.strict_anomaly_event_count}).
        Category recall uses any overlapping flagged window.
      </p>
      <div className="mt-6 border border-line bg-surface p-4">
        <p className="font-mono text-xs uppercase text-fg-muted">Model score</p>
        <p className="mt-2 font-sans text-sm">{model==='lstm'
          ? 'LSTM autoencoder reconstruction error across 47 normalized channels in the last of 9 consecutive 30-minute windows.'
          : 'Mean of the three largest absolute, robustly scaled channel-mean deviations.'}
          {' '}Threshold {config.threshold.toFixed(3)}. Scores are unbounded and are not probabilities. Score scales differ between models.</p>
      </div>
    </section>
    <section id="telemetry" className="scroll-mt-20 py-10">
      <Heading number="02" title="Telemetry replay">
        Step through the recorded 30-minute windows. Channel names and units follow the anonymized ESA metadata.
      </Heading>
      <div className="flex flex-wrap items-center gap-3 border border-line bg-surface p-4">
        <button className="border border-line px-4 py-2 font-mono text-xs uppercase" onClick={()=>{
          if(cursor===rows.length-1) setCursor(0); setPlaying(!playing);
        }}>{playing?'Pause':'Play'}</button>
        <button className="border border-line px-3 py-2" onClick={()=>{setPlaying(false);setCursor(Math.max(0,cursor-1));}} aria-label="Previous window">←</button>
        <button className="border border-line px-3 py-2" onClick={()=>{setPlaying(false);setCursor(Math.min(rows.length-1,cursor+1));}} aria-label="Next window">→</button>
        <button className="border border-line px-3 py-2 font-mono text-xs" title="Jump forward 10 windows"
          aria-label="Fast forward 10 windows" disabled={cursor===rows.length-1}
          onClick={()=>{setCursor(i=>Math.min(rows.length-1,i+10));}}>≫ +10</button>
        <div role="group" aria-label="Playback speed" className="flex items-center gap-1">
          {[1,2,5].map(s=><button key={s} aria-pressed={speed===s} onClick={()=>setSpeed(s)}
            className={`border px-3 py-2 font-mono text-xs ${speed===s?'border-inv-bg bg-inv-bg text-inv-fg':'border-line'}`}>{s}×</button>)}
        </div>
        <span className="font-mono text-xs">{utc(current.t)}</span>
        <input className="min-w-32 flex-1 accent-sky-500" aria-label="Replay window" type="range"
          min="0" max={rows.length-1} value={cursor} onChange={e=>{setPlaying(false);setCursor(Number(e.target.value));}}/>
        <span className="font-mono text-xs text-fg-muted">{cursor+1} / {rows.length}</span>
      </div>
      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
        <div className="border border-line p-4"><p className="font-mono text-xs text-fg-muted">MODEL SCORE</p>
          <p className="mt-1 font-display text-3xl">{current.score.toFixed(3)}</p></div>
        <div className="border border-line p-4"><p className="font-mono text-xs text-fg-muted">MODEL OUTPUT</p>
          <p className="mt-1 font-sans">{current.flag?'Review alert':'Below threshold'}</p></div>
        <div className="border border-line p-4"><p className="font-mono text-xs text-fg-muted">ESA REFERENCE LABEL</p>
          <p className="mt-1 font-sans">{selectedRef}</p></div>
      </div>
      <div className="mt-5 border border-line p-3">
        <div className="flex flex-wrap items-center justify-between gap-2 px-2 pt-2 font-mono text-xs">
          <p className="uppercase text-fg-muted">Model score · time window</p>
          <p aria-live={playing?'off':'polite'}>Current · {utc(current.t)} · {current.score.toFixed(3)}</p>
        </div>
        <Chart data={chartScore} theme={theme} onClick={e=>{
          const index=e.points?.[0]?.customdata;
          if(Number.isInteger(index)) {setPlaying(false);setCursor(index);}
        }} layout={{legend:{orientation:'h',y:-.25},margin:{l:65,r:20,t:20,b:85},
          shapes:[{type:'line',xref:'x',yref:'paper',x0:new Date(current.t).toISOString(),
            x1:new Date(current.t).toISOString(),y0:0,y1:1,layer:'below',
            line:{color:'#a3a3a3',width:1,dash:'dot'}}]}}/>
        <p className="px-2 pb-2 font-sans text-xs text-fg-muted">The outlined ring and vertical line mark the current window. Click a score point to inspect it.</p>
      </div>
      <div className="mt-5 border border-line p-3">
        <label className="flex flex-wrap items-center gap-3 px-2 pt-2 font-mono text-xs uppercase text-fg-muted">
          Channel
          <select className="border border-line bg-surface px-3 py-2 text-fg" value={channel}
            onChange={e=>setChannel(Number(e.target.value))}>
            {config.channels.map((c,i)=><option key={c.key} value={i}>{c.key} · {c.subsystem}</option>)}
          </select>
        </label>
        <Chart data={chartChannel} theme={theme} layout={{yaxis:{title:'30-minute mean',automargin:true}}}/>
      </div>
      <div className="mt-4 border border-line p-4">
          <p className="font-mono text-xs uppercase text-fg-muted">{model==='lstm'?'Largest reconstruction errors at selected window':'Largest channel deviations at selected window'}</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">{top.map(c=><div key={c.key}>
          <p className="font-mono text-sm">{c.key}</p>
          <p className="font-sans text-xs text-fg-muted">{c.subsystem} · {model==='lstm'?'Squared error':'|z|'} {c.z.toFixed(3)}</p>
        </div>)}</div>
      </div>
    </section>
    <section id="alerts" className="scroll-mt-20 py-10">
      <Heading number="03" title="Alert episodes">
        Adjacent flagged windows are grouped using the evaluation rule. Reference labels are shown for historical review only.
      </Heading>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <label className="font-mono text-xs text-fg-muted">Reference filter{' '}
          <select className="border border-line bg-surface p-2 text-fg" value={filter}
            onChange={e=>{setFilter(e.target.value);setPage(0);}}>
            <option value="all">All episodes</option><option value="anomaly">Anomaly overlap</option>
            <option value="rare">Rare Event overlap</option>
          </select>
        </label>
        <span className="font-mono text-xs text-fg-muted">{filtered.length} episodes</span>
      </div>
      <div className="overflow-x-auto border border-line">
        <table className="w-full text-left font-mono text-xs">
          <thead className="bg-surface text-fg-muted"><tr>{['Start UTC','Peak score','Reference overlap','Replay'].map(h=><th className="p-3" key={h}>{h}</th>)}</tr></thead>
          <tbody>{filtered.slice(safePage*10,safePage*10+10).map(e=>{
            const segment=rows.slice(e.index,e.lastIndex+1).filter(r=>r.flag);
            const ref=segment.some(r=>r.anomaly.length)?'Anomaly':segment.some(r=>r.rare.length)?'Rare Event':'Unlabelled';
            return <tr className="border-t border-line" key={e.index}><td className="p-3">{utc(e.start)}</td>
              <td className="p-3">{e.peak.toFixed(3)}</td><td className="p-3">{ref}</td>
              <td className="p-3"><button className="underline" onClick={()=>jump(e.index)}>Inspect</button></td></tr>;
          })}</tbody>
        </table>
      </div>
      <div className="mt-4 flex items-center gap-4 font-mono text-xs">
        <button disabled={safePage===0} className="border border-line px-3 py-2 disabled:opacity-40" onClick={()=>setPage(safePage-1)}>Previous</button>
        <span>{safePage+1} / {pages}</span>
        <button disabled={safePage>=pages-1} className="border border-line px-3 py-2 disabled:opacity-40" onClick={()=>setPage(safePage+1)}>Next</button>
      </div>
    </section>
  </>;
}
