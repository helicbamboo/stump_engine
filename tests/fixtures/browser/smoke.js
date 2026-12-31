import {
  Box,
  Form,
  Input,
  Link,
  Native,
  Style,
  Svg,
  Text,
  mount,
  setStyleWhen,
  viewport,
} from '../../../engine/index.js';
import {
  Button,
  List,
  RichText,
  getBounds,
  isViewportNarrow,
} from '../../../stdlib/index.js';
import iconSmoke from './smoke-icon.svg';

const stateApp = new Box({ visible: false });
stateApp.count = 0;
stateApp.submitCount = 0;
stateApp.echo = '';
stateApp.enterCount = 0;
stateApp.leaveCount = 0;
stateApp.focusCount = 0;
stateApp.blurCount = 0;
stateApp.clickCount = 0;
stateApp.rotateClicks = 0;
stateApp.borderMode = 'override';

const boxHeader = new Box({
  anchorId: 'box-header',
  x: 0,
  y: 0,
  w: () => viewport.w(),
  h: 64,
  background: '#ffffff',
  zIndex: 10,
});

const buttonCounter = new Button('Increment', {
  anchorId: 'button-counter',
  x: 24,
  y: 88,
  w: 130,
});
buttonCounter.box.onClick = () => {
  stateApp.count = stateApp.count() + 1;
};

const labelCount = new Text({
  text: '',
  anchorId: 'label-count',
  x: 176,
  y: 100,
  w: 180,
});
labelCount.text = () => `Count:${stateApp.count()}`;

const inputName = new Input({
  anchorId: 'input-name',
  h: 42,
  x: 24,
  y: 150,
  w: 220,
  ariaLabel: 'Name input',
});
inputName.onInput = () => {
  stateApp.echo = inputName.value();
};

const labelEcho = new Text({
  text: '',
  anchorId: 'label-echo',
  x: 260,
  y: 160,
  w: 220,
});
labelEcho.text = () => `Echo:${stateApp.echo()}`;

const formLogin = new Form();
const inputLogin = new Input({
  h: 42,
  anchorId: 'input-login',
  x: 24,
  y: 210,
  w: 220,
  ariaLabel: 'Login name',
});
const buttonSubmit = new Button('Submit', {
  anchorId: 'button-submit',
  x: 260,
  y: 208,
  w: 110,
});
buttonSubmit.box.onClick = () => {
  stateApp.submitCount = stateApp.submitCount() + 1;
};
formLogin.add(inputLogin).submitButton(buttonSubmit);

const labelSubmit = new Text({
  text: '',
  anchorId: 'label-submit',
  x: 386,
  y: 220,
  w: 180,
});
labelSubmit.text = () => `Submit:${stateApp.submitCount()}`;

const boxEvents = new Box({
  anchorId: 'box-events',
  x: 470,
  y: 88,
  w: 100,
  h: 32,
  tabIndex: 0,
  background: '#e2e8f0',
});
boxEvents.onPointerEnter = () => {
  stateApp.enterCount = stateApp.enterCount() + 1;
};
boxEvents.onPointerLeave = () => {
  stateApp.leaveCount = stateApp.leaveCount() + 1;
};
boxEvents.onFocus = () => {
  stateApp.focusCount = stateApp.focusCount() + 1;
};
boxEvents.onBlur = () => {
  stateApp.blurCount = stateApp.blurCount() + 1;
};
boxEvents.onClick = () => {
  stateApp.clickCount = stateApp.clickCount() + 1;
};

const labelEvents = new Text({
  text: '',
  anchorId: 'label-events',
  x: 470,
  y: 130,
  w: 300,
});
labelEvents.text = () =>
  `Events:${stateApp.enterCount()},${stateApp.leaveCount()},${stateApp.focusCount()},${stateApp.blurCount()},${stateApp.clickCount()}`;

const boxResponsive = new Box({
  anchorId: 'box-responsive',
  x: 24,
  y: 278,
  w: 320,
  h: 32,
  background: '#1d4ed8',
});
setStyleWhen(
  boxResponsive,
  isViewportNarrow,
  new Style({ w: 200, background: '#be123c' }),
  new Style({ w: 320, background: '#1d4ed8' }),
);

const linkDocs = new Link({
  text: 'Docs',
  anchorId: 'link-doc',
  x: 24,
  y: 334,
  href: '#docs',
  target: '_blank',
  rel: 'noopener',
  color: (self) => (self.hovered() ? '#be123c' : '#16a34a'),
});
const linkDocsCopy = linkDocs.copy();
linkDocsCopy.anchorId = 'link-doc-copy';
linkDocsCopy.text = 'Copy';
linkDocsCopy.x = 120;
linkDocsCopy.href = '#copy';

const boxBorderSides = new Box({
  anchorId: 'box-border-sides',
  x: 590,
  y: 76,
  w: 140,
  h: 48,
  borderWidth: 2,
  borderColor: '#111827',
  borderTopWidth: 3,
  borderTopColor: '#2563eb',
  borderRightColor: '#16a34a',
  borderBottomWidth: () =>
    stateApp.borderMode() === 'override' ? 4 : undefined,
  borderBottomColor: () =>
    stateApp.borderMode() === 'override' ? '#dc2626' : undefined,
  borderLeftWidth: 0,
});

const inputBorderSides = new Input({
  h: 42,
  anchorId: 'input-border-sides',
  x: 590,
  y: 140,
  w: 140,
  borderWidth: 1,
  borderColor: '#334155',
  borderTopWidth: 3,
  borderTopColor: '#0ea5e9',
  borderLeftWidth: 0,
});

const labelScroll = new Text({
  text: '',
  anchorId: 'label-scroll',
  x: 24,
  y: 384,
  w: 220,
});
labelScroll.text = () => `Scroll:${Math.round(viewport.scrollY())}`;

const boxScrollTarget = new Box({
  anchorId: 'box-scroll-target',
  x: 24,
  y: () => 1400 - viewport.scrollY(),
  w: 160,
  h: 40,
  background: '#0f766e',
});

const textRichSafe = new RichText(
  '<strong>Strong</strong> <em>Emphasis</em> <code>const x = 1;</code> '
  + '<u>Underline</u> <s>Strike</s><br>'
  + '<a href="https://example.com/docs" target="_blank" rel="noopener">External</a> '
  + '<a href="javascript:window.__stumpRichXss=1" onclick="window.__stumpRichXss=2">Unsafe link</a> '
  + '<script>window.__stumpRichXss=3</script>'
  + '<div onclick="window.__stumpRichXss=4">Unknown container</div> '
  + '<img src="https://example.com/blocked.png" onerror="window.__stumpRichXss=5">'
  + '<b style="color:red" onmouseover="window.__stumpRichXss=6">Safe attributes stripped</b>',
  {
    anchorId: 'rich-text-safe',
    x: 24,
    y: 440,
    maxWidth: 260,
  },
);

const boxRichFollower = new Box({
  anchorId: 'rich-text-follower',
  x: 24,
  w: 100,
  h: 20,
  background: '#0f766e',
}).below(textRichSafe, 12);

const textRichDynamic = new RichText('', {
  anchorId: 'rich-text-dynamic',
  x: 320,
  y: 440,
  maxWidth: 180,
});
textRichDynamic.text = () => `<strong>Count:</strong> ${stateApp.count()}`;

const textRichFixed = new RichText('fixed', {
  anchorId: 'rich-text-fixed',
  x: 320,
  y: 500,
  w: 96,
});

const labelLiteralMarkup = new Text({
  text: '<strong>plain</strong>',
  anchorId: 'label-literal-markup',
  x: 320,
  y: 540,
});

const stateList = new Box({
  visible: false,
  entries: ['第一项', '第二项'],
});

const listUnordered = new List({
  anchorId: 'list-unordered',
  items: () => stateList.entries(),
  x: 24,
  y: 820,
  maxWidth: 260,
});

const listOrdered = new List(
  [
    '调查并确认问题',
    '检查浏览器原生的编号、缩进和自动换行是否都由浏览器负责',
    '根据列表实际高度继续排列后续组件',
  ],
  {
    anchorId: 'list-ordered',
    x: 320,
    y: 820,
    maxWidth: 260,
    ordered: true,
    start: 3,
    reversed: true,
  },
);

const boxListFollower = new Box({
  anchorId: 'list-follower',
  x: 24,
  w: 120,
  h: 20,
  background: '#0f766e',
}).below(listUnordered, 12);

const boxPageTail = new Box({
  x: 0,
  y: 1900,
  w: 1,
  h: 1,
});

const boxAnimateTarget = new Box({
  anchorId: 'box-animate-target',
  x: 520,
  y: 640,
  w: 40,
  h: 32,
  background: '#7c3aed',
});
const boxAnimateFollower = new Box({
  anchorId: 'box-animate-follower',
  x: () => boxAnimateTarget.x() + boxAnimateTarget.w() + 16,
  y: () => boxAnimateTarget.y(),
  w: 32,
  h: 32,
  background: '#0f766e',
});

const boxRotateTarget = new Box({
  anchorId: 'box-rotate-target',
  x: 650,
  y: 360,
  w: 100,
  h: 40,
  rotation: 0,
  background: '#ea580c',
  zIndex: 50,
  onClick() {
    stateApp.rotateClicks = stateApp.rotateClicks() + 1;
  },
});
const boxRotateFollower = new Box({
  anchorId: 'box-rotate-follower',
  x: 770,
  y: 360,
  w: 20,
  h: 20,
  rotation: () => boxRotateTarget.rotation() / 2,
  background: '#0369a1',
  zIndex: 49,
});

const stateSvg = new Box({
  visible: false,
  accent: '#0f766e',
  clicks: 0,
});
new Svg({
  anchorId: 'svg-smoke',
  svg: iconSmoke,
  x: 840,
  y: 100,
  w: 32,
  h: 24,
  opacity: 0.8,
  zIndex: 4,
  onClick() {
    stateSvg.clicks = stateSvg.clicks() + 1;
  },
});
new Svg({
  anchorId: 'svg-smoke-copy',
  svg: iconSmoke,
  x: 880,
  y: 100,
  w: 32,
  h: 24,
});
new Svg({
  anchorId: 'svg-dynamic',
  svg: () => `
    <svg viewBox="0 0 24 24">
      <rect data-smoke-shape="dynamic" width="24" height="24" fill="${stateSvg.accent()}"></rect>
    </svg>
  `,
  x: 840,
  y: 140,
  w: 32,
  h: 24,
});

const stateStableFrame = new Box({
  visible: false,
  loadCount: 0,
});
new Native({
  anchorId: 'native-stable-frame',
  tagName: 'iframe',
  x: 200,
  y: () => 440 - viewport.scrollY(),
  w: 120,
  h: 48,
  attributes: {
    title: 'Stable frame',
    src: 'data:text/html,<p>stable</p>',
  },
  styles: {
    border: '0',
    background: '#ffffff',
    borderRadius: '4px',
  },
  onLoad() {
    stateStableFrame.loadCount = stateStableFrame.loadCount() + 1;
  },
});

let nativeMountCount = 0;
let nativeCleanupCount = 0;
new Native({
  x: 0,
  y: 0,
  w: 1,
  h: 1,
  visible: false,
  onMount() {
    nativeMountCount += 1;
    return () => {
      nativeCleanupCount += 1;
    };
  },
});

let mountHandle = mount({ scroll: true });

window.__stumpTest = {
  getMount() {
    return mountHandle;
  },
  getLifecycle() {
    return { nativeMountCount, nativeCleanupCount };
  },
  getStableFrameLoadCount() {
    return stateStableFrame.loadCount();
  },
  unmount() {
    mountHandle?.unmount();
    mountHandle = null;
  },
  remount() {
    mountHandle = mount({ scroll: true });
    return mountHandle;
  },
  setBorderMode(mode) {
    stateApp.borderMode = String(mode);
  },
  setListEntries(entries) {
    stateList.entries = entries;
  },
  setUnorderedListOrdered(value) {
    listUnordered.ordered = Boolean(value);
  },
  getSvgClickCount() {
    return stateSvg.clicks();
  },
  setSvgAccent(value) {
    stateSvg.accent = String(value);
  },
  animateTarget(x, duration = 600, easing = 'linear') {
    boxAnimateTarget.animate({ x: () => x }, { duration, easing });
  },
  animateTargetToViewport(rightGap, duration = 1200, easing = 'linear') {
    boxAnimateTarget.animate(
      {
        x: () => viewport.w() - rightGap - boxAnimateTarget.w(),
      },
      { duration, easing },
    );
  },
  getAnimatedPositions() {
    return {
      targetX: boxAnimateTarget.x(),
      targetY: boxAnimateTarget.y(),
      followerX: boxAnimateFollower.x(),
      followerY: boxAnimateFollower.y(),
    };
  },
  setRotation(angle, originX = null, originY = null) {
    boxRotateTarget.rotation = Number(angle);
    boxRotateTarget.rotationOriginX =
      originX === null ? null : Number(originX);
    boxRotateTarget.rotationOriginY =
      originY === null ? null : Number(originY);
  },
  animateRotation(angle, duration = 400, easing = 'linear') {
    boxRotateTarget.animate(
      { rotation: () => Number(angle) },
      { duration, easing },
    );
  },
  animateRotationAndX(angle, x, duration = 400, easing = 'linear') {
    boxRotateTarget.animate(
      {
        x: () => Number(x),
        rotation: () => Number(angle),
      },
      { duration, easing },
    );
  },
  getRotationState() {
    return {
      rotation: boxRotateTarget.rotation(),
      originX: boxRotateTarget.rotationOriginX(),
      originY: boxRotateTarget.rotationOriginY(),
      followerRotation: boxRotateFollower.rotation(),
      bounds: getBounds(boxRotateTarget),
    };
  },
  getRotationClickCount() {
    return stateApp.rotateClicks();
  },
};
