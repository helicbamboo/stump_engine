import { Box, Text, mount, viewport } from '../../../engine/index.js';

const query = new URLSearchParams(window.location.search);
const count = Math.min(
  10000,
  Math.max(1, Math.trunc(Number(query.get('count')) || 500)),
);
const mode = query.get('mode') === 'boxes' ? 'boxes' : 'mixed';

const stateApp = new Box({ visible: false });
stateApp.offset = 0;

for (let index = 0; index < count; index += 1) {
  const column = index % 8;
  const row = Math.floor(index / 8);
  const x = () => column * 44 + (stateApp.offset() % 16);
  const y =
    index % 10 === 0
      ? () => row * 80 - viewport.scrollY()
      : row * 80;

  if (mode === 'mixed' && index % 4 === 0) {
    new Text(`Item ${index}`, {
      x,
      y,
      maxWidth: 72,
      fontSize: 12,
      lineHeight: 1.2,
      whiteSpace: 'pre-wrap',
    });
  } else {
    new Box({
      x,
      y,
      w: 32,
      h: 32,
      background: index % 2 === 0 ? '#dbeafe' : '#e2e8f0',
    });
  }
}

const mountStart = performance.now();
const mountHandle = mount({ scroll: true });
const mountMs = performance.now() - mountStart;

function summarize(values) {
  const sorted = [...values].sort((first, second) => first - second);
  return {
    medianMs: sorted[Math.floor(sorted.length / 2)],
    minMs: sorted[0],
    maxMs: sorted[sorted.length - 1],
    samples: [...values],
  };
}

async function measureUpdate(sampleCount = 3) {
  for (let index = 0; index < Math.min(sampleCount, 1); index += 1) {
    stateApp.offset = stateApp.offset() + 1;
    await Promise.resolve();
  }

  const values = [];
  for (let index = 0; index < sampleCount; index += 1) {
    const start = performance.now();
    stateApp.offset = stateApp.offset() + 1;
    await Promise.resolve();
    values.push(performance.now() - start);
  }
  return summarize(values);
}

async function measureScroll(sampleCount = 3) {
  const values = [];
  for (let index = 0; index < sampleCount; index += 1) {
    const target = index % 2 === 0 ? 240 : 480;
    const start = performance.now();
    mountHandle.scrollTo(target, { behavior: 'auto' });
    await Promise.resolve();
    values.push(performance.now() - start);
  }
  return summarize(values);
}

window.__stumpBenchmark = {
  getCount() {
    return count;
  },
  getMountMs() {
    return mountMs;
  },
  measureUpdate,
  measureScroll,
};
