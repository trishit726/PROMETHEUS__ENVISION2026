import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { scoreLstm } from '../src/data/lstmMonitor.js';
import { groupAlerts } from '../src/data/eventMonitor.js';

const root=new URL('../public/event-monitor-lstm/',import.meta.url);
const binary=(name,Type)=>{
  const b=readFileSync(new URL(name,root));
  return new Type(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength));
};
const manifest=JSON.parse(readFileSync(new URL('model.json',root),'utf8'));
const model={manifest,weights:binary('weights.f32',Float32Array),
  history:binary('history.f32',Float32Array),targets:binary('targets.u32',Uint32Array)};
const scores=binary('scores.f32',Float32Array);
const windows=JSON.parse(readFileSync(new URL('../public/event-monitor/windows.json',import.meta.url),'utf8'));

test('LSTM browser inference agrees with exported checkpoint replay',()=>{
  for(const i of [0,17,1200,15482,scores.length-1]) {
    const result=scoreLstm(model,i);
    assert.equal(result.errors.length,47);
    assert.ok(Math.abs(result.score-scores[i])<1e-4*Math.max(1,scores[i]),
      `window ${i}: ${result.score} vs ${scores[i]}`);
  }
});
test('LSTM historical metrics match the supplied test result',()=>{
  const rows=windows.map((r,i)=>({...r,score:scores[i],flag:scores[i]>=manifest.threshold}));
  const tp=rows.filter(r=>r.flag&&(r.anomaly.length||r.rare.length)).length;
  const fp=rows.filter(r=>r.flag&&!r.anomaly.length&&!r.rare.length).length;
  assert.equal(tp,889);
  assert.equal(fp,48);
  assert.equal(groupAlerts(rows).length,manifest.metrics.event.alert_episodes);
});
