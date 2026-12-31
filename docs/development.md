# 开发与构建

本文说明如何从源码运行和构建 Stump Engine。面向页面编写者的内容见[界面写法指南](guide.md)，运行时的完整概念与接口见[核心模型与 API](reference.md)。

## 作为 npm 包使用

包已经发布到 npm registry，用户项目可以直接执行 `npm install stump_engine`。如果需要测试本地尚未发布的修改，可以先在本仓库执行 `npm pack`，再在用户项目中安装生成的 `stump_engine-0.1.25.tgz`。

公开入口如下：

- `stump_engine` 对应 `engine/index.js`，提供组件、运行时、挂载和浏览器接口。
- `stump_engine/stdlib` 对应 `stdlib/index.js`，提供用用户语言编写的布局和标准控件。
- `stump_engine/build` 对应 `engine/build/html.js`，导出 `buildHtml()`。
- `stump_engine-build` 是安装后的命令行入口，对应 `tools/build-html.mjs`。

安装后的构建命令在调用者当前目录工作：

```powershell
npx stump_engine-build page.js
npx stump_engine-build page.js --out-dir dist --minify
npx stump_engine-build page.js --open
npx stump_engine-build --help
```

入口路径和 `--out-dir` 都相对 `process.cwd()` 解析，默认输出到 `dist/<入口名>.html`。生成器版本从安装后的包自身读取。`esbuild` 是安装后的构建依赖；打开生成好的 HTML 不需要 Node.js 或 `esbuild`。

也可以在 Node.js 代码中直接调用：

```js
import { buildHtml } from 'stump_engine/build';

await buildHtml({
  entry: 'page.js',
  output: 'dist/page.html',
});
```

发布包只包含 `engine/`、`stdlib/`、构建命令、文档和许可证，不包含测试、基准脚本、示例、图形启动器或开发服务器。

## 图形启动器

在 Windows 资源管理器中双击项目根目录下的 `run-launcher.cmd`，点击「选择 JS...」选择一个 `.js` 入口，再点击「生成并打开 HTML」。入口可以是项目中的任意用户代码文件，例如公开示例 `examples/base64-toolkit.js`。启动器会把它导入的引擎和标准库一起打包进自包含的 HTML 文件，按入口文件名保存为 `dist/<入口名>.html`，然后直接用默认浏览器打开它。

这个 HTML 通过 `file://` 运行，不需要后端、端口或常驻服务。生成后即使关闭启动器，也可以直接双击 `dist/base64-toolkit.html` 查看界面。

首次构建或修改源码后重新生成，需要 Node.js 18+，并在项目目录安装一次构建依赖：

```powershell
npm install
```

也可以用终端启动图形界面：

```powershell
npm run launcher
```

## 命令行

```powershell
npm run build          # 生成 dist/base64-toolkit.html
```

更底层的构建命令是：

```powershell
node tools/build-html.mjs examples/base64-toolkit.js --open
node tools/build-html.mjs examples/base64-toolkit.js --out-dir dist --minify
node tools/build-html.mjs --help
```

它与安装后的 `stump_engine-build` 使用同一套实现；入口和输出同样相对执行命令时的当前目录解析。

如果入口文件旁有同名 `.meta.js`，构建命令会自动读取它导出的 `title`、`description`、`favicon` 和 `lang`，写入成品 HTML 的页面元信息。

生成结果是单个 HTML 文件，JavaScript 已内联在 `<script type="module">` 中，没有外部脚本、样式表或运行时依赖。Node.js 和 `esbuild` 只在生成阶段使用；打开 HTML 时只需要支持 ES Module 和 `Proxy` 的现代浏览器。

## 可选开发预览

开发时如果希望改完源码直接刷新浏览器，可以临时启动本地静态预览服务：

```powershell
npm run dev
```

它默认在 `http://127.0.0.1:4173/` 提供 `examples/base64-toolkit.js`，只用于开发预览。它不是引擎运行所必需的后端，也不会出现在生成的 HTML 中。

## 测试

```powershell
npm test
npm run test:package
npm run test:all
```

构建阶段使用 `esbuild` 打包源码，测试使用 Node.js 内置测试运行器。`npm test` 运行不依赖浏览器的核心、构建与打包安装测试；`npm run test:package` 只运行打包安装测试，它会把当前仓库打成 tarball，安装到临时项目，再从仓库外导入引擎和标准库并生成 HTML。`npm run test:browser` 使用 Playwright 在 Chromium、Firefox 和 WebKit 中打开真实 HTML 产物，验证交互、键盘、表单、响应式、滚动与挂载生命周期。

首次运行浏览器测试前需要安装 Playwright 浏览器：

```powershell
npx playwright install chromium firefox webkit
```

浏览器规模性能基准使用独立命令运行：

```powershell
npm run benchmark:browser
node tools/benchmark-browser.mjs --browsers chromium,firefox,webkit
```

默认在 Chromium 中构造 Box 与 Text 混合页面，统计首次挂载、批量属性更新和滚动更新的耗时。可用 `--counts 100,500,2000,5000`、`--samples 3` 和 `--mode boxes` 调整规模与样本数。它用于观察数量级和回归趋势，不代表任意真实应用的性能承诺。

## 三层边界

```text
engine/     引擎本身：运行时、组件对象模型、浏览器渲染
stdlib/     标准库：用用户语言 JavaScript 写的布局函数和控件
examples/   用户应用：直接开始构建界面的普通 JavaScript 代码
tools/      本地 HTML 构建命令、Windows 图形启动器和可选开发服务器
tests/      运行时、构建产物、标准库和三层架构的自动测试
```

- `engine/` 可以操作 DOM、注入引擎样式、维护公式缓存和渲染循环；它不导入 `stdlib/` 或 `examples/`。
- `stdlib/` 只能通过 `engine/index.js` 的公开接口构建控件，不接触 DOM、CSS 或引擎内部模块。
- `examples/` 是用户代码，只导入引擎公开接口与标准库。

## 版本号

项目版本号以 `package.json` 的 `version` 为唯一来源。这里暂不把版本号解释为严格的 SemVer 兼容承诺，而是把最后一位作为构建修订号：每完成一批改动，就按 `0.1.0 -> 0.1.1 -> 0.1.2 -> 0.1.3 -> 0.1.4 -> 0.1.5 -> 0.1.6 -> 0.1.7 -> 0.1.8 -> 0.1.9 -> 0.1.10 -> 0.1.11 -> 0.1.12 -> 0.1.13 -> 0.1.14 -> 0.1.15 -> 0.1.16 -> 0.1.17 -> 0.1.18 -> 0.1.19 -> 0.1.20 -> 0.1.21 -> 0.1.22 -> 0.1.23 -> 0.1.24 -> 0.1.25` 递增。

命令行或启动器生成 HTML 时，会把当前版本写入 `<meta name="generator" content="Stump Engine 0.1.25">`，因此旧产物可以直接看出它对应的引擎版本。
