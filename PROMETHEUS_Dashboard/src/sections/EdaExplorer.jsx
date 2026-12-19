import { useEffect, useMemo, useState } from 'react';
import { Chart } from './EventMonitor';

const HOUR=3600000,DAY=24*HOUR;
async function json(url,signal) {
  const r=await fetch(url,{signal});
  if(!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}
async function unpack(encoded) {
  const bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new DataView(await new Response(stream).arrayBuffer());
}
const date=ms=>new Date(ms).toISOString().slice(0,10);

export function EdaExplorer({theme}) {
  const [catalog,setCatalog]=useState([]);
  const [channel,setChannel]=useState('channel_15');
  const [current,setCurrent]=useState(null);
  const [range,setRange]=useState({start:'2000-01-01',end:'2000-01-03'});
  const [error,setError]=useState(null);
  useEffect(()=>{
    const ctrl=new AbortController();
    json('/eda/channels/catalog.json',ctrl.signal).then(a=>setCatalog(a.sort((x,y)=>x.channel.localeCompare(y.channel,undefined,{numeric:true}))))
      .catch(e=>{if(e.name!=='AbortError') setError(e.message);});
    return ()=>ctrl.abort();
  },[]);
  useEffect(()=>{
    const ctrl=new AbortController();
    setCurrent(null);setError(null);
    json(`/eda/channels/${channel}.json`,ctrl.signal).then(async d=>{
      const view=await unpack(d.data);
      if(ctrl.signal.aborted) return;
      setCurrent({...d,view});
      const center=d.events.find(e=>e[2]==='Anomaly')?.[0]*1000 || d.meta.firstHour*HOUR;
      setRange({start:date(center-DAY),end:date(center+DAY)});
    }).catch(e=>{if(e.name!=='AbortError') setError(e.message);});
    return ()=>ctrl.abort();
  },[channel]);
  const plot=useMemo(()=>{
    if(!current) return null;
    const start=Date.parse(range.start+'T00:00:00Z'),end=Date.parse(range.end+'T00:00:00Z')+DAY;
    if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start) return null;
    const {view:v,meta:m,categories,events}=current;
    const numeric=m.kind==='numeric',stride=numeric?32:12;
    const step=Math.max(1,Math.ceil((end-start)/HOUR/1200));
    const bins=new Map();
    for(let p=0;p+stride<=v.byteLength;p+=stride) {
      const hour=v.getInt32(p,true),ms=hour*HOUR;
      if(ms<start||ms>=end) continue;
      const key=numeric?Math.floor(hour/step)*step:hour;
      if(numeric) {
        const mean=v.getFloat64(p+4,true),min=v.getFloat64(p+12,true),
          max=v.getFloat64(p+20,true),n=v.getUint32(p+28,true);
        const b=bins.get(key)||{sum:0,n:0,min:Infinity,max:-Infinity};
        b.sum+=mean*n;b.n+=n;b.min=Math.min(b.min,min);b.max=Math.max(b.max,max);bins.set(key,b);
      } else bins.set(key,{value:categories[v.getUint32(p+4,true)],n:v.getUint32(p+8,true)});
    }
    const x=[],mean=[],low=[],high=[],counts=[];
    for(const [h,b] of bins) {
      x.push(new Date(h*HOUR).toISOString());mean.push(numeric?b.sum/b.n:b.value);counts.push(b.n);
      if(numeric){low.push(b.min);high.push(b.max);}
    }
    const traces=numeric?[
      {x,y:low,type:'scatter',mode:'lines',line:{width:0},showlegend:false,hoverinfo:'skip'},
      {x,y:high,type:'scatter',mode:'lines',line:{width:0},fill:'tonexty',fillcolor:'rgba(70,150,210,.18)',name:'Observed range'},
      {x,y:mean,customdata:counts,type:'scatter',mode:'lines',name:'Hourly mean',line:{color:'#55b9e8',width:2},
        hovertemplate:'%{x}<br>Mean %{y}<br>Readings %{customdata}<extra></extra>'}
    ]:[{x,y:mean,customdata:counts,type:'scatter',mode:'lines+markers',name:'Hourly mode',line:{shape:'hv',color:'#55b9e8'}}];
    const overlap=events.filter(e=>e[0]*1000<end&&e[1]*1000>=start);
    const shapes=overlap.slice(0,200).map(e=>({type:'rect',xref:'x',yref:'paper',
      x0:new Date(Math.max(start,e[0]*1000)).toISOString(),x1:new Date(Math.min(end,e[1]*1000)).toISOString(),
      y0:0,y1:1,layer:'below',line:{width:0},
      fillcolor:e[2]==='Anomaly'?'rgba(225,75,65,.24)':'rgba(225,165,60,.22)'}));
    return {traces,shapes,count:overlap.length,points:x.length,start,end,numeric,step};
  },[current,range]);
  return <section id="insights" className="scroll-mt-20 py-10">
    <header className="mb-6 border-t border-line pt-6">
      <p className="font-mono text-xs uppercase tracking-widest text-fg-muted">04 / PROMETHEUS</p>
      <h2 className="mt-2 font-display text-4xl md:text-5xl">Mission data explorer</h2>
      <p className="mt-3 max-w-3xl font-sans text-sm text-fg-muted">
        Explore cleaned ESA Mission 2 observations and annotations. Channel and subsystem identifiers are anonymized.
      </p>
    </header>
    <div className="flex flex-wrap items-end gap-4 border border-line bg-surface p-4 font-mono text-xs">
      <label className="flex flex-col gap-2">Channel
        <select className="border border-line bg-bg p-2" value={channel} onChange={e=>setChannel(e.target.value)}>
          {catalog.map(c=><option key={c.channel} value={c.channel}>{c.channel} · {c.subsystem}</option>)}
        </select>
      </label>
      {['start','end'].map(k=><label key={k} className="flex flex-col gap-2 capitalize">{k}
        <input className="border border-line bg-bg p-2" type="date" value={range[k]}
          onChange={e=>setRange(r=>({...r,[k]:e.target.value}))}/>
      </label>)}
    </div>
    {error?<p role="alert" className="py-4">Unable to load channel: {error}</p>:!current?
      <p role="status" className="py-4">Loading channel…</p>:!plot?
      <p role="status" className="py-4">Choose a valid date range.</p>:
      <div className="mt-4 border border-line p-3">
        <p className="px-2 pt-2 font-mono text-xs text-fg-muted">
          {current.meta.channel} · {current.meta.unit||'Unit unavailable'} · {plot.count} overlapping annotations
          {!plot.points&&' · No observations in range'}
        </p>
        <Chart data={plot.traces} theme={theme} layout={{
          height:420,shapes:plot.shapes,margin:{l:70,r:20,t:20,b:80},
          xaxis:{title:'Anonymized time (UTC)',range:[new Date(plot.start).toISOString(),new Date(plot.end).toISOString()],automargin:true},
          yaxis:{title:plot.numeric?'Observed value':'Categorical value',automargin:true},
          legend:{orientation:'h',y:-.22}
        }}/>
        <p className="px-2 pb-2 font-sans text-xs text-fg-muted">
          Shading marks ESA Anomaly and Rare Event intervals. Numeric views show hourly means and ranges, aggregated for long spans.
          {plot.count>200&&' The first 200 intervals are shaded.'}
        </p>
      </div>}
  </section>;
}
