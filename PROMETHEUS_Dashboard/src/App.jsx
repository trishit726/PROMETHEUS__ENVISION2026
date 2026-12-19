import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { CustomCursor, TopNav } from './components';
import { IntroCurtain } from './components/IntroCurtain';
import { ScrollProgress } from './components/ScrollProgress';
import { Hero } from './sections/Hero';
import { useLenisScroll } from './hooks/LenisContext';
import { useTheme } from './hooks/useTheme';
import { INTRO_ENABLED } from './config';
import { loadMonitor } from './data/eventMonitor';
import { loadAllOpsSat } from './data/opsSat';

const OpsSatSuite = lazy(() => import('./sections/OpsSatSuite').then(m => ({default:m.OpsSatSuite})));
const Monitor = lazy(() => import('./sections/EventMonitor').then(m => ({default:m.EventMonitor})));
const Explorer = lazy(() => import('./sections/EdaExplorer').then(m => ({default:m.EdaExplorer})));
const ResearchGraphs = lazy(() => import('./sections/ResearchGraphs').then(m => ({default:m.ResearchGraphs})));
const manifest = {vehicle:'OPS-SAT-AD', orbit:0, link:'MULTI-MODEL SUITE'};

export default function App() {
  const {theme,toggleTheme} = useTheme();
  const {scrollToSection} = useLenisScroll();
  const [opsData,setOpsData] = useState(null);
  const [opsError,setOpsError] = useState(null);
  const [opsStatus,setOpsStatus] = useState({alerts:0,total:529,threshold:90.5});
  const [data,setData] = useState(null);
  const [error,setError] = useState(null);
  const [cursor,setCursor] = useState(0);
  const [playing,setPlaying] = useState(false);
  const [speed,setSpeed] = useState(1);
  const [active,setActive] = useState('ops-models');
  const [revision,setRevision] = useState(0);
  const [research,setResearch] = useState(()=>window.location.hash==='#/research-graphs');
  useEffect(()=>{
    const change=()=>{
      setResearch(window.location.hash==='#/research-graphs');
      window.scrollTo({top:0,behavior:'instant'});
    };
    window.addEventListener('hashchange',change);
    return ()=>window.removeEventListener('hashchange',change);
  },[]);
  useEffect(() => {
    let cancelled=false;
    setOpsError(null);
    loadAllOpsSat().then(d => {
      if(!cancelled) setOpsData(d);
    }).catch(e => {if(!cancelled) setOpsError(e.message);});
    return () => {cancelled=true;};
  },[revision]);
  useEffect(() => {
    let cancelled=false;
    setError(null);
    loadMonitor().then(d => {
      if(cancelled) return;
      setData(d);
      const first=d.rows.findIndex(r => r.flag);
      setCursor(Math.max(0,first));
    }).catch(e => {if(!cancelled) setError(e.message);});
    return () => {cancelled=true;};
  },[revision]);
  useEffect(() => {
    if(!playing || !data) return undefined;
    const timer=setInterval(() => setCursor(i => {
      if(i>=data.rows.length-1) {setPlaying(false); return i;}
      return i+1;
    }),500/speed);
    return () => clearInterval(timer);
  },[playing,data,speed]);
  useEffect(() => {
    const observer=new IntersectionObserver(entries => {
      for(const e of entries) if(e.isIntersecting) setActive(e.target.id);
    },{rootMargin:'-25% 0px -60% 0px'});
    for(const id of ['ops-models','ops-heatmaps','ops-inspector','overview','telemetry','alerts','insights']) {
      const el=document.getElementById(id); if(el) observer.observe(el);
    }
    return () => observer.disconnect();
  },[data,opsData]);
  const handleOpsStatus = useCallback(st => setOpsStatus(st), []);
  const heroScores=useMemo(() => data ? [{anomaly_score:data.rows[cursor]?.score ?? 0}] : [],[data,cursor]);
  const heroChannels=data?.config.channels ?? [];
  const heroTelemetry=useMemo(() => data ? [Object.fromEntries(
    data.config.channels.map((c,i) => [c.key,data.means[cursor*data.config.channels.length+i]])
  )] : [],[data,cursor]);
  const jump = useCallback(i => {
    setPlaying(false);
    setCursor(Math.max(0,Math.min((data?.rows.length ?? 1)-1,i)));
    scrollToSection('telemetry');
  },[data,scrollToSection]);
  if(research) return <Suspense fallback={<p className="p-8">Loading research graphs…</p>}><ResearchGraphs/></Suspense>;
  return <div className="relative min-h-screen bg-bg text-fg">
    <div className="grain-overlay" aria-hidden="true"/>
    <ScrollProgress/>{INTRO_ENABLED && <IntroCurtain/>}<CustomCursor/>
    <TopNav vehicle="PROMETHEUS" health={opsStatus.alerts>0 ? `${opsStatus.alerts} ALERTS` : 'NOMINAL'} theme={theme} onToggleTheme={toggleTheme}
      onDemo={() => scrollToSection('ops-inspector')} activeSection={active}/>
    <Hero manifest={manifest} telemetry={heroTelemetry} scores={heroScores} alerts={[]}
      channels={heroChannels} theme={theme} loading={!opsData && !opsError} error={opsError}/>
    <main className="relative mx-auto max-w-shell border-x border-line px-4 md:px-6">
      {opsError && <div role="alert" className="my-8 border border-line p-5">
        Unable to load OPS-SAT-AD model suite. {opsError} <button className="underline" onClick={() => setRevision(v=>v+1)}>Retry</button>
      </div>}
      {!opsData && !opsError && <p role="status" className="py-10">Loading OPS-SAT-AD models &amp; heatmaps…</p>}
      {opsData && <Suspense fallback={<p role="status" className="py-10">Loading model visualizations…</p>}>
        <OpsSatSuite opsData={opsData} theme={theme} onStatusChange={handleOpsStatus}/>
      </Suspense>}
      <div className="mt-10 border-t-2 border-line pt-8">
        <p className="font-mono text-xs uppercase tracking-[0.16em] text-fg-muted">COMPANION ARCHIVE</p>
        <h2 className="mt-1 font-display text-3xl">ESA Mission 2 · Event Monitor v1 &amp; EDA Explorer</h2>
      </div>
      {error && <div role="alert" className="my-8 border border-line p-5">
        Unable to load the replay. {error} <button className="underline" onClick={() => setRevision(v=>v+1)}>Retry</button>
      </div>}
      {!data && !error && <p role="status" className="py-10">Loading historical replay…</p>}
      {data && <Suspense fallback={<p role="status" className="py-10">Loading charts…</p>}>
        <Monitor data={data} cursor={cursor} setCursor={setCursor} playing={playing}
          setPlaying={setPlaying} speed={speed} setSpeed={setSpeed} jump={jump} theme={theme}/>
        <div className="flex flex-wrap items-center justify-between gap-4 border border-line bg-surface p-5">
          <div><h2 className="font-display text-3xl">Colab research graphs</h2>
            <p className="mt-1 font-sans text-sm text-fg-muted">Explore interactive EDA and model evaluation figures.</p></div>
          <a href="#/research-graphs" className="border border-inv-bg bg-inv-bg px-5 py-3 font-mono text-xs uppercase text-inv-fg">View research graphs ↗</a>
        </div>
        <Explorer theme={theme}/>
      </Suspense>}
    </main>
    <footer className="border-t border-line px-6 py-10">
      <div className="mx-auto flex max-w-shell flex-wrap justify-between gap-4 font-mono text-xs text-fg-muted">
        <span>PROMETHEUS · OPS-SAT-AD Multi-Model Console + Mission 2 Archive</span>
        <span>Evaluated on one dataset (529 test segments) · Not validated on other missions</span>
      </div>
    </footer>
  </div>;
}
