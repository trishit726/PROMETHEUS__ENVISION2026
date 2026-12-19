import { groupAlerts } from './eventMonitor.js';

let pending;
async function fetchFile(name, binary=false) {
  const response=await fetch('/event-monitor-lstm/'+name);
  if(!response.ok) throw new Error('LSTM model could not be loaded ('+response.status+')');
  return binary ? response.arrayBuffer() : response.json();
}

// PyTorch LSTM gate order is input, forget, candidate, output.
// Dropout is disabled during inference.
export function scoreLstm(model, rowIndex) {
  const { manifest, weights, history, targets }=model;
  const { hidden:H, channels:C, layers:L }=manifest.architecture;
  const length=manifest.sequenceLength;
  const tensor=(name)=>manifest.tensors[name].offset;
  const sigmoid=x=>1/(1+Math.exp(-x));
  function layer(sequence, prefix, layerIndex) {
    const width=sequence[0].length;
    const wi=tensor(prefix+'.weight_ih_l'+layerIndex);
    const wh=tensor(prefix+'.weight_hh_l'+layerIndex);
    const bi=tensor(prefix+'.bias_ih_l'+layerIndex);
    const bh=tensor(prefix+'.bias_hh_l'+layerIndex);
    let h=new Float64Array(H), cell=new Float64Array(H);
    const output=[], gates=new Float64Array(4*H);
    for(const input of sequence) {
      for(let j=0;j<4*H;j++) {
        let value=weights[bi+j]+weights[bh+j];
        for(let k=0;k<width;k++) value+=weights[wi+j*width+k]*input[k];
        for(let k=0;k<H;k++) value+=weights[wh+j*H+k]*h[k];
        gates[j]=value;
      }
      const next=new Float64Array(H);
      for(let j=0;j<H;j++) {
        cell[j]=sigmoid(gates[H+j])*cell[j]+sigmoid(gates[j])*Math.tanh(gates[2*H+j]);
        next[j]=sigmoid(gates[3*H+j])*Math.tanh(cell[j]);
      }
      h=next; output.push(h);
    }
    return output;
  }
  const end=targets[rowIndex];
  if(end===undefined) return null;
  const input=Array.from({length},(_,i)=>history.subarray((end-length+1+i)*C,(end-length+2+i)*C));
  let sequence=input;
  for(let l=0;l<L;l++) sequence=layer(sequence,'encoder',l);
  sequence=Array(length).fill(sequence[length-1]);
  for(let l=0;l<L;l++) sequence=layer(sequence,'decoder',l);
  const last=sequence[length-1], wi=tensor('output.weight'), bi=tensor('output.bias');
  const errors=new Float64Array(C);
  let total=0;
  for(let j=0;j<C;j++) {
    let predicted=weights[bi+j];
    for(let k=0;k<H;k++) predicted+=weights[wi+j*H+k]*last[k];
    errors[j]=(predicted-input[length-1][j])**2;
    total+=errors[j];
  }
  return {score:total/C,errors};
}

export function loadLstm(base) {
  if(!pending) pending=Promise.all([
    fetchFile('model.json'),fetchFile('weights.f32',true),fetchFile('history.f32',true),
    fetchFile('targets.u32',true),fetchFile('scores.f32',true)
  ]).then(([manifest,w,h,t,s])=>{
    const lstm={manifest,weights:new Float32Array(w),history:new Float32Array(h),targets:new Uint32Array(t)};
    const scores=new Float32Array(s);
    if(scores.length!==base.rows.length || lstm.targets.length!==scores.length ||
       manifest.architecture.channels!==base.config.channels.length) throw new Error('LSTM replay data is inconsistent');
    const rows=base.rows.map((r,i)=>({...r,score:scores[i],flag:scores[i]>=manifest.threshold}));
    return {...base,lstm,rows,episodes:groupAlerts(rows),config:{...base.config,
      threshold:manifest.threshold,metrics:manifest.metrics,modelType:'lstm'}};
  }).catch(e=>{pending=null;throw e;});
  return pending;
}
