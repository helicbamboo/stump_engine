# 核心模型与 API

本文是 Stump Engine 的完整概念与接口参考。第一次写页面可以先读[界面写法指南](guide.md)，需要接入现有工程时还要看 [开发与构建](development.md)。

## 属性是更新函数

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

公式是惰性求值，结果按公式自身缓存。每个公式记录自己读取过的属性，某个属性变化时只让直接或间接依赖它的公式失效，无关公式继续复用缓存。依赖在每次求值时动态收集，所以条件分支改变依赖后不需要手动清理。依赖环会抛出带路径的 `FormulaError`。

公式必须保持纯净：求值过程中不能增删改组件属性。事件处理器使用 `onClick`、`onPointerEnter` 等属性；它们保存原始函数，不当作更新函数求值：

```js
button.box.onClick = (event) => {
  console.log(event);
};

button.box.onClick; // 就是刚才传入的原始回调
```

事件处理器内可以直接给组件属性赋值。给 `panel.visible = false` 或 `label.text = '已提交'` 这类属性赋值，会把原更新函数替换成恒返回新值的更新函数；后续依赖这些属性的公式仍会正常失效并重新求值。这适合局部、一次性的修改。如果属性需要继续跟随某个状态或其他组件，应修改它所依赖的状态，保留原来的更新函数。

## 可自洽的固定点循环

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

## 全局坐标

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

## 旋转与旋转支点

每个可渲染组件都有以角度为单位的 `rotation`，默认值为 `0`。它和坐标一样可以是更新函数：

```js
card.rotation = () => stateCard.angle();
```

`rotationOriginX`、`rotationOriginY` 用全局窗口坐标指定旋转支点；未设置或为 `null` 的轴默认使用组件中心：

```js
card.rotationOriginX = () => pivot.x();
card.rotationOriginY = () => pivot.y();
```

组件的 `w()`、`h()` 始终表示旋转前自身的宽高，布局函数也因此不需要改变。需要知道旋转后的水平垂直外接范围时，使用标准库的 `getBounds(component)`；它返回 `{ x, y, w, h }`，其中坐标和尺寸都包含旋转后的外接框。

## 四边边框

`Box`（以及继承它的 `Link` 等组件）和 `Input` 用 `borderWidth`、`borderColor` 表示四边的统一默认值。需要单独调整某一边时，使用对应的宽度或颜色属性；未写的边继续采用统一值，宽度为 `0` 则明确隐藏该边：

```js
const header = new Box({
  w: () => viewport.w(),
  h: 58,
  borderWidth: 1,
  borderColor: '#d5dfdb',
  borderBottomWidth: 2,
  borderLeftWidth: 0,
});

header.borderBottomColor = () => (header.active() ? '#b0472a' : '#d5dfdb');
```

四边属性分别为 `borderTopWidth`、`borderRightWidth`、`borderBottomWidth`、`borderLeftWidth`，以及对应的 `borderTopColor`、`borderRightColor`、`borderBottomColor`、`borderLeftColor`。它们都是普通组件属性，可以保存更新函数，也可以由 `Style`、`setStyle()` 或 `setStyleWhen()` 设置。单边值为 `undefined`、`null` 或空字符串时回退到统一边框值。

## 单一组件与组合对象

引擎直接提供 `Box`、`Text`、`Input` 作为基础组件；需要额外领域语义时，可以在用户代码中继承它们。

由多个组件组合成的控件应当是普通 JavaScript 类，不继承 `Component`。标准库的 `Button`、`Badge`、`LinkButton` 都直接暴露主组件 `.box` 和文字组件 `.label`：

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
    const title = new Text({ text: 'Card' });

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

页面本身通常不需要类。需要闭包状态、函数和组件数组时，直接使用模块变量、局部变量和普通函数即可，`examples/base64-toolkit.js` 采用这种方式。

## 默认值、`Component` 与 `create()`

引擎导出的全局 `setDefaults()` 会为之后新建的所有组件提供默认属性，包括标准库组合控件内部的组件：

```js
import { setDefaults } from 'stump_engine';

setDefaults({
  fontFamily: '"Segoe UI", "Microsoft YaHei", sans-serif',
  lineHeight: 1.6,
  radius: 0,
});
```

`setDefaults()` 可以多次调用。每次调用只影响之后创建的组件，不修改已经存在的组件，并用新内容替换整张全局默认表；调用 `setDefaults({})` 可以清空。属性优先级从低到高是：组件类型默认、全局默认、当前对象通过 `this.setDefaults()` 设置的默认、本次创建时显式传入的选项。

`Component` 仍是基础组件和自定义单一组件的基类。它提供生命周期与复制方法，也提供 `create()`、`setDefaults()`、`own()` 和 `listen()`，但这些工具不会改变全局坐标或渲染关系。

当某个单一组件类型确实需要拥有若干组件成员时，可以在其构造器里使用 `create()`：

```js
class Swatch extends Component {
  constructor() {
    super();
    this.tile = this.create(Box, { w: 40, h: 40 });
    this.caption = this.create(Text, { text: '蓝色' });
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

`own(child)` 只显式接管已有组件的生命周期。`listen(type, handler)` 只增加事件订阅，不建立几何关系。`listenDestroy(handler)` 在组件销毁时回调一次，并返回取消订阅的函数；`isDestroyed()` 可查询组件是否已经销毁。

`applyDefaults(component, typeDefaults, options)` 供组件类型作者按同一优先级初始化属性；`hasDefault(key)` 用于判断某个属性是否已被全局默认接管。

## 样式对象与 `setStyle()`

`setStyle(target, style)` 接受普通对象或 `Style` 实例。两者都只是属性值和属性更新函数的集合，套用时的规则完全相同：普通对象适合一次性的属性描述，需要命名、派生或跨位置复用时再用 `Style`。`Style` 不继承 `Component`，不会注册到运行时，也没有位置和渲染节点。`target` 可以是组件、另一个 `Style`，或由它们组成的一层数组：

```js
import { Style, setStyle } from 'stump_engine';

setStyle(button.box, {
  background: '#30a0ff',
  color: '#ffffff',
  radius: 2,
  padding: 6,
});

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

普通函数被套用后，求值时仍以目标组件为 `this`，因此可以读取 `this.hovered()`、`this.disabled()` 等组件属性并保持响应；箭头函数则保留定义处的词法作用域，适合读取局部配置。`new Style({ color: () => '#666666' })` 可以保存一份可复用的属性集合。

`setStyle()` 只覆盖来源对象声明且值不为 `undefined` 的可枚举属性。目标是组件时修改组件属性；目标也是 `Style` 实例时，把这些属性写成目标样式自己的可枚举属性，未声明的属性保持原值。属性值（包括更新函数）按引用浅复制，不复制来源对象本身，每个组件仍然独立求值。传单个目标时返回该目标，传数组时原样返回该数组。数组只接受一层，每个元素都必须是组件或 `Style`，不会自动穿透组合类或展开嵌套数组。多次调用 `setStyle()` 时，后应用的属性覆盖先应用的属性。

事件属性以及 `destroy`、`copy` 等组件方法不能作为样式属性；无论是普通对象还是 `Style`，也无论套用到组件还是复制到另一个样式，都会先检查整组目标和全部属性，因此校验失败不会产生部分修改。把属性复制到另一个 `Style` 不会重新套用已经使用原样式的组件，需要再对目标组件调用 `setStyle()`。来源对象不是被持续订阅的响应式对象，修改普通对象或 `Style` 的字段不会自动刷新已经套用的组件；动态规则应写在属性更新函数中，或重新套用另一份样式。

标准库中的 `Button`、`Badge` 等组合控件不是单个组件，需要把样式套用到实际组件成员，例如主背景通常属于 `button.box`。

## 通用 `styles`

所有组件都带 `styles` 属性，用来直接写浏览器 CSS。键名使用驼峰形式，例如 `backgroundColor`、`borderRadius`、`WebkitTextStroke`；数值会自动补上 `px`（`opacity`、`fontWeight`、`lineHeight`、`zIndex` 等无单位属性除外），字符串原样传入：

```js
const cost = new Text({
  text: '3',
  color: '#ffffff',
  styles: {
    WebkitTextStroke: '1.2px #111111',
    paintOrder: 'stroke fill',
  },
});
```

`styles` 也是普通组件属性，可以整体改写为普通对象或返回对象的更新函数。它和 `w`、`h`、`background`、`radius`、`shadow` 等正式属性最终写入同一个 CSS 属性；同一个最终属性以“后定义者覆盖先定义者”为准，与写在 `styles` 里还是直接写正式属性无关。`setStyle({ width: 200 })` 同样只是设置了一个名为 `width` 的 CSS 属性，因此也参与同一套先后比较：

```js
box.w = () => 100;
box.setStyle({ width: '200px' }); // 后定义，宽度为 200px
box.w = () => 120;                // 再后定义，宽度回到 120px
```

清空 `styles` 或把覆盖属性设为空字符串后，会回落到仍有定义的正式属性或 SVG 根样式。

## 条件样式与 `setStyleWhen()`

`setStyleWhen(target, condition, style, styleNormal?)` 在同一个调用里描述普通样式和条件下的覆盖样式。`condition` 是普通更新函数，`style` 和可选的 `styleNormal` 都可以是普通对象或 `Style` 实例；目标可以是组件、另一个 `Style`，或由它们组成的一层数组。单个组件也可以直接调用 `component.setStyleWhen(condition, style, styleNormal?)`，参数相同但不再传入目标：

```js
import { setStyleWhen } from 'stump_engine';
import { isViewportNarrow } from 'stump_engine/stdlib';

const styleTitleNarrow = { fontSize: 32 };

// 普通状态已经设好，只在窄屏时覆盖标题自身的属性。
labelTitle.setStyleWhen(isViewportNarrow, styleTitleNarrow);

// 多个目标一起切换时使用全局函数。
setStyleWhen([title, subtitle], isViewportNarrow, styleHeadingNarrow);
```

省略第四个参数时，`styleNormal` 是空的样式来源，不会改动目标已有的普通状态。条件为真时采用 `style` 里声明的属性；条件为假时回到调用前的原属性更新函数。`style` 里没有声明的属性完全不动。

标准库提供不可修改的基础样式 `styleVisible` 和 `styleHidden`。需要根据状态整组显示或隐藏时，可以直接把它们传给 `setStyleWhen()`：

```js
import { setStyleWhen } from 'stump_engine';
import { styleHidden, styleVisible } from 'stump_engine/stdlib';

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
  { fontSize: 32 },
  { fontSize: 48 },
);
```

这严格等价于先执行 `setStyle(title, { fontSize: 48 })`，再执行 `setStyleWhen(title, isViewportNarrow, { fontSize: 32 })`。条件为假时采用普通状态；条件为真时采用条件样式，其中没有声明的属性回落到普通状态或调用前已有的值。条件由调用方显式给出；标准库的 `isViewportNarrow` 只是 `() => viewport.w() <= 640` 的普通辅助函数，并不藏在 `setStyleWhen()` 内部。

条件和样式中的普通函数求值时都以当前目标组件为 `this`，所以批量套用时每个组件读取自己的属性。每个目标也会分别保存被条件覆盖前的属性；条件变化后下一次读取或渲染会得到新结果。样式键同样不能是事件属性或组件保留方法，并且所有输入会在修改目标之前完成校验。

## 变换过渡与 `animate()`

`component.animate(style, options?)` 用来把一次位置或旋转修改交给浏览器补间。`style` 可以是普通对象或 `Style` 实例，其中所有属性都会立即写入组件的逻辑属性；只有 `x`、`y`、`rotation` 会在浏览器中形成过渡。`options.duration` 是毫秒数，默认 `300`；`options.easing` 是 CSS 缓动名称，默认 `'ease'`。方法返回组件本身，可以继续链式调用：

```js
boxCard.animate(
  {
    x: () => viewport.w() - boxCard.w() - 24,
    rotation: 12,
  },
  { duration: 600, easing: 'ease-out' },
);
```

调用发生时，`boxCard.x()` 和 `boxCard.rotation()` 已经得到新结果，依赖它们的组件也会立即得到新的逻辑值。浏览器随后从当前画面状态过渡到目标状态；目标组件和读取其 `x`、`y`、`rotation` 的可见组件会使用相同的持续时间和缓动同步变化，因此“小卡片跟随大卡片”或“子组件跟随父组件旋转”之类的公式关系不会在动画中被拆开。

动画只补间位置与旋转，不处理尺寸、颜色、透明度或旋转支点等属性；这些属性仍然立即生效。滚动偏移也不参与补间，页面滚动的现有处理不受影响。过渡期间再次调用 `animate()`，浏览器会从当前画面状态继续到新目标；响应式公式在过渡尚未结束时改变目标，也会沿当前过渡继续。没有正在运行的过渡时，普通公式变化仍然立即更新，不会自动产生动画。

实现使用浏览器原生的 CSS `translate`、`rotate` 过渡，不启动 JavaScript 逐帧循环，也不要求用户写 CSS。旋转是组件属性，动画结束、卸载或重新挂载后都会保留最终角度。过渡结束或被新动画替代后，引擎会清理临时过渡设置；组件卸载时同样会清理监听器和定时器。

## 组合容器与整组显隐

`Group` 是标准库提供的普通类，不是组件，也没有坐标或尺寸。它的宿主不要求是用户定义的类；也可以把独立组件放进普通对象，或者使用空对象后手动加入成员：

```js
const group = new Group({ boxA, boxB });
const groupAdded = new Group({});
groupAdded.add(boxC, boxD);
```

用户组合类仍在构造末尾创建 `this.group = new Group(this)`；创建时它会自动扫描这个对象里的直属组件，以及已经带有 `.group` 的嵌套组合：

```js
import { Box } from 'stump_engine';
import { Group, setVisibleWhen } from 'stump_engine/stdlib';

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

`group.remove(...members)` 只把成员移出当前组，不销毁组件；即使该成员仍被组的宿主对象引用，后续 `refresh()` 也不会把它自动加回来。再次调用 `group.add(member)` 可以恢复归属。`group.disband()` 解散整个组及其嵌套成员关系，但同样不销毁组件，解散后的组不能重新加入成员。`group.destroyMembers()` 销毁当前组直接或经子组管理的全部组件并清理它们的组关系，组本身仍可继续加入新成员。组件调用 `destroy()` 时，也会自动从所有所属组移出。

需要连续创建一组尚未持有引用的独立组件时，可以使用收集区间：

```js
const groupHome = new Group({});
groupHome.startCollect();

// 这里新建的组件自动加入 groupHome

const groupDecks = new Group({});
groupDecks.startCollect();

// groupHome 的收集已经结束；这里新建的组件加入 groupDecks

groupDecks.endCollect();
```

同一时刻只有一个活动收集组。对另一个组调用 `startCollect()` 会先结束上一段收集；最后一段必须用 `endCollect()` 结束，否则收集结束后继续创建的组件仍会被并入。对非活动组调用 `endCollect()` 会报错，没有活动收集时调用则是无操作。

收集按组件创建时间判定归属。引用一个已有组件不会把它加入当前组；`copy()`、`copyMirror()` 等创建出的新组件则属于当前收集组。页面只是把 `Group` 用作页面组的一种用法，并非特殊类型。顶栏、提示层这类跨页共享组件应放在收集区间之外，或者放进独立的共享组。

`Button`、`Field`、`Badge`、`LinkButton` 已经自带自己的 `.group`。`copyComposite()` 和这些控件的 `.copy()` 会为副本重建独立的组合关系，复制后的显隐条件不会互相牵连。

## 表单归属与提交

`Form` 是引擎提供的普通 JavaScript 对象，不是组件。它不占位置、不建立组件树，也不管理控件的创建与销毁。你可以先创建输入框和按钮，之后再决定哪些控件属于同一个表单：

```js
import { Form, Input, mount } from 'stump_engine';
import { Button } from 'stump_engine/stdlib';

const account = new Input({
  name: 'user_id',
  autocomplete: 'username',
});

const password = new Input({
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

浏览器并不要求控件在 DOM 中包在 `<form>` 里面。引擎会在根节点内维护隐藏的原生 `<form>`，并用原生 `form` 属性关联这些彼此独立的组件节点。输入框获得焦点时按回车，会走浏览器自己的隐式提交规则，只触发一次提交按钮的 `click`，最终仍进入你在 `button.box.onClick` 写下的函数。引擎只拦截原生整页提交以避免刷新页面，不提供 `Form#onSubmit`，请求、校验、存储和跳转仍由用户代码决定。

## 文字与浏览器自动换行

`Text` 默认使用浏览器原生换行，保留文本里的 `\n`，并在长单词无法放入当前宽度时允许断开。直接给 `w` 是固定宽度；给 `maxWidth` 表示文字原本更窄时保持自然宽度，超过上限后才收窄并换行：

```js
const description = new Text({
  text: '可以在固定宽度内自动换行的说明文字',
  maxWidth: () => card.w() - cardPadding() * 2,
  x: () => card.x() + cardPadding(),
  y: () => below(title, 8),
});

const next = new Text({
  text: '跟随说明文字的实际高度',
  x: () => description.x(),
  y: () => below(description, 8),
});
```

浏览器端使用真实 DOM 排版读取折行后的尺寸，因此 `below(description, 8)` 读取 `description.h()` 时能得到当前自动换行高度。`whiteSpace: 'pre'` 可以关闭自动换行，`overflowWrap` 可以覆盖长单词的断开方式。没有 DOM 的 Node 环境使用近似字宽估算，只用于运行时和布局逻辑测试。

### 行内富文本

一个段落里需要局部加粗、代码样式或链接时，使用引擎的 `InlineText`，日常则使用带标准库主题默认值的 `RichText`。它仍然只是一个叶组件，有自己的全局位置和宽高，不会为每段文字创建 Stump 子组件：

```js
const textIntro = new RichText(
  'Stump 用 <code>JavaScript</code> 描述界面，详见 <a href="#model">核心模型</a>。',
  { maxWidth: () => boxArticle.w() },
).below(textTitle, 12);
```

`text` 仍然保存用户写下的字符串。浏览器端直接使用浏览器原生的 HTML 解析器识别常见行内标记，再只复制允许的节点，因此实体、嵌套和常见 HTML 书写习惯都由浏览器处理。允许 `strong`、`b`、`em`、`i`、`code`、`u`、`s`、`a` 和 `br`；`a` 只接受经过筛选的 `href`、`target`、`rel`。链接允许相对地址、页内 `#`、`http:`、`https:`、`mailto:` 和 `tel:`，拒绝 `javascript:`、`data:`、`vbscript:` 及协议相对地址。

未知容器只去掉外壳并保留其中的文字；`script`、`style`、图片、表单控件、嵌入内容等整段忽略。元素上的事件属性、内联样式和其他未知属性都不会保留。它不是任意 HTML 容器，不执行脚本，也不提供自定义标签或 CSS。普通 `Text` 仍然按字面显示标签。

`RichText` 与 `Text` 共用同一套浏览器排版测量，`maxWidth`、固定 `w`、自动换行和 `below()` 的语义相同。渲染节点和测量探针使用同一套白名单构造规则，所以换行高度与页面上的实际高度一致。引擎的 `InlineText` 使用 16px 默认字号；标准库 `RichText` 使用主题字体、14px 字号和 1.4 行高，并允许其中的链接接收点击。Node 环境只对白名单文本做粗略估算，用于运行时测试。

### 原生列表

需要圆点列表或编号列表时，使用引擎的 `NativeList`，日常使用带标准库主题默认值的 `List`。它们仍然只是一个叶组件，有自己的全局位置和宽高；浏览器负责生成列表标记、缩进和自动换行，不会为每个列表项创建 Stump 子组件：

```js
const listBoundary = new List(
  ['第一条说明', '第二条说明', '一段较长时会自动换行的说明'],
  {
    x: getContentX,
    y: () => below(labelLead, 12),
    maxWidth: getContentWidth,
    indent: 20,
  },
);

const labelAfter = new Text({ text: '列表之后' })
.below(listBoundary, 16);
```

`List` 默认生成原生 `<ul>` 和 `<li>`。`ordered: true` 改为 `<ol>`，`start` 和 `reversed` 对应浏览器原生编号属性；`indent` 设置列表左侧缩进。`items` 可以是静态数组，也可以是读取状态的更新函数；修改它以后，浏览器内容和组件宽度、高度会一起更新。`NativeList` 同样适用通用 `styles`，并可用 `attributes` 覆盖原生属性。

列表项会继承组件上的字体、字号、行高、颜色与换行属性，`whiteSpace` 和 `overflowWrap` 的语义与 `Text` 一致。浏览器端直接使用真实 `<ul>` / `<ol>` 探针测量折行后的尺寸，因此 `below(listBoundary, 16)` 会根据整个列表的实际高度定位；Node 环境只提供近似估算，用于运行时测试。`List` 不是容器，不会建立 Stump 组件树，也不会把 `<li>` 变成可定位的 Stump 组件。

## SVG 组件

`Svg` 是一个由 Stump 定位、内部承载真实 SVG 文档的叶组件。它没有 Stump 子组件；SVG 里的 `path`、`g` 等内容只是同一个组件内部的图形，不参与组件树或 Stump 布局：

```js
const iconBookmark = new Svg({
  svg: `
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 3h12v18l-6-4-6 4z" />
    </svg>
  `,
  x: () => rightOf(labelTitle, 8),
  y: (self) => centerInY(labelTitle, self),
  w: 24,
  h: 24,
});
```

`svg` 是普通组件属性，和其他属性一样保存更新函数：可以传入完整 SVG 字符串，也可以用 `(self) => ...` 根据状态返回字符串。浏览器使用 SVG 命名空间创建根节点，保留 `viewBox`、`preserveAspectRatio`、渐变、滤镜、`<style>` 以及根节点上不属于外框的 SVG 属性。Stump 继续管理根节点的 `x`、`y`、`w`、`h`、显隐、层级、透明度、光标和 `onClick` 等事件；SVG 根节点的 `width`、`height`、`x`、`y`、`style`、`class`、`id` 和 `transform` 不会覆盖 Stump 外框。

需要把图形作为单独文件维护时，可以把完整的 `.svg` 文件作为文本模块导入，再交给 `Svg`：

```js
import iconBookmark from './icon-bookmark.svg';

const iconBookmarkView = new Svg({
  svg: iconBookmark,
  x: 24,
  y: 80,
  w: 24,
  h: 24,
});
```

构建单文件 HTML 时，导入的 `.svg` 文件会内联进产物；本地开发服务器也按文本模块提供 `.svg` 文件。同一份 SVG 被多个 `Svg` 实例使用时，引擎会为每个实例重写内部 `id`，并同步改写 `href="#id"`、`aria-labelledby`、`aria-describedby`、`url(#id)` 以及 `<style>` 中的 `#id` 选择器，避免渐变、裁剪路径等引用互相冲突。

`Svg` 保留完整 SVG 内容，不按白名单过滤元素、脚本或事件属性。它适合渲染项目内或可信来源的 SVG；不要把未经处理的第三方 SVG 直接当作安全内容。SVG 内部的图形节点不是独立 Stump 组件，也不会建立局部 Stump 坐标；`x()`、`y()`、`w()`、`h()` 仍表示整个叶组件的全局窗口坐标和外框。

## 原生 DOM 组件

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

## 标准库

标准库位于 `stdlib/index.js`。

布局函数：`xMid`、`yMid`、`getBounds`、`centerInX`、`centerInY`、`rightOf`、`below`、`leftOf`、`above`、`insideLeft`、`insideRight`、`insideTop`、`insideBottom`、`topEdge`、`bottomEdge`、`leftEdge`、`rightEdge`、`span`、`clamp`、`centerOffset`、`fitWidth`、`getLineHeight`、`setStackX`、`setStackY`，以及返回 `viewport.w() <= 640` 的条件函数 `isViewportNarrow`。基础样式 `styleVisible` 和 `styleHidden` 分别只声明 `visible: true` 和 `visible: false`。它们读取组件时使用 `component.x()`、`component.w()` 等当前值：

```js
b.x = () => rightOf(a, 14);
c.x = () => leftOf(a, c, 8);
d.y = () => below(c, 12);
```

标准库也会把同一组定位能力安装为组件方法。每个方法修改当前组件的对应属性后返回当前组件，所以可以直接从创建表达式开始链式调用；方法续行与创建语句保持同一缩进，不再额外缩进。连续定位同一坐标时，后一次调用覆盖前一次：

```js
const labelTitle = new Text({
  text: 'Rotor',
  fontSize: 48,
})
.below(labelEyebrow, 12);
```

`getBounds(box)` 读取 `x`、`y`、`w`、`h`、`rotation` 和旋转支点，返回旋转后的轴对齐外接框 `{ x, y, w, h }`。它不改写组件属性，也不把旋转写回 `w()`、`h()`。

组合类本身不是 `Component`，它的链式定位接在主组件上。只需要主组件时，可以直接保存 `.box` 链式调用的结果：

```js
const linkFriends = new Link({
  text: '朋友',
  href: '#friends',
})
.insideRight(boxHeader, 24)
.centerInY(boxHeader);
```

`Link` 是普通组件，构造后可以直接继续定位、设置样式和复制。带文字的 `Link` 对应一个真实的 `<a>`，文字是该元素自身的内容，不再存在单独的 `.box` 或 `.label`；没有文字时，它仍可作为链接盒子使用。只有还需要访问整个组合对象时，才需要保留 `Badge`、`Button` 等对象，再定位它们的 `.box`。

定位方法有 `below(reference, gap?)`、`above(reference, gap?)`、`leftOf(reference, gap?)`、`rightOf(reference, gap?)`、`insideLeft(reference, padding?)`、`insideRight(reference, padding?)`、`insideTop(reference, padding?)`、`insideBottom(reference, padding?)`、`centerInX(reference)` 和 `centerInY(reference)`。`gap` 与 `padding` 可以是数值或读取当前值的更新函数，例如 `.below(anchor, getSectionPadding)`。这些方法仍然只是给普通属性写入更新函数，不创建游标、容器或组件树，也没有“上一个组件”。`setStyle(style)` 和 `setStyleWhen(condition, style, styleNormal?)` 都可以直接放进单个组件的创建链；多个目标或 `Style` 对象之间的条件复制仍使用全局 `setStyleWhen(target, ...)`。这些能力都不依赖标准库。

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
const toolbar = new Box({
  background: theme.colorSurface,
  borderColor: theme.colorBorder,
  borderWidth: 1,
});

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

- `RichText`、`List`：分别继承 `InlineText`、`NativeList` 的单一组件。
- `Field`：普通组合类，`.box`（也写作 `.input`）是输入框，`.label` 是标签；标签决定整体顶部位置，输入框默认位于标签下方 8px，`.group` 管理整组显隐。
- `Badge`：普通组合类，持有 `.box`、`.label` 和 `.group`。
- `Button`：普通组合类，`.box` 是原生 `<button>` 组件并保存事件和交互状态，`.label` 保存文字，`.group` 管理整组显隐。
- `LinkButton`：普通组合类，`.box` 是原生 `Link` 并提供按钮式外观，`.label` 是文字，`.group` 管理整组显隐。
- `theme`：标准库控件使用的默认字体和颜色表。

`copyComposite(source, factory?)` 复制由多个独立组件组成的普通对象。`Field`、`Badge`、`Button`、`StyleButton`、`LinkButton` 也各自提供 `.copy(factory?)`；默认工厂会重新执行对应构造函数，因此构造函数里建立的监听会随副本重新建立。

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

`Field` 和 `Badge`、`Button`、`LinkButton` 的文字成员默认跟随主组件的 `visible`。隐藏输入框或按钮的 `.box` 时，对应标签也会一起隐藏；仍可单独替换 `.label.visible` 来覆盖这条默认规则。

## 页面滚动、链接与锚点

默认挂载保持固定视口；需要长页面时显式启用页面层滚动。组件的 `x()`、`y()` 始终表示当前窗口坐标，用户代码不需要选择 `fixed`、`sticky` 或 `absolute`。位置公式不读取 `viewport.scrollY()` 的组件自然固定在窗口里，读取它的组件随滚动移动：

```js
const projectsLink = new Link({
  text: '跳到项目',
  x: 16,
  y: 16,
  href: '#projects',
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

`Link` 继承自 `Box`，渲染为真实的 `<a>` 元素。传入 `text` 时，默认宽度和高度由这段文字测量得出，文字样式使用与 `Text` 相同的属性，例如 `fontSize`、`fontWeight`、`lineHeight` 和 `color`；修改 `text` 后尺寸会自动更新。显式设置 `w` 或 `h` 时会覆盖自动测量。`hovered` 是链接自身的布尔状态，可以直接在样式更新函数中读取，例如 `color: (self) => (self.hovered() ? '#8e3820' : '#63767b')`。不写 `text` 时，默认尺寸是 `0 × 0`，适合作为外部文字或卡片背后的链接盒子。`Link.copy()` 与其他组件一样复制为独立组件。`Link` 默认沿用普通组件的焦点颜色；需要隐藏焦点轮廓的链接盒可以显式设置 `focusColor: 'transparent'`。

`anchorId` 会渲染为 DOM `id`，普通 `href="#projects"` 链接可以直接触发根容器滚动。带哈希打开页面时，引擎也会在挂载后自动定位到对应锚点。`mounted.scrollTo()` 接受数字、`'#id'`、`'id'` 或组件对象；`behavior` 默认是 `'smooth'`，传 `'auto'` 可立即定位。滚动条和惯性仍由浏览器提供，并在 `scrollY = 0` 的布局状态计算页面高度。

启用滚动后，引擎会区分两类依赖 `viewport.scrollY()` 的写法。像 `y: () => 800 - viewport.scrollY()` 这样只把文档坐标换算成窗口坐标、且其他属性不随滚动变化的普通内容，会交给浏览器原生滚动层整体移动，滚动期间不再逐个组件求值或改写样式。不依赖滚动的固定内容，以及位置带有视差系数、或文字等属性本身也随滚动变化的内容，会留在视口槽位中并按滚动帧更新。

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
    const label = new Text({ text: '关闭' });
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

- `Component`：组件基类，提供 `create()`、`setDefaults()`、`own()`、`listen()`、`listenDestroy()`、`isDestroyed()`、`setStyle()`、`setStyleWhen()`、`animate()`、`destroy()`、`copy()`、`copyMirror()`、`copySnapshot()` 和 `restoreFormulas()`。
- `installComponentMethods(methods)`：把一组方法安装到 `Component.prototype` 并把方法名列为保留属性；标准库用它安装定位方法，校验失败时不会产生部分安装。
- `Style`：保存可复用属性更新函数的普通类，不是组件，不参与渲染或生命周期。
- `setStyle(target, style)`：把普通对象或 `Style` 实例声明的属性套用到组件、其他样式实例或它们的一层数组，原样返回 `target`。
- `setStyleWhen(target, condition, style, styleNormal?)`：对一个目标或一层目标数组先应用可选的普通样式，再在条件为真时用 `style` 覆盖各自属性；省略 `styleNormal` 时只叠加条件覆盖，原样返回 `target`。
- `setDefaults(properties)`：设置之后新建组件使用的全局默认表；`setDefaults({})` 清空。
- `applyDefaults(component, typeDefaults, options?)`、`hasDefault(key)`：供组件类型使用的默认值分层辅助函数。
- `formula(recipe)`：为一类依赖当前组件自身的公式保存可重建的配方。
- `copyObject(source, factory?)`：复制普通组合对象及其组件图，保持共享引用与循环引用，并把组合内部的组件引用改接到新副本；传入组件时转调该组件的 `.copy(factory?)`。
- `fixedPoint(initial, recipe)`：为显式标记的自引用公式求取自洽结果；普通循环仍然报错。
- `Box`、`Text`、`InlineText`、`Input`、`Link`、`Native`、`NativeList`、`Svg`：基础渲染组件；`Link` 直接把可选的 `text` 渲染在真实的 `<a>` 元素中，`InlineText` 用浏览器原生 HTML 解析器处理白名单行内标记，`Native` 用 `tagName` 创建任意 HTML 元素，并通过 `onMount(element)` 把节点内部交给原生代码管理，`NativeList` 用真实的 `<ul>` / `<ol>` 和 `<li>` 表示原生列表，`Svg` 直接渲染完整的可信 SVG 文档并隔离实例内部的 `id`。
- `Form`：管理独立输入框和提交按钮在浏览器中的表单归属；不是组件，不建立组件树，也不销毁控件。
- `viewport`：响应式可视区对象，包含更新函数属性 `w`、`h` 和当前滚动偏移 `scrollY`。窗口坐标下，固定元素不依赖 `scrollY`，页面内容通常写成 `() => 文档坐标 - viewport.scrollY()`。
- `mount(options?)`：注入引擎样式、创建根节点并开始渲染。`mount({ scroll: true })` 启用根容器的原生滚动，并返回带 `root`、`render()`、`scrollTo()` 和 `unmount()` 的挂载句柄。
- `runtime`、`Runtime`、`FormulaError`：运行时观察、测试和错误类型。

## 当前边界

这是一个用于验证设计思想的可用原型，不是生产 UI 框架。现有测试已在 Chromium、Firefox 和 WebKit 中打开真实 HTML 产物，验证公式、键盘交互、表单、响应式样式、滚动和挂载生命周期；规模基准也可重复观察大量组件下的表现。这些结果提高了常见页面场景的可靠性证据，但还不足以覆盖所有生产环境。它目前只面向浏览器，每个页面使用一个全局运行时和一个挂载点；渲染按 revision 合并更新并同步 DOM 属性，没有虚拟 DOM；`Native` 只能创建由引擎拥有的叶节点，尚不能接管已有 DOM，也不能把整棵 Stump 页面作为原生页面中的局部区域嵌入；`InlineText` 和 `RichText` 只支持白名单行内标记，不接受任意 HTML；文字宽度和自动换行由浏览器真实排版测量，Node 测试环境使用近似估算；支持页面层滚动，但尚不包含裁剪、嵌套滚动容器、拖拽排序、可访问性自动审计或热重载。用户语言直接采用 JavaScript ES Module，因此没有另一套解析器、编译器或语法转换层。
