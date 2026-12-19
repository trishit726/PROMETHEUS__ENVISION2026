import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { scoreWindow, groupAlerts } from '../src/data/eventMonitor.js';

const root=new URL('../public/event-monitor/',import.meta.url);
const config=JSON.parse(readFileSync(new URL('model.json',root),'utf8'));
const windows=JSON.parse(readFileSync(new URL('windows.json',root),'utf8'));
const bytes=readFileSync(new URL('means.f32',root));
const values=new Float32Array(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));

test('replay matches frozen broad-event window evaluation',()=>{
  assert.equal(values.length,windows.length*config.channels.length);
  const rows=windows.map((w,i)=>{
    const score=scoreWindow(values,i*config.channels.length,config);
    assert.ok(Number.isFinite(score));
    return {...w,score,flag:score>=config.threshold};
  });
  const flagged=rows.filter(r=>r.flag);
  const tp=flagged.filter(r=>r.anomaly.length||r.rare.length).length;
  const fn=rows.filter(r=>!r.flag&&(r.anomaly.length||r.rare.length)).length;
  assert.equal(flagged.length,config.metrics.predicted_windows);
  assert.equal(tp,config.metrics.confusion_matrix[1][1]);
  assert.equal(fn,config.metrics.confusion_matrix[1][0]);
  assert.equal(groupAlerts(rows).length,config.metrics.event.alert_episodes);
});
