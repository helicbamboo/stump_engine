import {
  Box,
  Form,
  Native,
  Style,
  mount,
  setStyleWhen,
  viewport,
} from '../../../engine/index.js';
import {
  Button,
  InputText,
  Label,
  LinkText,
  isViewportNarrow,
} from '../../../stdlib/index.js';

const stateApp = new Box({ visible: false });
stateApp.count = 0;
stateApp.submitCount = 0;
stateApp.echo = '';
stateApp.enterCount = 0;
stateApp.leaveCount = 0;
stateApp.focusCount = 0;
stateApp.blurCount = 0;
stateApp.clickCount = 0;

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

const labelCount = new Label('', {
  anchorId: 'label-count',
  x: 176,
  y: 100,
  w: 180,
});
labelCount.text = () => `Count:${stateApp.count()}`;

const inputName = new InputText({
  anchorId: 'input-name',
  x: 24,
  y: 150,
  w: 220,
  ariaLabel: 'Name input',
});
inputName.onInput = () => {
  stateApp.echo = inputName.value();
};

const labelEcho = new Label('', {
  anchorId: 'label-echo',
  x: 260,
  y: 160,
  w: 220,
});
labelEcho.text = () => `Echo:${stateApp.echo()}`;

const formLogin = new Form();
const inputLogin = new InputText({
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

const labelSubmit = new Label('', {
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

const labelEvents = new Label('', {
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

const linkDocs = new LinkText('Docs', {
  anchorId: 'link-doc',
  x: 24,
  y: 334,
  href: '#docs',
  target: '_blank',
  rel: 'noopener',
});

const labelScroll = new Label('', {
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

const boxPageTail = new Box({
  x: 0,
  y: 1900,
  w: 1,
  h: 1,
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
};
