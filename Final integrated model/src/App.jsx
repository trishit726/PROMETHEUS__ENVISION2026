import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { CustomCursor, TopNav } from './components';
import { IntroCurtain } from './components/IntroCurtain';
import { ScrollProgress } from './components/ScrollProgress';
import { Hero } from './sections/Hero';
import { useLenisScroll } from './hooks/LenisContext';
import { useTheme } from './hooks/useTheme';
import { INTRO_ENABLED } from './config';
import { loadMonitor } from './data/eventMonitor';
import { loadLstm } from './data/lstmMonitor';

const Monitor = lazy(() => import('./sections/EventMonitor').then(m => ({default:m.EventMonitor})));
const Explorer = lazy(() => import('./sections/EdaExplorer').then(m => ({default:m.EdaExplorer})));
const ResearchGraphs = lazy(() => import('./sections/ResearchGraphs').then(m => ({default:m.ResearchGraphs})));
const manifest = {vehicle:'ESA MISSION 2', orbit:0, link:'HISTORICAL REPLAY'};

export default function App() {
  const {theme,toggleTheme} = useTheme();
  const {scrollToSection} = useLenisScroll();
  const [data,setData] = useState(null);
  const [error,setError] = useState(null);
  const [cursor,setCursor] = useState(0);
  const [playing,setPlaying] = useState(false);
  const [speed,setSpeed] = useState(1);
  const [active,setActive] = useState('overview');
  const [revision,setRevision] = useState(0);
  const [model,setModel] = useState('statistical');
  const [lstmData,setLstmData] = useState(null);
  const [modelLoading,setModelLoading] = useState(false);
  const [modelError,setModelError] = useState('');
  const [research,setResearch] = useState(()=>window.location.hash==='#/research-graphs');
  const selectModel=async value=>{
    setPlaying(false);
    setModelError('');
    if(value==='statistical') {setModel(value);return;}
    if(lstmData) {setModel(value);return;}
    setModelLoading(true);
    try {
      const loaded=await loadLstm(data);
      setLstmData(loaded);
      setModel('lstm');
    } catch(e) {setModelError(e.message);}
    finally {setModelLoading(false);}
  };
  const displayData=model==='lstm' && lstmData ? lstmData : data;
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
    for(const id of ['overview','telemetry','alerts','insights']) {
      const el=document.getElementById(id); if(el) observer.observe(el);
    }
    return () => observer.disconnect();
  },[data]);
  const heroScores=useMemo(() => displayData ? [{anomaly_score:displayData.rows[cursor]?.score ?? 0}] : [],[displayData,cursor]);
  const heroChannels=displayData?.config.channels ?? [];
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
    <TopNav vehicle="PROMETHEUS" health="REPLAY" theme={theme} onToggleTheme={toggleTheme}
      onDemo={() => scrollToSection('telemetry')} activeSection={active}/>
    <Hero manifest={manifest} telemetry={heroTelemetry} scores={heroScores} alerts={[]}
      channels={heroChannels} theme={theme} loading={!data && !error} error={error}/>
    <main className="relative mx-auto max-w-shell border-x border-line px-4 md:px-6">
      {error && <div role="alert" className="my-8 border border-line p-5">
        Unable to load the replay. {error} <button className="underline" onClick={() => setRevision(v=>v+1)}>Retry</button>
      </div>}
      {!data && !error && <p role="status" className="py-10">Loading historical replay…</p>}
      {data && <Suspense fallback={<p role="status" className="py-10">Loading charts…</p>}>
        <Monitor data={displayData} model={model} selectModel={selectModel} modelLoading={modelLoading}
          modelError={modelError} cursor={cursor} setCursor={setCursor} playing={playing}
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
        <span>PROMETHEUS · Event Monitor v1</span>
        <span>ESA Mission 2 · Historical replay · Research demonstration</span>
      </div>
    </footer>
  </div>;
}
