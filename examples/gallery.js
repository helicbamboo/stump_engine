import { Box, mount, viewport } from '../engine/index.js';
import {
  Badge,
  Button,
  Label,
  Panel,
  InputText,
  below,
  centerInX,
  centerInY,
  clamp,
  rightOf,
  theme,
} from '../stdlib/index.js';

// User application code: ordinary JavaScript values and components.

const rounded = (value) => Math.round(Number(value) || 0);
const compact = () => viewport.w() < 860;
const narrow = () => viewport.w() < 560;
const pageWidth = () =>
  Math.min(1120, viewport.w() - (compact() ? 24 : 48));
const pageX = () => Math.max(12, (viewport.w() - pageWidth()) / 2);
const controlWidth = () => (compact() ? pageWidth() : 316);
const gapMax = () => (narrow() ? 56 : 160);

const pageBg = new Box({
  x: 0,
  y: 0,
  w: () => viewport.w(),
  h: () => viewport.h(),
  background: theme.colorCanvas,
  pointerEvents: 'none',
  zIndex: 0,
});

const brand = new Label({
  text: 'STUMP ENGINE',
  x: () => pageX(),
  y: 22,
  fontSize: 11,
  fontWeight: 700,
  letterSpacing: 1.4,
  color: theme.colorPrimary,
});

const title = new Label({
  text: '布局实验台',
  x: () => pageX(),
  y: 42,
  fontSize: () => (narrow() ? 24 : 30),
  fontWeight: 700,
  lineHeight: 1.12,
  color: theme.colorText,
});

const usage = new Label({
  text: '拖动参数，观察公式驱动的布局',
  x: () => pageX(),
  y: () => title.y() + title.h() + 4,
  fontSize: 12,
  color: theme.colorTextMuted,
  visible: () => !compact(),
});

const liveBadge = new Badge({
  text: '实时计算',
  x: () => pageX() + pageWidth() - liveBadge.box.w(),
  y: 26,
  background: '#e4f5ed',
  color: '#0b7353',
});

const control = new Panel({
  x: () => pageX(),
  y: () => (compact() ? 84 : 104),
  w: () => controlWidth(),
  h: 252,
  zIndex: 1,
});

const controlTitle = new Label({
  text: '参数',
  x: () => control.x() + 22,
  y: () => control.y() + 18,
  fontSize: 13,
  fontWeight: 700,
  color: theme.colorText,
});

const gapLabel = new Label({
  text: '间距',
  x: () => control.x() + 22,
  y: () => control.y() + 50,
  fontSize: 12,
  fontWeight: 600,
  color: theme.colorTextMuted,
});

const gapInput = new InputText({
  value: '56',
  inputMode: 'numeric',
  x: () => control.x() + 22,
  y: () => control.y() + 70,
  w: () => control.w() - 44,
});

const shiftLabel = new Label({
  text: '水平偏移',
  x: () => control.x() + 22,
  y: () => control.y() + 126,
  fontSize: 12,
  fontWeight: 600,
  color: theme.colorTextMuted,
});

const shiftInput = new InputText({
  value: '0',
  x: () => control.x() + 22,
  y: () => control.y() + 146,
  w: () => control.w() - 44,
});

const gapValue = () => {
  const value = Number(gapInput.value());
  return clamp(Number.isFinite(value) ? value : 56, 8, gapMax());
};

const stage = new Panel({
  x: () =>
    compact() ? pageX() : pageX() + control.w() + 16,
  y: () => (compact() ? below(control, 16) : control.y()),
  w: () =>
    compact() ? pageWidth() : pageWidth() - control.w() - 16,
  h: () =>
    compact()
      ? Math.max(280, viewport.h() - stage.y() - 24)
      : Math.max(360, viewport.h() - stage.y() - 48),
  zIndex: 1,
});

const shiftLimit = () => {
  const room =
    (stage.w() - 36 - a.w() - b.w() - gapMax()) / 2;
  return Math.max(
    0,
    Math.min(narrow() ? 28 : 160, Math.floor(room)),
  );
};

const shiftValue = () => {
  const value = Number(shiftInput.value());
  return clamp(
    Number.isFinite(value) ? value : 0,
    -shiftLimit(),
    shiftLimit(),
  );
};

const presetButtons = [
  { label: '紧凑', value: 20, variant: 'secondary' },
  { label: '标准', value: 56, variant: 'primary' },
  { label: '宽松', value: 110, variant: 'secondary' },
].map((preset, index) => {
  const button = new Button({
    text: preset.label,
    variant: preset.variant,
    x: () =>
      control.x() +
      22 +
      index * ((control.w() - 44 - 16) / 3 + 8),
    y: () => control.y() + 200,
    w: () => (control.w() - 44 - 16) / 3,
    h: 40,
    minWidth: 0,
    paddingX: 8,
    fontSize: 13,
    onClick: () => {
      gapInput.value = String(preset.value);
    },
  });
  return button;
});

const stageTitle = new Label({
  text: '画布',
  x: () => stage.x() + 22,
  y: () => stage.y() + 18,
  fontSize: 13,
  fontWeight: 700,
  color: theme.colorText,
});

const stageMeta = new Label({
  text: 'GLOBAL COORDINATES',
  x: () =>
    stage.x() + stage.w() - stageMeta.w() - 22,
  y: () => stage.y() + 21,
  fontSize: 10,
  fontWeight: 700,
  letterSpacing: 1.1,
  color: theme.colorTextFaint,
});

const guides = [];
for (let index = 1; index < 8; index += 1) {
  guides.push(
    new Box({
      x: () => stage.x() + (stage.w() * index) / 8,
      y: () => stage.y() + 64,
      w: 1,
      h: () => Math.max(0, stage.h() - 116),
      background: '#edf1f6',
      pointerEvents: 'none',
      zIndex: 2,
    }),
  );
}

const a = new Box({
  w: () => (narrow() ? 64 : 88),
  h: () => (narrow() ? 50 : 60),
  background: '#2557d6',
  radius: 8,
  shadow: '0 10px 24px rgba(37, 87, 214, 0.24)',
  zIndex: 3,
  x: () =>
    stage.x() +
    (stage.w() - a.w() - b.w() - gapValue()) / 2 -
    shiftValue(),
  y: () =>
    stage.y() +
    64 +
    (stage.h() - 116 - a.h()) / 2,
});

// Reuse a as the visual template; override only what differs.
const b = a.copyMirror();
b.background = '#f59e0b';
b.shadow = '0 10px 24px rgba(180, 104, 8, 0.2)';
b.x = () => rightOf(a, gapValue());

const aLabel = new Label({
  text: 'A',
  x: () => centerInX(a, aLabel),
  y: () => centerInY(a, aLabel),
  fontSize: () => (narrow() ? 20 : 24),
  fontWeight: 700,
  color: '#ffffff',
  zIndex: 4,
});

const bLabel = new Label({
  text: 'B',
  x: () => centerInX(b, bLabel),
  y: () => centerInY(b, bLabel),
  fontSize: () => (narrow() ? 20 : 24),
  fontWeight: 700,
  color: '#2b1a02',
  zIndex: 4,
});

const gapBar = new Box({
  x: () => rightOf(a, 0),
  y: () => centerInY(a, gapBar),
  w: () => gapValue(),
  h: 3,
  background: '#7c8ba1',
  radius: 2,
  pointerEvents: 'none',
  zIndex: 3,
});

const readout = new Label({
  text: () =>
    narrow()
      ? `A.x ${rounded(a.x())}  B.x ${rounded(b.x())}  gap ${gapValue()}`
      : `A (${rounded(a.x())}, ${rounded(a.y())})   B (${rounded(b.x())}, ${rounded(b.y())})   gap ${gapValue()}px`,
  x: () => stage.x() + 22,
  y: () => stage.y() + stage.h() - 30,
  fontFamily: theme.fontMono,
  fontSize: () => (narrow() ? 10.5 : 12),
  fontWeight: 500,
  color: theme.colorTextMuted,
  zIndex: 4,
});

mount();

// Exposed only so this example can be inspected from the browser console.
window.layoutLab = {
  a,
  b,
  control,
  gapInput,
  liveBadge,
  presetButtons,
  stage,
};
