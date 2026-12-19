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
import { centerX, rightOf } from '../stdlib/index.js';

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
  x: () => centerX(a, caption) + 40,
  y: 204,
});

mount();
```

这里没有选择器、盒模型、局部坐标或组件树。`b.x()` 求值时读取 `a.x()`、`a.w()` 和 `viewport.w()`，运行时自动记录依赖；其中任意值改变后，下一次读取或下一次浏览器渲染都会得到新结果。

## 核心模型

### 属性是更新函数

```js
a.w = 64;                           // 存储为恒返回 64 的更新函数
a.x = () => 5 + 0.1 * viewport.w(); // 更新函数

typeof a.x;                         // 'function'
a.x();                              // 当前数值

b.x = () => rightOf(a, 14);         // 使用时调用 a.x() 和 a.w()
```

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

单一组件类型可以继承基础组件，例如标准库的 `Label extends Text`、`Panel extends Box`、`TextField extends Input`。

由多个组件组合成的控件应当是普通 JavaScript 类，不继承 `Component`。标准库的 `Button`、`Badge`、`TextLink`、`LinkButton` 都直接暴露主组件 `.box` 和文字组件 `.label`：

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

`Style` 是可复用的普通 JavaScript 类，不继承 `Component`，不会注册到运行时，也没有位置和渲染节点。样式实例保存普通属性值或属性更新函数，再通过 `setStyle(component, style)` 显式套用到具体组件；也可以通过 `setStyle(derivedStyle, baseStyle)` 从一个样式实例复制出另一个样式实例：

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

const compactButtonStyle = new Style({ radius: 2, padding: 6 });
setStyle(compactButtonStyle, primaryButtonStyle);
setStyle(button.box, compactButtonStyle);
```

普通函数被套用后，求值时仍以目标组件为 `this`，因此可以读取 `this.hovered()`、`this.disabled()` 等组件属性并保持响应；箭头函数则保留样式实例的词法作用域，适合读取实例中的配置。`new Style({ color: () => '#666666' })` 也可以直接创建不带子类的样式实例。

`setStyle()` 只覆盖来源样式声明且值不为 `undefined` 的可枚举属性。目标是组件时修改组件属性并返回组件；目标也是 `Style` 实例时，把这些属性写成目标样式自己的可枚举属性并返回目标样式，未声明的属性保持原值。属性值（包括更新函数）按引用浅复制，不复制样式实例本身。多个样式依次应用时，后应用的属性覆盖先应用的属性。

事件属性以及 `destroy`、`copy` 等组件方法不能作为样式属性；无论是套用到组件还是复制到另一个样式，都会先检查全部属性，因此校验失败不会产生部分修改。把样式复制到另一个样式不会重新套用已经使用原样式的组件，需要再对目标组件调用 `setStyle()`。样式实例本身不是响应式对象，修改它的普通字段不会自动刷新已经套用的组件；动态规则应写在属性更新函数中，或重新套用另一份样式。

标准库中的 `Button`、`Badge` 等组合控件不是单个组件，需要把样式套用到实际组件成员，例如主背景通常属于 `button.box`。

### 表单归属与提交

`Form` 是引擎提供的普通 JavaScript 对象，不是组件。它不占位置、不建立组件树，也不管理控件的创建与销毁。你可以先创建输入框和按钮，之后再决定哪些控件属于同一个表单：

```js
import { Form, mount } from '../engine/index.js';
import { Button, TextField } from '../stdlib/index.js';

const account = new TextField({
  name: 'user_id',
  autocomplete: 'username',
});

const password = new TextField({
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

### 标准库

标准库位于 `stdlib/index.js`。

布局函数：`xMid`、`yMid`、`centerX`、`centerY`、`rightOf`、`below`、`leftOf`、`above`、`insideRight`、`insideBottom`、`topEdge`、`bottomEdge`、`leftEdge`、`rightEdge`、`span`、`clamp`、`centerOffset`、`fitWidth`、`lineBox`。它们读取组件时使用 `component.x()`、`component.w()` 等当前值：

```js
b.x = () => rightOf(a, 14);
c.x = () => leftOf(a, c, 8);
d.y = () => below(c, 12);
```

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

- `Label`、`Panel`、`TextField`：分别继承 `Text`、`Box`、`Input` 的单一组件。
- `Field`：普通组合类，`.box`（也写作 `.input`）是输入框，`.label` 是标签；标签决定整体顶部位置，输入框默认位于标签下方 8px。
- `Badge`：普通组合类，持有 `.box` 和 `.label`。
- `Button`：普通组合类，`.box` 是原生 `<button>` 组件并保存事件和交互状态，`.label` 保存文字。
- `TextLink`：普通组合类，`.box` 是原生 `Link`，`.label` 是文字。
- `LinkButton`：普通组合类，`.box` 是原生 `Link` 并提供按钮式外观，`.label` 是文字。
- `theme`：标准库控件使用的默认字体和颜色表。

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

`Field` 和 `Badge`、`Button`、`TextLink`、`LinkButton` 的文字成员默认跟随主组件的 `visible`。隐藏输入框或按钮的 `.box` 时，对应标签也会一起隐藏；仍可单独替换 `.label.visible` 来覆盖这条默认规则。

### 页面滚动、链接与锚点

默认挂载保持固定视口；需要长页面时显式启用页面层滚动：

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
  y: 800,
  w: () => viewport.w(),
  h: 600,
  anchorId: 'projects',
  background: 'transparent',
});

const mounted = mount({ scroll: true });
mounted.scrollTo('projects', { behavior: 'auto' });
```

`anchorId` 会渲染为 DOM `id`，普通 `href="#projects"` 链接可以直接触发根容器滚动。带哈希打开页面时，引擎也会在挂载后自动定位到对应锚点。`mounted.scrollTo()` 接受数字、`'#id'`、`'id'` 或组件对象；`behavior` 默认是 `'smooth'`，传 `'auto'` 可立即定位。导航组件若要在滚动时保持固定，把主组件的 `position` 设为 `'fixed'`；标准组合控件的文字层会自动跟随主组件。

## 复制组件

三种复制都会产生新身份，销毁副本不会影响源组件。

| 方法 | 复制结果 | 公式与状态 | 适合的场景 |
| --- | --- | --- | --- |
| `source.copy(factory?)` | 重新执行构造函数或工厂，再复制当前状态 | 新实例已有的公式继续生效 | 复制一个完整控件或自定义组件 |
| `source.copyMirror()` | 新建轻量组件，属性逐个读取源组件 | 已有属性固定跟随源，未复制属性不出现 | 模板母版、别名、只读投影 |
| `source.copySnapshot()` | 求值后深拷贝组件图 | 全部固化为普通值，不再响应源 | 保存某一刻的界面或历史快照 |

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

`copy()` 会复制当前普通值、事件属性、数组和普通对象中的内容，并保持循环引用与共享引用的结构。已有嵌套组件按成员匹配到新实例，源组件额外加入、构造函数没有重新创建的组件则用快照补入。

JavaScript 闭包决定了一个边界：构造函数能重建某个公式，副本就保留它；构造函数没有为同名属性建立公式时，源公式会被求值并固化。因此普通 `Box` 上临时写出的公式不会被猜测改写：

```js
const a = new Box();
a.x = 10;
a.y = () => a.x() * 2;

const b = a.copy();
a.x = 20;
b.x = 30;

b.y(); // 20，复制时固化的值
```

需要让副本继续使用动态规则时，应在构造函数或工厂里重建：

```js
const b = a.copy(() => {
  const copy = new Box();
  copy.x = 10;
  copy.y = () => copy.x() * 2;
  return copy;
});
```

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

- `Component`：组件基类，提供 `create()`、`setDefaults()`、`own()`、`listen()`、`destroy()`、`copy()`、`copyMirror()`、`copySnapshot()` 和 `restoreFormulas()`。
- `Style`：保存可复用属性更新函数的普通类，不是组件，不参与渲染或生命周期。
- `setStyle(target, style)`：把样式实例声明的属性套用到组件或其他样式实例，返回 `target`。
- `setDefaults(properties)`：设置之后新建组件使用的全局默认表；`setDefaults({})` 清空。
- `applyDefaults(component, typeDefaults, options?)`、`hasDefault(key)`：供组件类型使用的默认值分层辅助函数。
- `formula(recipe)`：为一类依赖当前组件自身的公式保存可重建的配方。
- `fixedPoint(initial, recipe)`：为显式标记的自引用公式求取自洽结果；普通循环仍然报错。
- `Box`、`Text`、`Input`、`Link`：基础渲染组件。
- `Form`：管理独立输入框和提交按钮在浏览器中的表单归属；不是组件，不建立组件树，也不销毁控件。
- `viewport`：响应式可视区对象，包含更新函数属性 `w`、`h` 和 `scrollY`。
- `mount(options?)`：注入引擎样式、创建根节点并开始渲染。`mount({ scroll: true })` 启用根容器滚动，并返回带 `root`、`render()`、`scrollTo()` 和 `unmount()` 的挂载句柄。
- `runtime`、`Runtime`、`FormulaError`：运行时观察、测试和错误类型。

## 当前边界

这是一个用于验证设计思想的可用原型，不是生产 UI 框架。它目前只面向浏览器，每个页面使用一个全局运行时和一个挂载点；渲染按 revision 合并更新并同步 DOM 属性，没有虚拟 DOM；文字宽度和自动换行由浏览器真实排版测量，Node 测试环境使用近似估算；支持页面层滚动，但尚不包含裁剪、嵌套滚动容器、拖拽排序、可访问性自动审计或热重载。用户语言直接采用 JavaScript ES Module，因此没有另一套解析器、编译器或语法转换层。
