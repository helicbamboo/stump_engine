import { Box, Text, mount, viewport } from '../engine/index.js';
import { centerInX, rightOf } from '../stdlib/index.js';

// This file plays the role of application code. It writes JavaScript only:
// no HTML and no CSS.

const a = new Box({
  x: () => viewport.w() * 0.5 - 74,
  y: 120,
  w: 64,
  h: 64,
  background: '#2557d6',
  radius: 8,
});

// Use a as a component template, then override only the properties that differ.
const b = a.copyMirror();
b.x = () => rightOf(a, 14);
b.background = '#f59e0b';

const caption = new Text({
  text: 'b 的位置始终由 a 推导',
  x: () => centerInX(a, caption),
  y: 204,
  color: '#526071',
  fontSize: 14,
  pointerEvents: 'none',
});

const hint = new Text({
  text: '修改 viewport 或 a.x，b 会自动跟随',
  x: () => centerInX(a, hint),
  y: 232,
  color: '#8a96a6',
  fontSize: 12,
  pointerEvents: 'none',
});

mount();
