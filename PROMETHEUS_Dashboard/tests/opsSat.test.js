import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.resolve(import.meta.dirname, '..', 'public', 'ops-sat');

test('OPS-SAT-AD exported assets are complete and consistent', () => {
  const summary = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'summary.json'), 'utf8'));
  const segments = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'segments.json'), 'utf8'));
  const envelopes = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'envelopes.json'), 'utf8'));
  const waveforms = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'waveforms.json'), 'utf8'));

  assert.equal(summary.test_segments, 529);
  assert.equal(segments.length, 529);
  assert.equal(summary.model_cols.length, 6);

  const pca = summary.model_metrics.find((m) => m.key === 'pca_score');
  assert.ok(pca && Math.abs(pca.auc_pr - 0.9044) < 0.002, `Unexpected PCA AUC-PR: ${pca?.auc_pr}`);

  const ens = summary.model_metrics.find((m) => m.key === 'final_score_0_100');
  assert.ok(ens && Math.abs(ens.auc_pr - 0.5298) < 0.002, `Unexpected Ensemble AUC-PR: ${ens?.auc_pr}`);

  for (const s of segments) {
    assert.ok(waveforms[String(s.segment_id)]?.t?.length > 0, `Missing waveform for segment ${s.segment_id}`);
    assert.equal(s.top_features.length, 5, `Expected 5 top PCA features for segment ${s.segment_id}`);
  }

  assert.equal(Object.keys(envelopes).length, summary.channels.length);
  assert.ok(summary.guided_demo.length >= 4, 'Expected at least 4 Guided Demo cases');
  assert.equal(summary.heatmaps.channel_model_aucpr.length, summary.channels.length);
  assert.equal(summary.heatmaps.model_spearman.length, 6);
  assert.equal(summary.pca_variance.components.length, 21);
});
