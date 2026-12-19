let pending;
const STEP=30*60*1000;

export function channelDeviation(value, i, config) {
  return Math.abs((value-config.center[i])/config.scale[i]);
}

export function scoreWindow(values, offset, config) {
  let a=-Infinity,b=-Infinity,c=-Infinity;
  for(let i=0;i<config.channels.length;i++) {
    const z=channelDeviation(values[offset+i],i,config);
    if(z>=a) {c=b;b=a;a=z;}
    else if(z>=b) {c=b;b=z;}
    else if(z>c) c=z;
  }
  return (a+b+c)/config.topCount;
}

export function groupAlerts(rows) {
  const episodes=[];
  for(let i=0;i<rows.length;i++) {
    if(!rows[i].flag) continue;
    const last=episodes[episodes.length-1];
    if(last && rows[i].t<=last.end+STEP) {
      last.end=rows[i].t+STEP;
      last.peak=Math.max(last.peak,rows[i].score);
      last.lastIndex=i;
    } else episodes.push({index:i,lastIndex:i,start:rows[i].t,end:rows[i].t+STEP,peak:rows[i].score});
  }
  return episodes;
}

async function read(url,kind) {
  const r=await fetch(url);
  if(!r.ok) throw new Error(`Could not load ${url} (${r.status})`);
  return kind==='binary'?r.arrayBuffer():r.json();
}

export function loadMonitor() {
  if(!pending) pending=Promise.all([
    read('/event-monitor/model.json'),read('/event-monitor/windows.json'),
    read('/event-monitor/means.f32','binary')
  ]).then(([config,windows,buffer]) => {
    const means=new Float32Array(buffer);
    if(means.length!==windows.length*config.channels.length || config.topCount!==3 ||
       config.scale.some(s=>!Number.isFinite(s)||s<=0)) throw new Error('Invalid model replay data');
    const rows=windows.map((w,i) => {
      const score=scoreWindow(means,i*config.channels.length,config);
      return {...w,score,flag:score>=config.threshold};
    });
    return {config,means,rows,episodes:groupAlerts(rows)};
  }).catch(e => {pending=null;throw e;});
  return pending;
}

export const utc = ms => new Date(ms).toISOString().replace('T',' ').slice(0,16)+' UTC';
export const pct = n => Number.isFinite(n)?(100*n).toFixed(2)+'%':'—';
