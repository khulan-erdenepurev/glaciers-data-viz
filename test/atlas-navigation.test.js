import test from 'node:test';
import assert from 'node:assert/strict';
import {chapterProgress} from '../src/atlas-navigation.js';

const frame = progress => chapterProgress(Array.from({length:7}, (_,i)=>(i-progress)*1000),1000);

test('native travel and chapter links land on identical narrative and explorer states',()=>{
  for (let i=0;i<7;i++) {
    const pose = frame(i);
    assert.equal(pose.index,i);
    assert.equal(pose.fraction,0);
    assert.equal(pose.map,Number(i>=5));
    assert.equal(pose.arena,Number(i>=6));
  }
  const path = [0, .4, 2, 2.3, 4.3, 5.3, 6];
  const outward = path.map(frame);
  assert.deepEqual(path.toReversed().map(frame),outward.toReversed());
  assert.ok(Math.abs(frame(4.3).map-.5)<1e-12);
  assert.ok(Math.abs(frame(5.3).arena-.5)<1e-12);
});
