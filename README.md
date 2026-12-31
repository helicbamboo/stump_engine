# Stump Engine

Stump Engine 是一个用 JavaScript 直接描述界面的浏览器 UI 引擎。组件是独立对象，几何使用全局坐标，属性通常保存为更新函数；引擎负责创建 DOM、应用样式、桥接事件，并追踪公式依赖。用户代码不需要写 HTML 或 CSS。

它可以用两种方式工作：从源码构建单页应用，或者生成一个可独立打开的本地 HTML 文件。

项目介绍页由 Stump 自己写成：<https://helicbamboo.github.io/stump_engine/>。

当前版本是 `0.1.27`，已经发布到 npm registry，可以直接安装。它适合构建完整页面、工具界面和可独立打开的单文件 HTML，也通过了现代浏览器中的交互与生命周期测试。公共 API 仍在快速演进，具体限制见下面的[已知限制](#已知限制)。

## 可以做什么

- 用一份 JavaScript 描述整页界面、状态和布局关系。
- 生成不依赖后端的单文件 HTML，通过 `file://` 直接打开。
- 在 Chromium、Firefox、WebKit 等支持 ES Module 和 `Proxy` 的现代浏览器中运行。
- 用 `RichText` 在段落中写常见的加粗、斜体、代码和链接标记，由浏览器原生解析并按白名单渲染。
- 用 `List` 创建真正的 `<ul>` / `<ol>` 和 `<li>`，让浏览器原生负责圆点、编号、缩进和自动换行。
- 用 `Svg` 直接渲染完整 SVG 字符串或导入的 `.svg` 文件，同时继续由 Stump 管理位置、尺寸、显隐和事件。
- 用 `animate()` 修改位置或旋转更新函数，由浏览器自动补间 `x`、`y`、`rotation`，并让依赖这些值的组件一起运动。
- 使用 `Native` 组件把 canvas、第三方控件等原生 DOM 内容作为叶组件接入页面。

适用范围和已知限制见下面的[已知限制](#已知限制)。

## 最短示例

安装包以后，用户代码只需要导入包名：

```js
import { Box, Text, mount, viewport } from 'stump_engine';

const box = new Box({
  x: () => 10 + 0.1 * viewport.w(),
  y: 80,
  w: 72,
  h: 72,
  background: '#2557d6',
});

const label = new Text({ text: '跟随窗口移动' })
.rightOf(box, 16)
.insideTop(box);

mount();
```

`box.x` 是一个更新函数，`box.x()` 才得到当前数值；`box.x = 10` 会写成恒返回 `10` 的更新函数。`.rightOf(box, 16).insideTop(box)` 会在创建文字时直接写入它的定位关系。上面代码没有选择器、盒模型、局部坐标或组件树，`label` 只依赖 `box` 和窗口宽度。

## 安装与使用

直接从 npm 安装：

```powershell
npm install stump_engine
```

如果需要测试本地尚未发布的修改，可以在本仓库生成 tarball，再把它安装到用户项目：

```powershell
# 在本仓库
npm pack

# 在用户项目
npm install path/to/stump_engine-0.1.27.tgz
```

包提供三个公开入口和一个构建命令：

- `stump_engine`：引擎、组件、运行时、挂载和浏览器能力。
- `stump_engine/stdlib`：用用户语言编写的布局函数、控件、样式和组合。
- `stump_engine/build`：JavaScript API `buildHtml()`。
- `stump_engine-build`：把任意用户 `.js` 入口打包成独立 HTML 的命令。

### 生成独立 HTML

安装后在用户项目目录直接构建：

```powershell
npx stump_engine-build page.js
npx stump_engine-build page.js --out-dir dist --minify --open
```

入口和输出目录都相对命令执行时的当前目录解析，默认输出为 `dist/<入口名>.html`。构建结果是内联 JavaScript 的独立 HTML 文件，生成后不需要 Node.js、端口或常驻服务。页面元信息和程序化构建方式见 [开发与构建](docs/development.md)。

### 在仓库中运行

如果正在修改引擎源码或查看示例，先在仓库安装依赖：

```powershell
npm install
```

然后可以运行图形启动器、示例构建或开发预览：

```powershell
npm run launcher
npm run build
npm run build:site
npm run dev
```

`npm run build` 会构建 `examples/base64-toolkit.js`，`npm run build:site` 会把项目介绍页和同一个完整示例构建到 `dist/site/`。默认开发地址是 `http://127.0.0.1:4173/`，它只用于开发预览，不是运行时依赖。

## 核心模型

- **组件是对象。** 大部分普通属性保存更新函数，例如 `a.x` 是函数，`a.x()` 才求值；`onClick` 等事件属性直接保存原始回调。
- **没有内建组件树。** 每个可渲染组件使用全局 `x()`、`y()`、`w()`、`h()`。定位关系通过公式表达，例如“在另一个组件右边 16px”，而不是父节点内的局部布局规则。
- **公式自动追踪依赖。** 公式读取过的属性会记录为依赖；其中任意属性变化后，下一次读取或渲染才重新计算。求值过程必须保持纯净。
- **界面可以由状态推导。** 共同变化或需要继续保持响应的内容，通常由状态和更新函数推出；局部的、一次性的变化也可以在事件处理器里直接修改组件属性。`Style`、`Group` 和普通 JavaScript 类负责复用，不建立 DOM 父子结构。`Group` 可以用 `startCollect()`/`endCollect()` 自动收集区间内新建的组件，页面只是这种组的一种用法。

更完整的概念说明、标准库和复制机制见 [核心模型与 API](docs/reference.md)；面向写页面的方法见 [界面写法指南](docs/guide.md)。

## 已知限制

Stump Engine 可以直接用于完整的客户端页面、个人项目和内部工具。下面列出目前明确不支持或尚未覆盖的场景，方便判断是否适合自己的项目。

- 每个页面目前只有一个全局运行时和一个挂载点，不能在同一个页面创建多个独立实例。
- 只面向浏览器，当前渲染为根容器全屏挂载；尚不能把整棵 Stump 页面嵌入已有页面的一个局部区域。
- `Native` 只能创建由引擎拥有的叶节点，不能接管已有 DOM，也不能把原生子树变成 Stump 容器。
- 使用纯客户端渲染，不提供服务端渲染、静态预渲染或面向搜索引擎的页面生成。
- 支持页面层滚动，但尚不包含嵌套滚动容器、裁剪、虚拟列表、拖拽排序或热重载。
- `RichText` 只支持白名单行内标记，不是任意 HTML、CSS 或脚本容器。
- `Svg` 会保留传入 SVG 的完整内容，不做脚本或事件属性清理，只应渲染可信来源的 SVG。
- 文字宽度和自动换行在浏览器中通过真实排版测量；Node 环境只提供近似估算。
- 尚无完整的键盘焦点方案、读屏器回归测试、无障碍自动审计和长期内存测试。
- 版本号暂时采用构建修订递增方式，`0.1.x` 不承诺稳定的 SemVer 公共 API。

现有自动测试会构建真实 HTML，并在 Chromium、Firefox 和 WebKit 中验证公式、键盘交互、表单、响应式样式、滚动、位置过渡和挂载生命周期。浏览器规模基准也可以重复运行。具体项目涉及的特殊设备、输入方式和集成环境，仍可按需补充验证。[开发与构建](docs/development.md)包含测试、基准和版本规则。

## 文档

- [界面写法指南](docs/guide.md)：从页面描述出发，说明如何写位置、状态、样式、复用和代码组织。
- [核心模型与 API](docs/reference.md)：更新函数、全局坐标、固定点循环、标准库、原生组件、表单、滚动、复制和公开接口。
- [开发与构建](docs/development.md)：三层边界、命令行、页面元信息、开发预览、测试、基准和版本号。

## 项目结构

```text
engine/     引擎本身：运行时、组件对象模型、浏览器渲染
stdlib/     标准库：用用户语言 JavaScript 写的布局函数和控件
examples/   用户应用：直接开始构建界面的普通 JavaScript 代码
site/       项目介绍页：同样由 Stump 组件和更新函数写成
docs/       使用指南、核心模型和开发文档
tools/      本地 HTML 构建命令、图形启动器和可选开发服务器
tests/      核心、构建产物、标准库和浏览器自动测试
```

三层职责保持分离：`engine/` 不导入标准库或用户应用；`stdlib/` 只使用引擎公开接口，不写 DOM 或 CSS；`examples/` 和 `site/` 只导入引擎和标准库，直接描述页面。
