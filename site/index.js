import {
  Box,
  Native,
  Style,
  mount,
  setStyleWhen,
  viewport,
  writeClipboardText,
} from '../engine/index.js';
import {
  Badge,
  Button,
  Group,
  Label,
  LinkText,
  List,
  Panel,
  below,
  bottomEdge,
  centerOffset,
  fitWidth,
  insideBottom,
  isViewportNarrow,
  setStackX,
  setStackY,
  setVisibleWhen,
} from '../stdlib/index.js';

const VERSION = '0.1.15';
const MONO = 'Cascadia Mono, Consolas, "SFMono-Regular", monospace';
const URL_REPO = 'https://github.com/helicbamboo/stump_engine';
const URL_NPM = 'https://www.npmjs.com/package/stump_engine';
const URL_DOC_GUIDE = `${URL_REPO}/blob/main/docs/guide.md`;
const URL_DOC_REFERENCE = `${URL_REPO}/blob/main/docs/reference.md`;
const URL_DOC_DEVELOPMENT = `${URL_REPO}/blob/main/docs/development.md`;
const URL_EXAMPLE_SOURCE = `${URL_REPO}/blob/main/examples/base64-toolkit.js`;
const URL_DEMO = './demos/base64-toolkit.html';
const HEADER_HEIGHT = 58;
const DOC_TOP = 108;
const PAGE_MAX_WIDTH = 760;
const SIDEBAR_WIDTH = 188;
const SIDEBAR_GAP = 44;
const SHELL_WIDTH = SIDEBAR_WIDTH + SIDEBAR_GAP + PAGE_MAX_WIDTH;
const FOOTER_HEIGHT = 168;

const COLORS = Object.freeze({
  canvas: '#f4f6f4',
  surface: '#ffffff',
  ink: '#17262b',
  body: '#34474c',
  muted: '#63767b',
  faint: '#8b9b9e',
  line: '#d5dfdb',
  lineSoft: '#e4ebe8',
  accent: '#b0472a',
  accentDark: '#8e3820',
  note: '#eef3f0',
  code: '#122227',
  codeLine: '#263c42',
  codeMuted: '#91a9a4',
  codeText: '#dce8e4',
  footer: '#142328',
  footerText: '#f1f6f4',
  footerMuted: '#a9bcb7',
  footerAccent: '#f0a382',
});

const stylePanelFrame = new Style({
  borderWidth: 1,
  radius: 6,
  zIndex: 2,
});

const styleNoteText = new Style({
  fontSize: 14.5,
  lineHeight: 1.72,
  color: COLORS.muted,
});

const SECTIONS = [
  ['overview', '概览'],
  ['install', '安装与运行'],
  ['model', '核心模型'],
  ['authoring', '写页面的方式'],
  ['example', '最短示例'],
  ['boundaries', '工程边界'],
  ['docs', '文档入口'],
  ['demo', '现场示例'],
];

const DOC_ENTRIES = [
  { title: '界面写法指南 ↗', href: URL_DOC_GUIDE, description: '从页面描述出发，说明如何写位置、状态、条件样式、复用和代码组织，以及怎样避免把原生页面硬翻译成 Stump。' },
  { title: '核心模型与 API ↗', href: URL_DOC_REFERENCE, description: '更新函数、全局坐标、固定点循环、样式类与条件样式、Group 与页面收集、标准库、原生组件、表单、滚动、复制和公开接口。' },
  { title: '开发与构建 ↗', href: URL_DOC_DEVELOPMENT, description: '三层边界、命令行与图形启动器、页面元信息、本地预览、自动测试、性能基准和版本规则。' },
];

const isNarrow = isViewportNarrow;
const isSidebarVisible = () => viewport.w() > 1080;
const getScrollY = () => viewport.scrollY();
const getContentWidth = () =>
  fitWidth(viewport.w(), PAGE_MAX_WIDTH, isNarrow() ? 22 : 48);
const getShellX = () =>
  Math.max(32, centerOffset(viewport.w(), SHELL_WIDTH));
const getSidebarX = () => getShellX();
const getContentX = () => {
  if (isSidebarVisible()) {
    return getShellX() + SIDEBAR_WIDTH + SIDEBAR_GAP;
  }
  return Math.max(
    isNarrow() ? 22 : 32,
    centerOffset(viewport.w(), getContentWidth()),
  );
};
const getHeaderRight = () =>
  isSidebarVisible() ? getShellX() + SHELL_WIDTH : getContentX() + getContentWidth();
const getHeaderInsetRight = () => viewport.w() - getHeaderRight();
const getPreviewHeight = () => (isNarrow() ? 560 : 600);

const boxBackground = new Box({
  anchorId: 'overview',
  x: 0,
  y: () => -getScrollY(),
  w: () => viewport.w(),
  h: 0,
  background: COLORS.canvas,
  pointerEvents: 'none',
  zIndex: 0,
});

const boxHeader = new Box({
  x: 0,
  y: 0,
  w: () => viewport.w(),
  h: HEADER_HEIGHT,
  background: COLORS.surface,
  borderBottomWidth: 1,
  borderBottomColor: COLORS.line,
  pointerEvents: 'none',
  zIndex: 30,
});

const labelBrand = new Label('Stump Engine', {
  x: () => (isSidebarVisible() ? getShellX() : getContentX()),
  fontSize: 16,
  fontWeight: 720,
  color: COLORS.ink,
  zIndex: 32,
}).centerInY(boxHeader);

const boxBadgeVersion = new Badge(`v${VERSION}`, {
  h: 22,
  paddingX: 8,
  radius: 4,
  background: COLORS.note,
  color: COLORS.muted,
  borderColor: COLORS.line,
  borderWidth: 1,
  fontFamily: MONO,
  fontSize: 11,
  fontWeight: 600,
  zIndex: 32,
})
.box
.rightOf(labelBrand, 10)
.centerInY(boxHeader);

const linkHeaderGithub = new LinkText('GitHub', {
  href: URL_REPO,
  target: '_blank',
  rel: 'noreferrer noopener',
  color: COLORS.muted,
  hoverColor: COLORS.accent,
  fontSize: 12.5,
  fontWeight: 600,
  zIndex: 32,
});
linkHeaderGithub.box
.insideRight(boxHeader, getHeaderInsetRight)
.centerInY(boxHeader);

const linkHeaderNpm = linkHeaderGithub.copy();
linkHeaderNpm.label.text = 'npm';
linkHeaderNpm.box.href = URL_NPM;
linkHeaderNpm.box.leftOf(linkHeaderGithub.box, 18);

const linkHeaderGuide = linkHeaderNpm.copy();
linkHeaderGuide.label.text = '使用指南';
linkHeaderGuide.box.href = '#docs';
linkHeaderGuide.box.target = '';
linkHeaderGuide.box.rel = '';
linkHeaderGuide.box.leftOf(linkHeaderNpm.box, 18);
linkHeaderGuide.box.visible = () => !isNarrow();

const labelSidebarTitle = new Label('本页目录', {
  x: getSidebarX,
  y: 76,
  fontFamily: MONO,
  fontSize: 11,
  fontWeight: 650,
  letterSpacing: 1.2,
  color: COLORS.faint,
  zIndex: 22,
});

const linkSidebarOverview = new LinkText(SECTIONS[0][1], {
  href: `#${SECTIONS[0][0]}`,
  color: COLORS.muted,
  hoverColor: COLORS.accent,
  fontSize: 13,
  fontWeight: 550,
  lineHeight: 1.4,
  zIndex: 22,
});
const sidebarLinks = [linkSidebarOverview];
for (const [id, title] of SECTIONS.slice(1)) {
  const linkSidebar = linkSidebarOverview.copy();
  linkSidebar.label.text = title;
  linkSidebar.box.href = `#${id}`;
  sidebarLinks.push(linkSidebar);
}

const groupSidebar = new Group({ labelSidebarTitle, sidebarLinks });
setVisibleWhen(groupSidebar, isSidebarVisible);

setStackY(
  sidebarLinks.map((link) => link.box),
  { x: getSidebarX, y: 104, gap: 16 },
);

class SectionHeading {
  constructor(id, number, title) {
    this.labelNumber = new Label(number, {
      x: getContentX,
      fontFamily: MONO,
      fontSize: 11.5,
      fontWeight: 700,
      letterSpacing: 1.1,
      color: COLORS.accent,
      zIndex: 4,
    });

    this.labelTitle = new Label(title, {
      x: getContentX,
      maxWidth: getContentWidth,
      fontSize: 28,
      fontWeight: 740,
      lineHeight: 1.25,
      color: COLORS.ink,
      selectable: true,
      pointerEvents: 'auto',
      zIndex: 4,
    })
    .below(this.labelNumber, 6);

    setStyleWhen(
      this.labelTitle,
      isNarrow,
      new Style({ fontSize: 24, lineHeight: 1.3 }),
    );

    this.boxAnchor = new Box({
      anchorId: id,
      x: getContentX,
      y: () => this.labelTitle.y() - 84,
      w: 1,
      h: 1,
      background: 'transparent',
      pointerEvents: 'none',
      zIndex: 0,
    });
  }
}

class CodeBlock {
  constructor(code, caption = '代码') {
    const boxCopyState = new Box({
      w: 0,
      h: 0,
      visible: false,
      pointerEvents: 'none',
      copyLabel: '复制',
    });
    let timer = null;

    this.box = new Box({
      x: getContentX,
      w: getContentWidth,
      background: COLORS.code,
      borderColor: COLORS.codeLine,
    })
    .setStyle(stylePanelFrame);

    new Label(caption, {
      fontFamily: MONO,
      fontSize: 11.5,
      fontWeight: 600,
      color: COLORS.codeMuted,
      zIndex: 4,
    })
    .insideLeft(this.box, 16)
    .insideTop(this.box, 13);

    new Button({
      text: () => boxCopyState.copyLabel(),
      w: 54,
      h: 26,
      minWidth: 0,
      paddingX: 10,
      radius: 4,
      shadow: 'none',
      fontSize: 11,
      fontWeight: 600,
      palette: {
        background: '#20353c',
        hover: '#2c4850',
        pressed: '#182a30',
        color: '#dbe8e4',
        border: '#34515a',
      },
      ariaLabel: '复制代码',
      onClick: () => {
        writeClipboardText(code)
          .then(() => {
            boxCopyState.copyLabel = '已复制';
          })
          .catch(() => {
            boxCopyState.copyLabel = '失败';
          })
          .finally(() => {
            clearTimeout(timer);
            timer = setTimeout(() => {
              boxCopyState.copyLabel = '复制';
            }, 1600);
          });
      },
    })
    .box
    .insideRight(this.box, 10)
    .insideTop(this.box, 9);

    const labelCode = new Label(code, {
      maxWidth: () => Math.max(0, getContentWidth() - 32),
      fontFamily: MONO,
      fontSize: 12.5,
      fontWeight: 400,
      lineHeight: 1.72,
      color: COLORS.codeText,
      whiteSpace: 'pre-wrap',
      overflowWrap: 'anywhere',
      selectable: true,
      pointerEvents: 'auto',
      zIndex: 4,
    })
    .insideLeft(this.box, 16)
    .insideTop(this.box, 44);

    this.box.h = () => bottomEdge(labelCode, 20) - this.box.y();
  }
}

const labelKicker = new Label(`STUMP ENGINE  ·  v${VERSION}`, {
  x: getContentX,
  y: () => DOC_TOP - getScrollY(),
  maxWidth: getContentWidth,
  fontFamily: MONO,
  fontSize: 11.5,
  fontWeight: 650,
  letterSpacing: 1.2,
  color: COLORS.accent,
  zIndex: 4,
});

const labelTitle = new Label('用 JavaScript 直接描述界面。', {
  x: getContentX,
  maxWidth: getContentWidth,
  fontSize: 46,
  fontWeight: 760,
  lineHeight: 1.12,
  color: COLORS.ink,
  selectable: true,
  pointerEvents: 'auto',
  zIndex: 4,
})
.below(labelKicker, 12);
setStyleWhen(
  labelTitle,
  isNarrow,
  new Style({ fontSize: 36, lineHeight: 1.16 }),
);

const labelLead = new Label(
  'Stump Engine 是一个用 JavaScript 直接描述界面的浏览器 UI 引擎。组件是独立对象，几何使用全局坐标，属性通常保存为更新函数；引擎负责创建 DOM、应用样式、桥接事件，并追踪公式依赖。',
  {
    x: getContentX,
    maxWidth: getContentWidth,
    fontSize: 18,
    lineHeight: 1.75,
    color: COLORS.body,
    selectable: true,
    pointerEvents: 'auto',
    zIndex: 4,
  },
).below(labelTitle, 18);
setStyleWhen(
  labelLead,
  isNarrow,
  new Style({ fontSize: 15.5, lineHeight: 1.72 }),
);

const labelIntroNote = new Label(
  '它没有内建的组件树，也没有局部坐标层。用户代码通常只导入引擎和标准库，不需要写 HTML 或 CSS。',
  {
    x: getContentX,
    maxWidth: getContentWidth,
    fontSize: 15.5,
    lineHeight: 1.78,
    color: COLORS.muted,
    selectable: true,
    pointerEvents: 'auto',
    zIndex: 4,
  },
).below(labelLead, 10);

const boxVersionNote = new Box({
  x: getContentX,
  w: getContentWidth,
  background: COLORS.note,
  borderColor: COLORS.line,
})
.setStyle(stylePanelFrame)
.below(labelIntroNote, 26);

const labelVersionNote = labelIntroNote.copy().setStyle(styleNoteText);
labelVersionNote.text = `当前版本是 ${VERSION}，仍属于早期原型。它已经发布到 npm，可用于个人页面和内部项目，并通过了现代浏览器中的交互与生命周期测试；开始接入自己的项目之前，请先阅读下面的「工程边界」。`;
labelVersionNote.maxWidth = () => Math.max(0, getContentWidth() - 36);
labelVersionNote.color = COLORS.body;
labelVersionNote
.insideLeft(boxVersionNote, 18)
.insideTop(boxVersionNote, 16);
boxVersionNote.h = () => bottomEdge(labelVersionNote, 16) - boxVersionNote.y();

const sectionInstall = new SectionHeading('install', '01', '安装与运行');
sectionInstall.labelNumber.below(boxVersionNote, 68);

const labelInstallLead = new Label('直接从 npm 安装引擎和标准库：', {
  x: getContentX,
  maxWidth: getContentWidth,
  fontSize: 15,
  lineHeight: 1.78,
  color: COLORS.body,
  selectable: true,
  pointerEvents: 'auto',
  zIndex: 4,
}).below(sectionInstall.labelTitle, 12);

const boxCodeInstall = new CodeBlock('npm install stump_engine', '终端')
.box
.below(labelInstallLead, 16);

const labelInstallRun = labelInstallLead.copy().below(boxCodeInstall, 18);
labelInstallRun.text = '安装后，把任意普通 JavaScript 文件作为入口，交给构建命令：';

const boxCodeBuild = new CodeBlock(
  [
    'npx stump_engine-build page.js',
    'npx stump_engine-build page.js --out-dir dist --minify --open',
  ].join('\n'),
  '终端 · 生成独立 HTML',
)
.box
.below(labelInstallRun, 16);

const labelInstallBuild = labelInstallLead.copy().below(boxCodeBuild, 16);
labelInstallBuild.text = '默认输出 dist/<入口名>.html。产物内联了 JavaScript，不需要 Node.js、端口或常驻服务，可以通过 file:// 直接打开。包同时提供三个公开入口：stump_engine、stump_engine/stdlib 和 stump_engine/build；前两个分别对应引擎与标准库，最后一个导出 buildHtml()。';

const labelInstallRepo = labelInstallLead.copy().below(labelInstallBuild, 10);
labelInstallRepo.text = '在仓库内开发时，可以运行 npm run launcher 打开图形启动器，运行 npm run build 构建公开示例，运行 npm run build:site 生成这份文档页和示例，运行 npm run dev 启动只用于预览的本地服务。';

const sectionModel = new SectionHeading('model', '02', '核心模型');
sectionModel.labelNumber.below(labelInstallRepo, 68);

const labelModelLead = labelInstallLead.copy().below(sectionModel.labelTitle, 12);
labelModelLead.text = '这套体系只有几条规则，界面、状态、样式和复用都沿着它们展开。';

const labelSubheadingProperties = new Label('属性是更新函数', {
  x: getContentX,
  maxWidth: getContentWidth,
  fontSize: 18.5,
  fontWeight: 700,
  lineHeight: 1.4,
  color: COLORS.ink,
  selectable: true,
  pointerEvents: 'auto',
  zIndex: 4,
}).below(labelModelLead, 26);

const labelModelProperties = labelInstallLead.copy()
.below(labelSubheadingProperties, 8);
labelModelProperties.text = '普通属性保存更新函数：a.x 是函数，a.x() 才得到当前数值；写 a.x = () => 5 + 0.1 * viewport.w() 表示它怎样随窗口变化。直接赋值 a.x = 16 会写成恒返回 16 的更新函数。公式读取过的属性会被自动记录为依赖，其中任意属性变化后，下一次读取或渲染时才重新计算；求值过程必须保持纯净。';

class Subsection {
  constructor(previous, gap, title, body) {
    this.labelTitle = labelSubheadingProperties.copy()
    .below(previous, gap);
    this.labelTitle.text = title;

    this.labelBody = labelInstallLead.copy()
    .below(this.labelTitle, 8);
    this.labelBody.text = body;
  }
}

const subsectionCoordinates = new Subsection(
  labelModelProperties,
  30,
  '全局坐标，没有组件树',
  '每个可渲染组件都用全局的 x()、y()、w()、h() 描述几何。组件彼此独立，定位公式直接引用其他组件：below(header, 24) 表示在 header 下方 24px，centerInY(header, title) 表示垂直居中在 header 内。创建一个容器往往只是为了得到一个可引用的定位参考，并不会建立父子布局关系。',
);

const subsectionPages = new Subsection(
  subsectionCoordinates.labelBody,
  30,
  '页面是收集起来的组件组',
  'Group.startCollect() 会收集之后创建的组件，endCollect() 结束收集；对另一个组调用 startCollect() 会自动结束上一段。页面、弹窗和共享内容都使用同一机制：一个 Group 可以直接充当页面组，跨页常驻的顶栏、提示层则放在收集区间之外，或放进独立的共享组。',
);

const subsectionState = new Subsection(
  subsectionPages.labelBody,
  30,
  '状态、样式与复用',
  '多个组件共同依赖一个状态时，修改状态，让读取它的更新函数自动推出界面；只影响本次操作的局部变化，也可以直接在事件处理器里修改组件属性。Style 描述一组可复用或按条件切换的属性，通过 setStyle() 与 setStyleWhen() 套用到组件；Group 负责一组组件的集体显隐；普通 JavaScript 类用于确实会重复创建、并且内部包含多个组件的界面单元。复制提供 copy()、copyMirror() 和 copySnapshot() 三种语义，分别对应重建副本、固定跟随源属性的模板投影，以及独立快照。',
);

const sectionAuthoring = new SectionHeading('authoring', '03', '写页面的方式');
sectionAuthoring.labelNumber.below(subsectionState.labelBody, 68);

const labelAuthoringLead = labelInstallLead.copy()
.below(sectionAuthoring.labelTitle, 12);
labelAuthoringLead.text = '写 Stump 时，先像向别人介绍页面那样，说清楚有哪些东西、各自在哪里、依赖谁、什么时候改变，再把每一句话换成组件和属性更新函数。';

const subsectionDescribe = new Subsection(
  labelAuthoringLead,
  26,
  '先把页面说清楚',
  '例如描述一个顶栏：顶栏占满窗口宽度、高 56、白底、贴在窗口顶部；标题距顶栏左边 24、在顶栏里垂直居中、加粗；「朋友」距顶栏右边 24、同样垂直居中，并链接到朋友区域。把这段描述直接换成代码，就是创建顶栏和文字，再用 insideLeft(header, 24)、centerInY(header)、insideRight(header, 24) 写出它们的关系。标题字号改变后，居中位置会自动跟着改变。',
);

const subsectionChain = new Subsection(
  subsectionDescribe.labelBody,
  30,
  '创建时直接链式',
  '定位方法会修改并返回当前组件，所以关系直接从创建表达式开始写：普通组件在构造调用后接 .insideLeft()、.centerInY() 等方法；Badge、LinkText、Button 等组合类从主组件的 .box 接。只使用主组件时，可以直接保存链式结果；如果还要访问整个组合对象，则先保存组合对象再定位 .box。换行时各方法与创建语句保持同一缩进，不再额外缩进；单个固定样式可以直接接 .setStyle(style)，条件差异仍用全局 setStyleWhen(target, condition, ...) 成组表达。',
);

const subsectionRelations = new Subsection(
  subsectionChain.labelBody,
  30,
  '用关系定位',
  '位置尽量写成组件之间的关系，而不是一串像素算术：card.box.x = () => rightOf(sidebar, 24)、card.box.y = () => below(header, 32)、labelInput.insideLeft(panel, 16).centerInY(rowInput)。宽度由左右边缘共同决定时，直接让宽度依赖这两个边缘；面板高度需要由内部内容决定时，让它依赖最后一个组件的底部减去面板顶部，不要重新累加一遍已经由 below() 摆放过的间距。只有公式确实引用自身、而公共偏移可以在代数上消掉时，才使用 fixedPoint() 标出这种伪循环。',
);

const subsectionConditions = new Subsection(
  subsectionRelations.labelBody,
  30,
  '用条件样式和组合表达变化',
  '普通状态和窄屏状态只差几个属性时，用一份 Style 描述那套差异，再交给 setStyleWhen(target, condition, styleNarrow, styleNormal)。多个组件需要一起切换时，把 target 写成数组。需要整组显示或隐藏时，用 Group 和 setVisibleWhen(group, condition)。Style 与 Group 都不是布局容器：前者描述属性集合，后者描述组件的集体显隐，不改变组件之间的独立关系。',
);

const subsectionReuse = new Subsection(
  subsectionConditions.labelBody,
  30,
  '按需要复用',
  '页面通常只需要模块级组件、变量和普通函数，不必先包成类。只重复一个值就写普通函数，只重复一组外观就写 Style，只需要一起显隐或批量修改样式就用 Group 或数组；只有确实会重复创建多个组件的界面单元，才封装成普通 JavaScript 类，例如标准库的 Button 或自定义的 ProjectCard。setStackX() 和 setStackY() 可以给一组组件写入统一的排列关系，但它们同样不创建容器或游标。',
);

const sectionExample = new SectionHeading('example', '04', '最短示例');
sectionExample.labelNumber.below(subsectionReuse.labelBody, 68);

const labelExampleLead = labelInstallLead.copy()
.below(sectionExample.labelTitle, 12);
labelExampleLead.text = '一个跟随窗口移动的方块，以及始终贴在它右边的文字：';

const boxCodeExample = new CodeBlock(
  [
    "import { Box, mount, viewport } from 'stump_engine';",
    "import { Label, rightOf } from 'stump_engine/stdlib';",
    '',
    'const box = new Box({',
    '  x: () => 10 + 0.1 * viewport.w(),',
    '  y: 80,',
    '  w: 72,',
    '  h: 72,',
    "  background: '#2557d6',",
    '});',
    '',
    "const label = new Label('跟随窗口移动');",
    'label.x = () => rightOf(box, 16);',
    'label.y = () => box.y();',
    '',
    'mount();',
  ].join('\n'),
  'page.js',
)
.box
.below(labelExampleLead, 16);

const labelExampleAfter = labelInstallLead.copy().below(boxCodeExample, 16);
labelExampleAfter.text = 'box.x 是更新函数，box.x() 才得到当前值。label 只依赖 box 和窗口宽度：窗口变宽时方块右移，文字跟着移动；改变方块位置时，文字也会自动跟过去。这里没有选择器、盒模型、局部坐标或组件树。';

const sectionBoundaries = new SectionHeading('boundaries', '05', '工程边界');
sectionBoundaries.labelNumber.below(labelExampleAfter, 68);

const labelBoundariesLead = labelInstallLead.copy()
.below(sectionBoundaries.labelTitle, 12);
labelBoundariesLead.text = '这是用于验证设计思想的可用原型，不是可以直接替换生产 UI 框架的成熟版本。下面这些限制属于当前版本的真实边界：';

const listBoundaryItems = new List(
  [
    '每个页面目前只有一个全局运行时和一个挂载点，不能在同一个页面创建多个彼此独立的 Stump 实例。',
    '只面向浏览器，当前渲染为根容器全屏挂载；尚不能把整棵 Stump 页面嵌入已有页面的一个局部区域。',
    'Native 只能创建由引擎拥有的叶节点，适合接入 canvas、iframe 和第三方控件，不能接管已有 DOM，也不能把原生子树变成 Stump 容器。',
    '使用纯客户端渲染，不提供服务端渲染、静态预渲染或面向搜索引擎的页面生成。',
    '支持页面层滚动，但尚不包含嵌套滚动容器、裁剪、虚拟列表、拖拽排序或热重载。',
    '文字宽度和自动换行通过浏览器真实排版测量；Node 环境只提供近似估算，不用于最终布局。',
    '尚无完整的键盘焦点方案、读屏器回归测试、无障碍自动审计和长期内存测试。',
    '版本号暂时采用构建修订递增方式，0.1.x 不承诺稳定的 SemVer 公共 API。',
  ],
  {
    x: getContentX,
    y: () => below(labelBoundariesLead, 12),
    maxWidth: getContentWidth,
    fontSize: 15,
    lineHeight: 1.78,
    color: COLORS.body,
    indent: 18,
  },
);

const labelBoundariesAfter = labelInstallLead.copy()
.below(listBoundaryItems, 16);
labelBoundariesAfter.text = '在这些边界内，它已经适合个人页面、内部工具和可独立打开的本地 HTML。混合已有体系时，推荐以 Stump 为主来描述页面，再把 canvas、iframe 等原生叶节点通过 Native 接入。';

const sectionDocs = new SectionHeading('docs', '06', '文档入口');
sectionDocs.labelNumber.below(labelBoundariesAfter, 68);

const labelDocsLead = labelInstallLead.copy().below(sectionDocs.labelTitle, 12);
labelDocsLead.text = '首页只介绍整体模型；具体写法、接口和开发流程在仓库文档里。';

const linkDocGuide = new LinkText(DOC_ENTRIES[0].title, {
  href: DOC_ENTRIES[0].href,
  target: '_blank',
  rel: 'noreferrer noopener',
  x: getContentX,
  color: COLORS.accent,
  hoverColor: COLORS.accentDark,
  fontSize: 16.5,
  fontWeight: 700,
  lineHeight: 1.5,
  zIndex: 4,
});
linkDocGuide.box.below(labelDocsLead, 22);

const labelDocGuide = labelInstallLead.copy()
.setStyle(styleNoteText)
.below(linkDocGuide.box, 4);
labelDocGuide.text = DOC_ENTRIES[0].description;

let labelDocLast = labelDocGuide;
for (const docEntry of DOC_ENTRIES.slice(1)) {
  const linkDocItem = linkDocGuide.copy();
  linkDocItem.label.text = docEntry.title;
  linkDocItem.box.href = docEntry.href;
  linkDocItem.box.below(labelDocLast, 22);

  const labelDocItem = labelDocGuide.copy()
  .below(linkDocItem.box, 4);
  labelDocItem.text = docEntry.description;
  labelDocLast = labelDocItem;
}

const sectionDemo = new SectionHeading('demo', '07', '现场示例');
sectionDemo.labelNumber.below(labelDocLast, 68);

const labelDemoLead = labelInstallLead.copy().below(sectionDemo.labelTitle, 12);
labelDemoLead.text = '下面这个 Base64 工具页完全由 Stump 用户代码写成，并在独立 iframe 中运行。它包含文本与文件输入、状态切换、原生控件和结果复制。';

const linkDemoOpen = new LinkText('打开完整页面 ↗', {
  href: URL_DEMO,
  target: '_blank',
  rel: 'noreferrer noopener',
  x: getContentX,
  color: COLORS.accent,
  hoverColor: COLORS.accentDark,
  fontSize: 14,
  fontWeight: 650,
  zIndex: 4,
});
linkDemoOpen.box.below(labelDemoLead, 16);

const linkDemoSource = linkDemoOpen.copy();
linkDemoSource.label.text = '查看源码 ↗';
linkDemoSource.label.fontWeight = 600;
linkDemoSource.box.href = URL_EXAMPLE_SOURCE;
linkDemoSource.box.color = COLORS.muted;
linkDemoSource.box.hoverColor = COLORS.ink;
linkDemoSource.box.rightOf(linkDemoOpen.box, 18);

const panelPreview = new Panel({
  x: getContentX,
  w: getContentWidth,
  h: getPreviewHeight,
  background: COLORS.surface,
  borderColor: COLORS.line,
  shadow: '0 12px 32px rgba(20, 35, 40, 0.08)',
})
.setStyle(stylePanelFrame)
.below(linkDemoOpen.box, 16);

new Native({
  tagName: 'iframe',
  w: () => Math.max(0, panelPreview.w() - 2),
  h: () => Math.max(0, panelPreview.h() - 2),
  attributes: {
    src: URL_DEMO,
    title: 'Base64 工具 · Stump Engine 现场示例',
    loading: 'eager',
  },
  styles: {
    border: '0',
    background: '#ffffff',
    borderRadius: '5px',
  },
  zIndex: 3,
  pointerEvents: 'auto',
})
.insideLeft(panelPreview, 1)
.insideTop(panelPreview, 1);

const labelDemoNote = labelInstallLead.copy()
.setStyle(styleNoteText)
.below(panelPreview, 16);
labelDemoNote.text = '它不是引擎的一部分，只是一个使用公开 API 和标准库写成的普通用户应用。';

const boxFooter = new Box({
  x: 0,
  w: () => viewport.w(),
  h: FOOTER_HEIGHT,
  background: COLORS.footer,
  zIndex: 1,
}).below(labelDemoNote, 76);

const labelFooterName = new Label('Stump Engine', {
  x: getContentX,
  fontSize: 18,
  fontWeight: 720,
  color: COLORS.footerText,
  zIndex: 4,
}).insideTop(boxFooter, 28);

const labelFooterLead = labelInstallLead.copy().below(labelFooterName, 8);
labelFooterLead.text = '用 JavaScript 描述界面。组件独立，坐标全局，属性是更新函数。';
labelFooterLead.fontSize = 13.5;
labelFooterLead.lineHeight = 1.55;
labelFooterLead.color = COLORS.footerMuted;

const linkFooterGithub = new LinkText('GitHub', {
  href: URL_REPO,
  target: '_blank',
  rel: 'noreferrer noopener',
  color: COLORS.footerMuted,
  hoverColor: COLORS.footerAccent,
  fontSize: 13,
  fontWeight: 500,
  zIndex: 4,
});

const linkFooterNpm = linkFooterGithub.copy();
linkFooterNpm.label.text = 'npm';
linkFooterNpm.box.href = URL_NPM;

const linkFooterGuide = linkFooterGithub.copy();
linkFooterGuide.label.text = '使用指南';
linkFooterGuide.box.href = URL_DOC_GUIDE;

const linkFooterReference = linkFooterGithub.copy();
linkFooterReference.label.text = 'API 参考';
linkFooterReference.box.href = URL_DOC_REFERENCE;

const footerLinks = [
  linkFooterGithub,
  linkFooterNpm,
  linkFooterGuide,
  linkFooterReference,
];

setStackX(
  footerLinks.map((link) => link.box),
  {
    x: getContentX,
    y: () => insideBottom(boxFooter, footerLinks[0].box, 28),
    gap: 18,
  },
);

boxBackground.h = () => bottomEdge(boxFooter, getScrollY() + 1);

mount({ scroll: true });
