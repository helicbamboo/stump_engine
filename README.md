# Stump Engine

一个没有内建组件树、用 JavaScript 直接描述界面，并生成独立本地 HTML 文件的小型浏览器引擎实验。

组件是对象，几何属性使用全局坐标。组件的大多数属性保存的是更新函数：`a.x` 是函数对象，`a.x()` 才得到当前值；`a.x = () => ...` 用新更新函数替换它，`a.x = 10` 则表示恒返回 `10`。事件属性是例外，`onClick` 等直接保存用户的原始回调。

组件字段也是例外：把组件对象放进另一个组件对象的字段时，读取该字段直接得到组件本身，不会包装成更新函数。这样自然形成普通 JavaScript 对象引用，而不是组件树。

用户代码只写 JavaScript。HTML 外壳、DOM 节点、样式和事件桥接都由引擎负责，应用代码不需要写 HTML 或 CSS。

## 快速开始

### 图形启动器

在 Windows 资源管理器中双击项目根目录下的 `run-launcher.cmd`，点击「选择 JS...」选择一个 `.js` 入口，再点击「生成并打开 HTML」。入口可以是项目中的任意用户代码文件，例如 `examples/gallery.js` 或 `examples/hello.js`。启动器会把它导入的引擎和标准库一起打包进自包含的 HTML 文件，按入口文件名保存为 `dist/<入口名>.html`，然后直接用默认浏览器打开它。

这个 HTML 通过 `file://` 运行，不需要后端、端口或常驻服务。生成后即使关闭启动器，也可以直接双击 `dist/gallery.html` 或 `dist/hello.html` 查看界面。

首次构建或修改源码后重新生成，需要 Node.js 18+，并在项目目录安装一次构建依赖：

```powershell
npm install
```

也可以用终端启动图形界面：

```powershell
npm run launcher
```

### 命令行

```powershell
npm run build          # 生成 gallery 和 hello 两个 HTML
npm run gallery        # 生成并打开 dist/gallery.html
npm run hello          # 生成并打开 dist/hello.html
```

更底层的构建命令是：

```powershell
node tools/build-html.mjs examples/gallery.js --open
node tools/build-html.mjs examples/hello.js --out-dir dist --minify
node tools/build-html.mjs --help
```

如果入口文件旁有同名 `.meta.js`，构建命令会自动读取它导出的 `title`、`description`、`favicon` 和 `lang`，写入成品 HTML 的页面元信息。

生成结果是单个 HTML 文件，JavaScript 已内联在 `<script type="module">` 中，没有外部脚本、样式表或运行时依赖。Node.js 和 `esbuild` 只在生成阶段使用；打开 HTML 时只需要支持 ES Module 和 `Proxy` 的现代浏览器。

### 可选开发预览

开发时如果希望改完源码直接刷新浏览器，可以临时启动本地静态预览服务：

```powershell
npm run dev
```

它默认在 `http://127.0.0.1:4173/` 提供 `examples/gallery.js`，只用于开发预览。它不是引擎运行所必需的后端，也不会出现在生成的 HTML 中。

### 测试

```powershell
npm test
```

构建阶段使用 `esbuild` 打包源码，测试使用 Node.js 内置测试运行器。

### 版本号

项目版本号以 `package.json` 的 `version` 为唯一来源。这里暂不把版本号解释为严格的 SemVer 兼容承诺，而是把最后一位作为构建修订号：每完成一批改动，就按 `0.1.0 -> 0.1.1 -> 0.1.2` 递增。

命令行或启动器生成 HTML 时，会把当前版本写入 `<meta name="generator" content="Stump Engine 0.1.1">`，因此旧产物可以直接看出它对应的引擎版本。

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

## 用户代码示例

普通页面直接写模块级组件和普通函数：

```js
import { Box, Text, mount, viewport } from '../engine/index.js';
import { centerInX, rightOf } from '../stdlib/index.js';

const a = new Box({
  x: () => 5 + 0.1 * viewport.w(),
  y: 120,
  w: 64,
  h: 64,
  background: '#2557d6',
  radius: 8,
});

const b = new Box({
  x: () => rightOf(a, 14),
  y: () => a.y(),
  w: () => a.w(),
  h: () => a.h(),
  background: '#f59e0b',
  radius: 8,
});

const caption = new Text({
  text: 'b 始终位于 a 的右侧 14px',
  x: () => centerInX(a, caption) + 40,
  y: 204,
});

mount();
```

这里没有选择器、盒模型、局部坐标或组件树。`b.x()` 求值时读取 `a.x()`、`a.w()` 和 `viewport.w()`，运行时自动记录依赖；其中任意值改变后，下一次读取或下一次浏览器渲染都会得到新结果。

## 如何描述一个界面

写 Stump 时，不要先想“这个页面分成几个 `div`、每一层用什么 flex 或 grid”。先像向别人介绍页面那样，说清楚有哪些东西、它们各自在哪里、依赖谁、什么时候改变；再把每一句话换成组件和属性更新函数。

好的 Stump 代码读起来应当一直在回答两个问题：页面上有什么，以及它和别的组件是什么关系。每一行都应该尽量是在描述页面本身，而不是在指挥浏览器搭建 DOM。

### 先把页面说清楚

例如要描述一个顶栏，可以先这样写：

- 顶栏占满窗口宽度、高 56、白底、贴在窗口顶部；
- 标题距顶栏左边 24、在顶栏里垂直居中、加粗、字号 20；
- “朋友”距顶栏右边 24、在顶栏里垂直居中，链接到页面中的朋友区域。

把这段描述直接换成代码：

```js
import { Box, mount, viewport } from '../engine/index.js';
import { Label, LinkText } from '../stdlib/index.js';

const header = new Box({
  x: 0,
  y: 0,
  w: () => viewport.w(),
  h: 56,
  background: '#ffffff',
});

const title = new Label('Rotor', {
  fontSize: 20,
  fontWeight: 700,
})
.insideLeft(header, 24)
.centerInY(header);

const friends = new LinkText('朋友', { href: '#friends' });
friends.box.insideRight(header, 24)
.centerInY(header);

mount();
```

这里没有“顶栏容器内的局部布局规则”。标题的 `centerInY(header)` 直接读取顶栏的位置和高度，以及标题自己的实际高度；标题字号改变后，居中位置自动跟着改变。创建顶栏只是为了得到一个可引用的定位参考，而不是建立父子布局关系。

### 用关系定位

位置应当尽量写成组件之间的关系，而不是一串像素算术：

```js
card.box.x = () => rightOf(sidebar, 24);
card.box.y = () => below(header, 32);

labelInput.insideLeft(panel, 16)
.centerInY(rowInput);

output.w = () => rightEdge(panel, -1) - output.x();
```

`insideRight(panel, 16)` 表示“在 `panel` 内部距右边缘 16”，`centerInY(row)` 表示“在 `row` 里垂直居中”。宽度由左右边缘共同决定时，直接让宽度依赖这两个边缘，不要从父面板宽度里重复减边框、间距和分隔条。

面板高度需要由内部内容决定时，也让高度表达边缘关系，例如依赖最后一个组件的底部减去面板顶部。不要重新累加一遍已经用 `below()` 摆放过的间距。只有当公式确实引用自身、但公共偏移可以在代数上消掉时，才需要使用 `fixedPoint()` 明确标出这种循环。

### 用公式表达状态

事件处理器只负责改变状态，不负责逐个修改颜色、文字和位置。例如点击“解析”按钮时，只把状态中的当前页签设为 `'inspect'`；面板是否显示、按钮是否选中，由读取当前页签的更新函数自动推出。

共享状态可以放在一个不参与显示的普通组件对象里，让它的字段成为可追踪的属性，例如项目示例中的 `stateApp`；只读数据也可以留在普通 JavaScript 变量中。关键是界面属性只描述“状态是什么时页面是什么样”，不要在事件里重复一遍界面的推导过程。

更新函数需要指向正在求值的那个组件自身时，使用第一个参数 `self`：

```js
badge.x = (self) => centerInX(card, self);
```

直接写 `badge` 会始终指向那个特定的变量；写 `self` 则在组件被复制后指向副本自己。

### 条件和样式成组写

普通状态和窄屏状态只差几个属性时，用一份 `Style` 描述那套差异，而不是每条属性各写一个三元表达式：

```js
setStyleWhen(
  title,
  isViewportNarrow,
  new Style({ x: () => centerInX(header, title), fontSize: 32 }),
  new Style({ x: 24, fontSize: 48 }),
);
```

多个组件需要一起切换时，把目标写成数组。共享的样式集合放进 `Style` 类或其派生类；整组需要一起显示、隐藏时用 `Group + setVisibleWhen`。`Style` 描述一组属性，`Group` 描述一组组件的集体显隐，两者都不是用来承载布局的容器。

### 复用按需要出现

页面本身通常只需要模块级组件、变量和普通函数，不必先包成类。

只有确实会重复创建、并且内部包含多个组件的界面单元，才封装成普通 JavaScript 类，例如标准库的 `Button` 或用户自定义的 `ProjectCard`。只重复计算一个值时写普通函数；只重复一组外观时写 `Style`；只需要一起显隐或批量改样式时用 `Group` 或数组。

不要为了模仿 DOM 的父子结构预先创建空容器。只有真正显示背景、边框、文字，或者本身需要充当定位参考的组件才值得存在。

### 按阅读页面的方式组织代码

- 同一个组件的创建、定位和样式尽量放在一起；不同组件之间留一个空行，让代码按页面结构阅读，而不是按调用顺序阅读。
- 对象创建顺序不决定布局顺序，只决定当前位置能否引用到它。可以先写顶栏、主面板这类定位参考，再写依赖它们的内部组件。
- 链式调用用于连续描述同一个组件的定位关系，例如 `.insideLeft(header, 24).centerInY(header)`；无关的配置仍放在创建选项或独立赋值里。
- 变量和组件名先说明“它是什么”，再补充修饰词，例如 `boxHeader`、`labelTitle`、`buttonCopyOutput`；普通函数以动词开头，例如 `getPageWidth`、`setVisibleWhen`、`createTabButton`，判断函数使用 `is` 开头。

### 避免硬翻译原生写法

把原生页面翻译成 Stump 时，下面这些写法通常说明还在描述浏览器，而不是描述页面：

| 硬翻译写法 | 更直接的页面描述 |
| --- | --- |
| 先创建透明定位壳，再把真实面板放进去 | 直接让真实面板作为 `insideLeft()`、`below()`、`centerInY()` 的参考对象 |
| `y: () => head.y() + (head.h() - label.h()) / 2` 模拟居中 | `label.centerInY(head)` |
| 从父面板宽度里再次减边框、间距和分隔条来算子组件宽度 | `w: () => rightEdge(panel, -1) - output.x()`，让宽度来自实际左右边缘 |
| 每条属性分别写普通状态和窄屏状态的三元表达式 | `setStyleWhen(target, condition, styleNarrow, styleNormal)` 一次切换整份差异样式 |
| 为了维持布局而复制 DOM 的父子容器 | 只保留真正显示的组件和定位参考；只需要一起显隐时用 `Group` |

写完后可以检查一遍：一行代码能否直接用页面语言读出来；修改一个间距、宽度或状态时，是否只需要改一处关系描述。如果某段代码主要在补偿浏览器边框、层叠或父子流式布局，它通常还可以继续改写成更直接的 Stump 关系。

## 核心模型

### 属性是更新函数

```js
a.w = 64;                           // 存储为恒返回 64 的更新函数
a.x = () => 5 + 0.1 * viewport.w(); // 更新函数
a.y = (self) => self.x() + self.w(); // 第一个参数是当前组件

typeof a.x;                         // 'function'
a.x();                              // 当前数值

b.x = () => rightOf(a, 14);         // 使用时调用 a.x() 和 a.w()
```

更新函数求值时，引擎会把正在计算的组件作为第一个参数传入。写成 `(self) => ...` 表示使用当前组件自己的属性；直接写 `a` 则始终使用那个特定的 `a`。事件处理器不接收这个参数，它们保存的是原始回调。

重复读取同一个未改变的属性，返回同一个稳定的更新函数对象。替换属性会生成新的更新函数；无效化完成后，下一次调用得到新结果。

公式是惰性求值并按运行时 revision 缓存。依赖在每次求值时动态收集，所以条件分支改变依赖后不需要手动清理。依赖环会抛出带路径的 `FormulaError`。

公式必须保持纯净：求值过程中不能增删改组件属性。事件处理器使用 `onClick`、`onPointerEnter` 等属性；它们保存原始函数，不当作更新函数求值：

```js
button.box.onClick = (event) => {
  console.log(event);
};

button.box.onClick; // 就是刚才传入的原始回调
```

### 可自洽的固定点循环

有些布局公式在代数上会消掉一个公共偏移，但从直接调用路径看仍然经过自身。例如组件逐个向下摆放，同时整组内容在页面中垂直居中，总高度写成“最后一个的底边减第一个的顶边”时，高度会影响起点，起点又会影响这两个全局边缘。

`fixedPoint(initial, recipe)` 明确标出这种公式，让运行时用初值暂时回答对自身的调用，再检查算出的结果能否解释自己：

```js
const contentHeight = fixedPoint(
  0,
  () => bottomEdge(last) - topEdge(first),
);

first.y = () => centerOffset(viewport.h(), contentHeight());
last.y = () => below(first, 24);
```

第一次试算先用 `0` 代替 `contentHeight()`，得到实际内容高度；随后把该高度代回去再算一次。两次一致就采用这个结果，否则有限次迭代仍不稳定会抛出 `FormulaError`。`initial` 可以是有限数值，也可以是每次求值时调用的零参数函数；试算期间不能修改组件属性。

只有被 `fixedPoint()` 包住的公式会这样处理，普通依赖环仍会抛出 `Dependency cycle`。试算得到的临时组件值不会写入当前 revision 的属性缓存，所以不会把居中前的暂定位置留给最终渲染。

组件对象字段同样直接读取：

```js
const child = new Box({ x: 12 });
const parent = new Box();

parent.child = child;

parent.child === child;  // true
parent.child.x();        // 12
```

这条规则只识别组件对象。数组、普通对象等 JavaScript 值仍然遵守“属性是更新函数”的一般规则；需要共享或修改的普通数据，优先直接放在 JavaScript 变量或闭包里，不必塞进组件属性。

### 全局坐标

每个可渲染组件都有全局的 `x`、`y`、`w`、`h`。引擎不为组件强加父子几何关系，也不会根据字段引用推断坐标关系。

```js
const origin = new Box({
  x: 40,
  y: 80,
  w: 240,
  h: 120,
});

const title = new Text({
  text: 'Card',
  x: () => origin.x() + 16,
  y: () => origin.y() + 14,
});

origin.x = 100; // title.x() 自动得到 116
```

像 `origin` 这样的定位组件可以由页面直接创建，也可以由某个用户类实例持有。没有隐藏的坐标系或父节点自动移动规则。

### 单一组件与组合对象

单一组件类型可以继承基础组件，例如标准库的 `Label extends Text`、`Panel extends Box`、`InputText extends Input`。

由多个组件组合成的控件应当是普通 JavaScript 类，不继承 `Component`。标准库的 `Button`、`Badge`、`LinkText`、`LinkButton` 都直接暴露主组件 `.box` 和文字组件 `.label`：

```js
const openProject = new LinkButton({
  text: '打开项目',
  href: 'https://example.com/',
  x: 80,
  y: 120,
});

openProject.box.x() === 80;
openProject.box.x = 120;
openProject.box.href = 'https://example.org/';
openProject.label.text = '打开新项目';
openProject.box.onClick = () => console.log('clicked');
```

`Button` 的主要状态在 `.box` 上，文字内容与文字排版在 `.label` 上。文字的居中位置、按钮尺寸和文字颜色由更新函数自动跟随：

```js
const button = new Button({
  text: '继续',
  variant: 'primary',
});

button.box.variant = 'danger';
button.box.disabled = true;
button.label.text = '暂不可用';

button.destroy(); // 同时销毁 box 和 label
```

`Button.box` 是原生 `<button>` 组件。未加入表单时它是普通按钮；作为表单的提交按钮时，浏览器会把它当作原生提交按钮处理。

如果用户自己写组合类，也采用同样方式：

```js
class Card {
  constructor() {
    const box = new Box({ w: 240, h: 120 });
    const title = new Label({ text: 'Card' });

    title.x = () => box.x() + 16;
    title.y = () => box.y() + 14;

    this.box = box;
    this.title = title;
  }

  destroy() {
    this.box.destroy();
    this.title.destroy();
  }
}
```

页面本身通常不需要类。需要闭包状态、函数和组件数组时，直接使用模块变量、局部变量和普通函数即可，`examples/gallery.js` 采用这种方式。

### 默认值、`Component` 与 `create()`

引擎导出的全局 `setDefaults()` 会为之后新建的所有组件提供默认属性，包括标准库组合控件内部的组件：

```js
import { setDefaults } from '../engine/index.js';

setDefaults({
  fontFamily: '"Segoe UI", "Microsoft YaHei", sans-serif',
  lineHeight: 1.6,
  radius: 0,
});
```

它只影响调用之后创建的组件，不修改已经存在的组件。再次调用会替换整张全局默认表，调用 `setDefaults({})` 可以清空。属性优先级从低到高是：组件类型默认、全局默认、当前对象通过 `this.setDefaults()` 设置的默认、本次创建时显式传入的选项。

`Component` 仍是基础组件和自定义单一组件的基类。它提供生命周期与复制方法，也提供 `create()`、`setDefaults()`、`own()` 和 `listen()`，但这些工具不会改变全局坐标或渲染关系。

当某个单一组件类型确实需要拥有若干组件成员时，可以在其构造器里使用 `create()`：

```js
class Swatch extends Component {
  constructor() {
    super();
    this.tile = this.create(Box, { w: 40, h: 40 });
    this.caption = this.create(Label, { text: '蓝色' });
    this.caption.y = () => below(this.tile, 6);
  }
}
```

`this.tile` 和 `this.caption` 是直接存在的组件对象；`this.caption.y()` 才是数值。`create()` 把成员登记给当前组件，`destroy()` 时递归销毁这些成员。`Box`、`Text`、`Input` 和标准库控件都接受初始选项对象。

实例方法 `this.setDefaults()` 只影响此后由当前对象直接 `create()` 创建的组件。本次创建调用里显式写出的属性优先；没写或值为 `undefined` 的属性才使用默认表，并且实例默认会覆盖全局默认。它不影响已经存在的组件，不会传给子对象内部创建的其他组件，也不会用于无参工厂、复制方法或普通 `new`：

```js
this.setDefaults({
  fontFamily: '"Segoe UI", "Microsoft YaHei", sans-serif',
  lineHeight: 1.6,
});

this.title = this.create(Text, { text: '标题', fontSize: 24 });
this.subtitle = this.create(Text, { text: '说明', color: '#637083' });
```

`own(child)` 只显式接管已有组件的生命周期。`listen(type, handler)` 只增加事件订阅，不建立几何关系。

`applyDefaults(component, typeDefaults, options)` 供组件类型作者按同一优先级初始化属性；`hasDefault(key)` 用于判断某个属性是否已被全局默认接管。

### 样式类与 `setStyle()`

`Style` 是可复用的普通 JavaScript 类，不继承 `Component`，不会注册到运行时，也没有位置和渲染节点。样式实例保存普通属性值或属性更新函数，再通过 `setStyle(target, style)` 显式套用到具体组件；`target` 也可以是一组组件或样式实例。可以通过 `setStyle(derivedStyle, baseStyle)` 从一个样式实例复制出另一个样式实例：

```js
import { Style, setStyle } from '../engine/index.js';

class PrimaryButtonStyle extends Style {
  background = function () {
    if (this.disabled()) return '#8fcfff';
    if (this.hovered()) return '#1080d0';
    return '#30a0ff';
  };

  color = () => '#ffffff';
  borderWidth = 0;
  radius = 0;
}

const primaryButtonStyle = new PrimaryButtonStyle();
setStyle(button.box, primaryButtonStyle);
setStyle([confirmButton.box, cancelButton.box], primaryButtonStyle);

const compactButtonStyle = new Style({ radius: 2, padding: 6 });
setStyle(compactButtonStyle, primaryButtonStyle);
setStyle(button.box, compactButtonStyle);
```

普通函数被套用后，求值时仍以目标组件为 `this`，因此可以读取 `this.hovered()`、`this.disabled()` 等组件属性并保持响应；箭头函数则保留样式实例的词法作用域，适合读取实例中的配置。`new Style({ color: () => '#666666' })` 也可以直接创建不带子类的样式实例。

`setStyle()` 只覆盖来源样式声明且值不为 `undefined` 的可枚举属性。目标是组件时修改组件属性；目标也是 `Style` 实例时，把这些属性写成目标样式自己的可枚举属性，未声明的属性保持原值。属性值（包括更新函数）按引用浅复制，不复制样式实例本身，每个组件仍然独立求值。传单个目标时返回该目标，传数组时原样返回该数组。数组只接受一层，每个元素都必须是组件或 `Style`，不会自动穿透组合类或展开嵌套数组。多个样式依次应用时，后应用的属性覆盖先应用的属性。

事件属性以及 `destroy`、`copy` 等组件方法不能作为样式属性；无论是套用到组件还是复制到另一个样式，都会先检查整组目标和全部属性，因此校验失败不会产生部分修改。把样式复制到另一个样式不会重新套用已经使用原样式的组件，需要再对目标组件调用 `setStyle()`。样式实例本身不是响应式对象，修改它的普通字段不会自动刷新已经套用的组件；动态规则应写在属性更新函数中，或重新套用另一份样式。

标准库中的 `Button`、`Badge` 等组合控件不是单个组件，需要把样式套用到实际组件成员，例如主背景通常属于 `button.box`。

### 条件样式与 `setStyleWhen()`

`setStyleWhen(target, condition, style, styleNormal?)` 在同一个调用里描述普通样式和条件下的覆盖样式。`condition` 是普通更新函数，`style` 和可选的 `styleNormal` 都是 `Style` 实例，目标可以是组件、另一个 `Style`，或由它们组成的一层数组：

```js
import { Style, setStyleWhen } from '../engine/index.js';
import { isViewportNarrow } from '../stdlib/index.js';

const styleTitleNarrow = new Style({ fontSize: 32 });

// 普通状态已经设好，只在窄屏时覆盖 title 的属性。
setStyleWhen(title, isViewportNarrow, styleTitleNarrow);
setStyleWhen([title, subtitle], isViewportNarrow, styleHeadingNarrow);
```

省略第四个参数时，`styleNormal` 是空的 `Style`，不会改动目标已有的普通状态。条件为真时采用 `style` 里声明的属性；条件为假时回到调用前的原属性更新函数。`style` 里没有声明的属性完全不动。

标准库提供不可修改的基础样式 `styleVisible` 和 `styleHidden`。需要根据状态整组显示或隐藏时，可以直接把它们传给 `setStyleWhen()`：

```js
import { setStyleWhen } from '../engine/index.js';
import { styleHidden, styleVisible } from '../stdlib/index.js';

setStyleWhen(
  [accountRow, passwordRow, submitButton.box],
  isLoginState,
  styleVisible,
  styleHidden,
);
```

需要一次写完普通状态和条件下的状态时，传入第四个参数：

```js
setStyleWhen(
  title,
  isViewportNarrow,
  styleTitleNarrow,
  styleTitleWide,
);
```

这严格等价于先执行 `setStyle(title, styleTitleWide)`，再执行 `setStyleWhen(title, isViewportNarrow, styleTitleNarrow)`。条件为假时采用 `styleTitleWide`；条件为真时采用 `styleTitleNarrow`，其中没有声明的属性回落到 `styleTitleWide` 或调用前已有的值。条件由调用方显式给出；标准库的 `isViewportNarrow` 只是 `() => viewport.w() <= 640` 的普通辅助函数，并不藏在 `setStyleWhen()` 内部。

条件和样式中的普通函数求值时都以当前目标组件为 `this`，所以批量套用时每个组件读取自己的属性。每个目标也会分别保存被条件覆盖前的属性；条件变化后下一次读取或渲染会得到新结果。样式键同样不能是事件属性或组件保留方法，并且所有输入会在修改目标之前完成校验。

### 组合容器与整组显隐

`Group` 是标准库提供的普通类，不是组件，也没有坐标或尺寸。用户组合类仍在构造末尾创建 `this.group = new Group(this)`；创建时它会自动扫描这个对象里的直属组件，以及已经带有 `.group` 的嵌套组合：

```js
import { Box } from '../engine/index.js';
import { Group, setVisibleWhen } from '../stdlib/index.js';

class LoginPanel {
  constructor() {
    this.account = new Box();
    this.password = new Box();
    this.submit = new Box();
    this.group = new Group(this);
  }
}

const mode = new Box({ isLogin: true });
const login = new LoginPanel();

setVisibleWhen(login.group, () => mode.isLogin());
```

`setVisibleWhen(group, condition)` 只叠加上一层组合显隐条件，不会改写组件自己的 `visible` 公式。组件自身的 `visible` 返回 `false`，或它所属的任意组合当前不可见时，它的 `visible` 都返回 `false`；组合重新可见后，组件恢复原来的公式结果。父组合、子组合和共享同一个组件的多个独立组合按“全部可见才可见”叠加。

组在构造后新增成员时，可以调用 `group.add(...members)`；直接把新成员赋到对象属性上再调用 `group.refresh()` 重新扫描也可以。`add()` 接收组件、组合或包含它们的数组和普通对象，重复成员会去重。`setStackX()`、`setStackY()` 的返回值也属于组合成员，隐藏组合时它和布局成员的可见性会一起变化。

`Button`、`Field`、`Badge`、`LinkText`、`LinkButton` 已经自带自己的 `.group`。`copyComposite()` 和这些控件的 `.copy()` 会为副本重建独立的组合关系，复制后的显隐条件不会互相牵连。

### 表单归属与提交

`Form` 是引擎提供的普通 JavaScript 对象，不是组件。它不占位置、不建立组件树，也不管理控件的创建与销毁。你可以先创建输入框和按钮，之后再决定哪些控件属于同一个表单：

```js
import { Form, mount } from '../engine/index.js';
import { Button, InputText } from '../stdlib/index.js';

const account = new InputText({
  name: 'user_id',
  autocomplete: 'username',
});

const password = new InputText({
  inputType: 'password',
  name: 'user_password',
  autocomplete: 'current-password',
});

const loginButton = new Button({ text: '登录' });

const login = new Form();
login.add(account, password);
login.submitButton(loginButton);

loginButton.box.onClick = async () => {
  // 在这里读取 account.value()、password.value() 并发送登录请求。
};

mount();
```

`Input` 的 `name`、`autocomplete`、`disabled`、`readOnly` 都是普通的组件属性，也都可以用更新函数赋值。它们会写入原生 `<input>`，让浏览器获得可识别的字段名、自动填充提示和禁用状态。`autocomplete` 默认为 `'off'`，需要自动填充时应明确写 `'username'`、`'current-password'` 或 `'new-password'` 等标准值。

`form.add(...inputs)` 可以一次加入或多个输入框，也可以传入数组；重复添加会去重。一个输入框同时只属于一个表单，把它加入另一个表单会自动从旧表单转出。`form.submitButton(button)` 接受标准库的 `Button` 对象或其 `.box` 组件，传 `null` 可取消提交按钮。`form.remove(...controls)` 只解除指定归属，`form.clear()` 解除该表单的全部归属，`form.destroy()` 连同隐藏的原生 `<form>` 一起移除；这些操作都不会销毁输入框或按钮。

浏览器并不要求控件在 DOM 中包在 `<form>` 里面。引擎会在根节点内维护隐藏的原生 `<form>`，并用原生 `form` 属性关联这些彼此独立的组件节点。输入框获得焦点时按回车，会走浏览器自己的隐式提交规则，只触发一次提交按钮的 `click`，最终仍进入你在 `button.box.onClick` 写下的函数。引擎只拦截原生整页提交以避免刷新页面，不提供 `Form#onSubmit`，请求、校验、存储和跳转仍由用户代码决定。

### 文字与浏览器自动换行

`Text` 和 `Label` 默认使用浏览器原生换行，保留文本里的 `\n`，并在长单词无法放入当前宽度时允许断开。直接给 `w` 是固定宽度；给 `maxWidth` 表示文字原本更窄时保持自然宽度，超过上限后才收窄并换行：

```js
const description = new Label({
  text: '可以在固定宽度内自动换行的说明文字',
  maxWidth: () => card.w() - cardPadding() * 2,
  x: () => card.x() + cardPadding(),
  y: () => below(title, 8),
});

const next = new Label({
  text: '跟随说明文字的实际高度',
  x: () => description.x(),
  y: () => below(description, 8),
});
```

浏览器端使用真实 DOM 排版读取折行后的尺寸，因此 `below(description, 8)` 读取 `description.h()` 时能得到当前自动换行高度。`whiteSpace: 'pre'` 可以关闭自动换行，`overflowWrap` 可以覆盖长单词的断开方式。没有 DOM 的 Node 环境使用近似字宽估算，只用于运行时和布局逻辑测试。

### 原生 DOM 组件

`Native` 是由 Stump 定位、内部交给浏览器或第三方代码管理的叶组件。`tagName` 决定引擎用 `document.createElement()` 创建的节点，默认是 `'div'`。引擎只设置 `x`、`y`、`w`、`h`、显隐等公共外框属性，不接管节点内部：

```js
const chartBox = new Native({
  tagName: 'canvas',

  onMount(element) {
    const context = element.getContext('2d');
    const resizeObserver = new ResizeObserver(() => {
      // 读取当前尺寸并重绘
    });

    resizeObserver.observe(element);
    return () => resizeObserver.disconnect();
  },
});

chartBox.x = 24;
chartBox.y = 80;
chartBox.w = () => viewport.w() - 48;
chartBox.h = 320;
chartBox.onClick = (event) => {
  console.log(event);
};
```

`onMount(element)` 是直接保存的原始回调，在节点创建、挂载并应用外框属性后调用一次，`this` 指向该组件。它可以返回一个同步清理函数；组件被销毁、标签改变或页面卸载时，引擎先执行清理，再移除节点。现有的 `onClick`、`onPointerEnter`、`onKeyDown` 等原生事件桥接同样适用于 `Native`。

`tagName` 仍是普通组件属性。它当前的求值结果改变时，旧节点会被清理并移除，引擎随后创建新标签并重新调用 `onMount`。第一版只创建 HTML 命名空间下的新节点：不接管页面已有的 DOM 节点，也不会把任意 DOM 属性自动映射成响应式 Stump 属性；这些内容由 `onMount` 中的原生代码自行管理。节点里的子 DOM 对 Stump 不可见，因此它仍是一个不透明的叶组件，不算 Stump 的容器。

### 标准库

标准库位于 `stdlib/index.js`。

布局函数：`xMid`、`yMid`、`centerInX`、`centerInY`、`rightOf`、`below`、`leftOf`、`above`、`insideLeft`、`insideRight`、`insideTop`、`insideBottom`、`topEdge`、`bottomEdge`、`leftEdge`、`rightEdge`、`span`、`clamp`、`centerOffset`、`fitWidth`、`getLineHeight`、`setStackX`、`setStackY`，以及返回 `viewport.w() <= 640` 的条件函数 `isViewportNarrow`。基础样式 `styleVisible` 和 `styleHidden` 分别只声明 `visible: true` 和 `visible: false`。它们读取组件时使用 `component.x()`、`component.w()` 等当前值：

```js
b.x = () => rightOf(a, 14);
c.x = () => leftOf(a, c, 8);
d.y = () => below(c, 12);
```

标准库也会把同一组定位能力安装为组件方法。每个方法修改当前组件的对应属性后返回当前组件，所以可以继续链式调用；连续定位同一坐标时，后一次调用覆盖前一次：

```js
const title = new Label('Rotor', {
  fontSize: 48,
})
  .below(eyebrow, 12)
  .setStyleWhen(isViewportNarrow, new Style({
    fontSize: 36,
  }));
```

定位方法有 `below(reference, gap?)`、`above(reference, gap?)`、`leftOf(reference, gap?)`、`rightOf(reference, gap?)`、`insideLeft(reference, padding?)`、`insideRight(reference, padding?)`、`insideTop(reference, padding?)`、`insideBottom(reference, padding?)`、`centerInX(reference)` 和 `centerInY(reference)`。`gap` 与 `padding` 可以是数值或读取当前值的更新函数，例如 `.below(anchor, getSectionPadding)`。这些方法仍然只是给普通属性写入更新函数，不创建游标、容器或组件树，也没有“上一个组件”。`setStyle(style)` 和 `setStyleWhen(condition, style, styleNormal?)` 是组件自身的样式方法，不依赖标准库。

`setStackX(items, options?)` 和 `setStackY(items, options?)` 给一组组件写入普通的位置更新函数，并返回一个只描述这组组件整体几何的 `Style`。它不创建容器、游标或组件树；返回值的 `x()`、`y()`、`w()`、`h()` 可以继续作为外层布局的起点或成员：

```js
const actions = setStackX([save, cancel], {
  x: () => card.x() + cardPadding(),
  y: () => below(description, 12),
  gap: 8,
  align: 'center',
});

const footer = setStackY([status, actions], {
  x: () => actions.x(),
  y: 0,
  gap: 6,
});
```

`x`、`y` 指定起点；`gap` 指定成员间距，`gaps` 可以按相邻可见成员逐个覆盖；`align` 控制交叉轴上的 `'start'`、`'center'` 或 `'end'` 对齐。它们都可以是从当前状态读取数值的更新函数。`visible() === false` 的成员会被跳过，不贡献尺寸、位置和间距。

传入 `frame` 时，布局以这个普通组件作为外框：成员从框内按 `padding` 缩进，`frame.w()` 和 `frame.h()` 根据内容与四周 `padding` 计算：

```js
const toolbar = new Panel();

const buttons = setStackX([save, cancel], {
  frame: toolbar,
  padding: {
    horizontal: 16,
    vertical: 10,
  },
  gap: 8,
});
```

`padding` 也可以是一个数值或返回数值的更新函数。它目前配合 `frame` 使用。`frame` 只是参与几何计算的普通组件，不拥有 `items`。

四个边函数读取组件当前边缘，并接受一个有符号偏移：

```js
topEdge(header, 12);      // header.y() + 12
bottomEdge(footer, -12);  // footer.y() + footer.h() - 12
leftEdge(card, 16);       // card.x() + 16
rightEdge(card, -16);     // card.x() + card.w() - 16
```

把两个边更新函数交给 `span(start, end)`，可以得到一个宽度或高度更新函数。它返回 `end() - start()`，两条边交叉时归零：

```js
const top = () => topEdge(header, 12);
const bottom = () => bottomEdge(footer, -12);

const panel = new Box({
  y: top,
  h: span(top, bottom),
});
```

当 `header`、`footer` 或它们依赖的视口、文字尺寸变化时，`panel.y()` 和 `panel.h()` 会一起重新计算。`h` 或 `w` 设为 `span()` 后就是确切尺寸，不再跟随组件自身内容的自然高度或宽度；普通背景容器最适合这种双边锚定。

控件：

- `Label`、`Panel`、`InputText`：分别继承 `Text`、`Box`、`Input` 的单一组件。
- `Field`：普通组合类，`.box`（也写作 `.input`）是输入框，`.label` 是标签；标签决定整体顶部位置，输入框默认位于标签下方 8px，`.group` 管理整组显隐。
- `Badge`：普通组合类，持有 `.box`、`.label` 和 `.group`。
- `Button`：普通组合类，`.box` 是原生 `<button>` 组件并保存事件和交互状态，`.label` 保存文字，`.group` 管理整组显隐。
- `LinkText`：普通组合类，`.box` 是原生 `Link`，`.label` 是文字，`.group` 管理整组显隐。
- `LinkButton`：普通组合类，`.box` 是原生 `Link` 并提供按钮式外观，`.label` 是文字，`.group` 管理整组显隐。
- `theme`：标准库控件使用的默认字体和颜色表。

`copyComposite(source, factory?)` 复制由多个独立组件组成的普通对象。`Field`、`Badge`、`Button`、`StyleButton`、`LinkText`、`LinkButton` 也各自提供 `.copy(factory?)`；默认工厂会重新执行对应构造函数，因此构造函数里建立的监听会随副本重新建立。

`Field` 的构造选项除了 `label` 和 `labelGap` 外都交给输入框，例如：

```js
const account = new Field('账号', {
  y: 120,
  x: 40,
  name: 'user_id',
  autocomplete: 'username',
  placeholder: '请输入账号',
});
```

`Field` 和 `Badge`、`Button`、`LinkText`、`LinkButton` 的文字成员默认跟随主组件的 `visible`。隐藏输入框或按钮的 `.box` 时，对应标签也会一起隐藏；仍可单独替换 `.label.visible` 来覆盖这条默认规则。

### 页面滚动、链接与锚点

默认挂载保持固定视口；需要长页面时显式启用页面层滚动。组件的 `x()`、`y()` 始终表示当前窗口坐标，用户代码不需要选择 `fixed`、`sticky` 或 `absolute`。位置公式不读取 `viewport.scrollY()` 的组件自然固定在窗口里，读取它的组件随滚动移动：

```js
const projectsLink = new Link({
  x: 16,
  y: 16,
  w: 96,
  h: 36,
  href: '#projects',
  ariaLabel: '跳到项目',
});

const projects = new Box({
  x: 0,
  y: () => 800 - viewport.scrollY(),
  w: () => viewport.w(),
  h: 600,
  anchorId: 'projects',
  background: 'transparent',
});

const mounted = mount({ scroll: true });
mounted.scrollTo('projects', { behavior: 'auto' });
```

`anchorId` 会渲染为 DOM `id`，普通 `href="#projects"` 链接可以直接触发根容器滚动。带哈希打开页面时，引擎也会在挂载后自动定位到对应锚点。`mounted.scrollTo()` 接受数字、`'#id'`、`'id'` 或组件对象；`behavior` 默认是 `'smooth'`，传 `'auto'` 可立即定位。渲染器仍使用浏览器原生滚动容器、滚动条和惯性；它只把依赖 `viewport.scrollY()` 的组件记为滚动帧更新对象，并在 `scrollY = 0` 的布局状态计算页面高度。

## 复制组件

这些复制都会产生新身份，销毁副本不会影响源组件。

| 方法 | 复制结果 | 公式与状态 | 适合的场景 |
| --- | --- | --- | --- |
| `source.copy(factory?)` | 重新执行构造函数或工厂，再复制当前状态 | 新实例已有的公式继续生效；其余更新函数原样复制 | 复制一个完整控件或自定义组件 |
| `copyComposite(source, factory?)` | 重新创建或复制组合对象及其成员组件 | 组合内部的组件引用按共享映射改接到新副本 | 复制普通组合类或多个平级组件 |
| `source.copyMirror()` | 新建轻量组件，属性逐个读取源组件 | 已有属性固定跟随源，未复制属性不出现 | 模板母版、别名、只读投影 |
| `source.copySnapshot()` | 求值后深拷贝组件图 | 全部固化为普通值，不再响应源 | 保存某一刻的界面或历史快照 |

组件实例使用 `.copy()`；由多个独立组件组成的普通对象使用标准库的 `copyComposite()`，它转调引擎公开的 `copyObject()`。`copyMirror()` 和 `copySnapshot()` 是组件的另外两种复制方式。

### `copy(factory?)`

`copy()` 默认调用源组件的构造函数，再递归匹配两边已经创建的成员。构造函数里写下的公式、嵌套组件和 `listen()` 订阅会在副本中重新建立。

```js
class Card extends Component {
  constructor(title) {
    super();
    this.title = title;
    this.label = this.create(Text, {
      text: () => this.title(),
    });
  }
}

const source = new Card('A');
source.title = 'B';

const namedCopy = source.copy(() => new Card(source.title()));
```

`copy()` 会复制当前普通值、更新函数、事件属性、数组和普通对象中的内容，并保持循环引用与共享引用的结构。已有嵌套组件按成员匹配到新实例，源组件额外加入、构造函数没有重新创建的组件则用快照补入。

如果目标构造函数或工厂为同名属性重建了公式，副本保留重新建立的公式。其余更新函数原样复制，因此写法和复制结果直接对应：

```js
const a = new Box();
a.x = 10;
a.y = () => a.x() * 2;             // 明确使用原来的 a
a.z = (self) => self.x() * 3;      // 使用当前组件

const b = a.copy();
a.x = 20;
b.x = 30;

a.y(); // 40
b.y(); // 40，仍使用 a.x
a.z(); // 60
b.z(); // 90，使用 b.x
```

`b.y()` 仍然依赖 `a.x`，因为函数里直接写出的 `a` 就是那个特定的源组件。`b.z()` 则以 `b` 作为 `self`，原件和副本各算各的。需要访问某个固定外部组件时直接写它，需要跟随当前副本时使用第一个参数。

构造函数中的闭包仍然可以使用工厂重建：

```js
const b = a.copy(() => {
  const copy = new Box();
  copy.x = 10;
  copy.y = () => copy.x() * 2;
  return copy;
});
```

### `copyComposite(source, factory?)`

由多个独立组件组合成的类通常是普通 JavaScript 类，不继承 `Component`，因此也没有从组件原型继承的 `.copy()`。用 `copyComposite()` 复制整个对象，或给组合类添加调用它的 `.copy()` 方法：

```js
class Switch {
  constructor() {
    const box = new Box();
    const label = new Label('关闭');
    box.label = label;
    label.box = box;
    label.x = (self) => centerInX(self.box, self);

    this.box = box;
    this.label = label;
  }

  copy(factory) {
    return copyComposite(this, factory ?? (() => new Switch()));
  }
}

const source = new Switch();
const copy = source.copy();
```

复制期间引擎维护一张本次复制共享的“旧组件 → 新组件”映射。组合对象的成员属性、数组和普通对象中的内部引用都按这张映射改接，所以 `copy.box.label === copy.label`。组合对象以外的引用不会跟着改变：

```js
const anchor = new Box({ x: 40 });
source.box.anchor = anchor;

const copy = copyComposite(source);
copy.box.anchor === anchor; // 仍指向外部组件
```

组件公式要随当前副本取值时，通过成员引用和第一个参数 `self` 来写：

```js
box.label = label;
label.box = box;
label.x = (self) => centerInX(self.box, self);
```

直接写在闭包里的 `box` 或 `source.box` 是固定引用，复制后仍指向原对象；`self.box` 才会在新副本上取到已改接的成员。`StyleButton` 的 `.box`、`.label` 是普通 `Style` 实例，同样会作为组合对象的一部分被复制。

### `copyMirror()`

`copyMirror()` 固定复制当时的属性集合，每个普通属性实时读取源组件的对应属性。它不复制 `create()` / `own()` 归属关系或 `listen()` 订阅。

```js
const mirror = a.copyMirror();
a.x = 40;
mirror.x(); // 40

mirror.x = 7; // 只断开 mirror.x 的跟随
a.x = 50;
mirror.x(); // 7
mirror.y(); // 仍然跟随 a.y
```

组件成员和事件属性也保持同一取值语义：组件成员直接返回对象，事件直接返回原始回调。

如果某个公式依赖组件自身字段，可用 `formula(recipe)` 声明配方，再在镜像后恢复到当前实例：

```js
class CounterBox extends Box {
  constructor() {
    super();
    this.base = 10;
    this.total = formula((self) => self.base() * 2);
    this.tone = 'slate';
  }
}

const source = new CounterBox();
const copy = source.copyMirror();

copy.base = 25;
copy.total(); // 仍读取 source.total，得到 20

copy.restoreFormulas('total');
copy.total(); // 现在是 copy 自己的公式，得到 50

source.tone = 'blue';
copy.tone(); // 'blue'
```

不传属性名时，`restoreFormulas()` 会恢复所有仍处于镜像状态、且源公式带配方的属性；也可以传 `'w', 'h'` 只恢复指定属性。未用 `formula()` 声明的普通闭包不会被猜测改写，显式恢复这类属性会报错。基础 `Text` 的 `w` 和 `h` 已经用 `formula()` 声明，因此可以直接恢复。

### `copySnapshot()`

`copySnapshot()` 不执行构造函数。它逐个求值源属性，把结果固化为普通值，并递归深拷贝组件、数组和普通对象；循环引用与共享引用会在副本内部保留。事件属性中的函数保持原引用。

```js
const snapshot = a.copySnapshot();
a.x = 100;
snapshot.x(); // 仍是复制时的旧值

snapshot.x = 12;
snapshot.x(); // 12，不影响 a
```

快照中的嵌套组件也是独立新对象；`listen()` 订阅不会复制，需要重新建立时使用 `copy()`。

## 公开 API

`engine/index.js` 导出：

- `Component`：组件基类，提供 `create()`、`setDefaults()`、`own()`、`listen()`、`setStyle()`、`setStyleWhen()`、`destroy()`、`copy()`、`copyMirror()`、`copySnapshot()` 和 `restoreFormulas()`。
- `installComponentMethods(methods)`：把一组方法安装到 `Component.prototype` 并把方法名列为保留属性；标准库用它安装定位方法，校验失败时不会产生部分安装。
- `Style`：保存可复用属性更新函数的普通类，不是组件，不参与渲染或生命周期。
- `setStyle(target, style)`：把样式实例声明的属性套用到组件、其他样式实例或它们的一层数组，原样返回 `target`。
- `setStyleWhen(target, condition, style, styleNormal?)`：对一个目标或一层目标数组先应用可选的普通样式，再在条件为真时用 `style` 覆盖各自属性；省略 `styleNormal` 时只叠加条件覆盖，原样返回 `target`。
- `setDefaults(properties)`：设置之后新建组件使用的全局默认表；`setDefaults({})` 清空。
- `applyDefaults(component, typeDefaults, options?)`、`hasDefault(key)`：供组件类型使用的默认值分层辅助函数。
- `formula(recipe)`：为一类依赖当前组件自身的公式保存可重建的配方。
- `copyObject(source, factory?)`：复制普通组合对象及其组件图，保持共享引用与循环引用，并把组合内部的组件引用改接到新副本；传入组件时转调该组件的 `.copy(factory?)`。
- `fixedPoint(initial, recipe)`：为显式标记的自引用公式求取自洽结果；普通循环仍然报错。
- `Box`、`Text`、`Input`、`Link`、`Native`：基础渲染组件；`Native` 用 `tagName` 创建任意 HTML 元素，并通过 `onMount(element)` 把节点内部交给原生代码管理。
- `Form`：管理独立输入框和提交按钮在浏览器中的表单归属；不是组件，不建立组件树，也不销毁控件。
- `viewport`：响应式可视区对象，包含更新函数属性 `w`、`h` 和当前滚动偏移 `scrollY`。窗口坐标下，固定元素不依赖 `scrollY`，页面内容通常写成 `() => 文档坐标 - viewport.scrollY()`。
- `mount(options?)`：注入引擎样式、创建根节点并开始渲染。`mount({ scroll: true })` 启用根容器的原生滚动，并返回带 `root`、`render()`、`scrollTo()` 和 `unmount()` 的挂载句柄。
- `runtime`、`Runtime`、`FormulaError`：运行时观察、测试和错误类型。

## 当前边界

这是一个用于验证设计思想的可用原型，不是生产 UI 框架。它目前只面向浏览器，每个页面使用一个全局运行时和一个挂载点；渲染按 revision 合并更新并同步 DOM 属性，没有虚拟 DOM；`Native` 只能创建由引擎拥有的叶节点，尚不能接管已有 DOM，也不能把整棵 Stump 页面作为原生页面中的局部区域嵌入；文字宽度和自动换行由浏览器真实排版测量，Node 测试环境使用近似估算；支持页面层滚动，但尚不包含裁剪、嵌套滚动容器、拖拽排序、可访问性自动审计或热重载。用户语言直接采用 JavaScript ES Module，因此没有另一套解析器、编译器或语法转换层。
