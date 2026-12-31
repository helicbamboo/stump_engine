# 界面写法指南

写 Stump 时，不要先想“这个页面分成几个 `div`、每一层用什么 flex 或 grid”。先像向别人介绍页面那样，说清楚有哪些东西、它们各自在哪里、依赖谁、什么时候改变；再把每一句话换成组件和属性更新函数。

好的 Stump 代码读起来应当一直在回答两个问题：页面上有什么，以及它和别的组件是什么关系。每一行都应该尽量是在描述页面本身，而不是在指挥浏览器搭建 DOM。

## 先把页面说清楚

例如要描述一个顶栏，可以先这样写：

- 顶栏占满窗口宽度、高 56、白底、贴在窗口顶部；
- 标题距顶栏左边 24、在顶栏里垂直居中、加粗、字号 20；
- “朋友”距顶栏右边 24、在顶栏里垂直居中，链接到页面中的朋友区域。

把这段描述直接换成代码：

```js
import { Box, Link, Text, mount, viewport } from 'stump_engine';

const header = new Box({
  x: 0,
  y: 0,
  w: () => viewport.w(),
  h: 56,
  background: '#ffffff',
});

const title = new Text({
  text: 'Rotor',
  fontSize: 20,
  fontWeight: 700,
})
.insideLeft(header, 24)
.centerInY(header);

const linkFriends = new Link({
  text: '朋友',
  href: '#friends',
})
.insideRight(header, 24)
.centerInY(header);

mount();
```

这里没有“顶栏容器内的局部布局规则”。标题的 `centerInY(header)` 直接读取顶栏的位置和高度，以及标题自己的实际高度；标题字号改变后，居中位置自动跟着改变。创建顶栏只是为了得到一个可引用的定位参考，而不是建立父子布局关系。

`Link` 自己就是真实的 `<a>` 组件。传入 `text` 时，文字直接属于这个链接，并随它一起复制、显隐和定位；不传 `text` 时，它仍然是一个可以单独使用的链接盒子。

## 创建时直接链式

定位方法会修改并返回当前组件，所以关系最好直接从创建表达式开始写：

```js
const labelTitle = new Text({
  text: 'Rotor',
  fontSize: 48,
})
.below(labelKicker, 12)
.setStyle(styleTitle);

const linkFriends = new Link({
  text: '朋友',
  href: '#friends',
})
.insideRight(boxHeader, 24)
.centerInY(boxHeader);
```

普通组件和 `Link` 都直接接定位方法。`Badge`、`Button` 等组合类本身不是 `Component`，链式定位要接在主组件的 `.box` 上。如果之后只需要使用主组件，就把 `.box` 链式调用的结果保存下来；如果还需要访问整个组合对象，例如 `.label`、`.group` 或 `.copy()`，则先保存组合对象，再定位它的 `.box`。

链式调用换行时，每个方法行与创建语句保持同一缩进，不再相对它额外缩进。单个目标可以直接接 `.setStyle(style)` 或 `.setStyleWhen(condition, style, styleNormal?)`，样式参数可以写普通对象 `{}` 或 `Style`；多个目标或 `Style` 本身再用全局函数。

## 用关系定位

位置应当尽量写成组件之间的关系，而不是一串像素算术：

```js
const boxCard = new Box({ w: 240, h: 160 })
.rightOf(sidebar, 24)
.below(header, 32);

const labelInput = new Text({ text: '账号' })
.insideLeft(panel, 16)
.centerInY(rowInput);

output.w = () => rightEdge(panel, -1) - output.x();
```

`insideRight(panel, 16)` 表示“在 `panel` 内部距右边缘 16”，`centerInY(row)` 表示“在 `row` 里垂直居中”。宽度由左右边缘共同决定时，直接让宽度依赖这两个边缘，不要从父面板宽度里重复减边框、间距和分隔条。

面板高度需要由内部内容决定时，也让高度表达边缘关系，例如依赖最后一个组件的底部减去面板顶部。不要重新累加一遍已经用 `below()` 摆放过的间距。只有当公式确实引用自身、但公共偏移可以在代数上消掉时，才需要使用 `fixedPoint()` 明确标出这种循环。

## 列表直接交给浏览器

无编号列表和编号列表不需要用多个 `Text` 加圆点来模拟，直接用标准库的 `List`：

```js
const checklist = new List(
  ['确认窗口尺寸', '读取真实排版高度', '继续排列后续组件'],
  {
    x: getContentX,
    y: () => below(intro, 12),
    maxWidth: getContentWidth,
    indent: 20,
  },
);

const nextText = new Text({ text: '列表后面的内容' })
.below(checklist, 16);
```

`List` 渲染真正的 `<ul>` 和 `<li>`，圆点、编号、缩进、换行都使用浏览器原生列表排版。`ordered: true` 改用 `<ol>`，需要时还可设置原生 `start` 和 `reversed`。它不是容器，列表项不会变成 Stump 子组件；`checklist.h()` 会随列表项和换行变化，所以后续组件仍可直接用 `below(checklist, 16)`。

## 用公式表达状态

事件处理器可以直接修改组件属性，也可以修改状态后让更新函数推导界面。两种写法都是合法的，区别在于改动的含义。

局部的、一次性的变化可以直接改组件属性。例如按钮提交后隐藏面板并修改文字：

```js
button.box.onClick = () => {
  panel.visible = false;
  label.text = '已提交';
};
```

直接给属性赋值，会把原来的更新函数替换成恒返回新值的更新函数。这适合“这次操作就是要成为这个状态”的场景；如果属性还需要随着其他内容持续变化，原本的动态关系就会被覆盖。

多个组件共同依赖一个状态，或者之后还需要来回切换时，通常修改状态更方便。例如点击“解析”按钮时，只把状态中的当前页签设为 `'inspect'`；面板是否显示、按钮是否选中，由读取当前页签的更新函数自动推出。共享状态可以放在一个不参与显示的普通组件对象里，让它的字段成为可追踪的属性，例如项目示例中的 `stateApp`；只读数据也可以留在普通 JavaScript 变量中。

选择哪种写法，主要看这次改动是重新定义一个属性，还是改变它所依赖的来源。涉及长期响应关系时，优先修改状态；只影响本次操作的局部内容时，直接修改组件属性也是自然的选择。

更新函数需要指向正在求值的那个组件自身时，使用第一个参数 `self`：

```js
badge.x = (self) => centerInX(card, self);
```

直接写 `badge` 会始终指向那个特定的变量；写 `self` 则在组件被复制后指向副本自己。

## 条件和样式成组写

普通状态和窄屏状态只差几个属性时，直接用普通对象描述那套差异，而不是每条属性各写一个三元表达式；需要命名或复用这份属性集合时再用 `Style`：

```js
const labelTitle = new Text({
  text: 'Rotor',
  fontSize: 48,
})
.setStyleWhen(
  isViewportNarrow,
  { x: (self) => centerInX(header, self), fontSize: 32 },
  { x: 24, fontSize: 48 },
);
```

只有一个组件需要切换时，让条件样式直接跟在创建链上。多个组件需要一起切换时，把目标数组和样式交给全局 `setStyleWhen(targets, condition, styleNarrow, styleNormal)`；目标也可以是另一个 `Style`。

多个组件需要一起切换时，把目标写成数组。需要跨位置复用的属性集合放进普通对象、`Style` 类或其派生类；整组需要一起显示、隐藏时用 `Group + setVisibleWhen`。普通对象和 `Style` 都描述一组属性，`Group` 描述一组组件的集体显隐，它们都不是用来承载布局的容器。

连续创建一组独立组件时，可以用 `group.startCollect()` 自动收集之后创建的组件，再用 `group.endCollect()` 结束。调用另一个组的 `startCollect()` 会结束上一段，因此一个 `Group` 也可以直接充当页面组。跨页常驻或共享的组件不要放进任何页面组，或者放进独立的共享组。成员可以用 `group.remove()` 单独移出，整组可以用 `group.disband()` 解散而不销毁组件，也可以用 `group.destroyMembers()` 一并销毁成员；组件销毁时会自动脱离所有所属组。

## 位置变化交给浏览器补间

需要让位置或旋转变化平滑发生时，直接对组件调用 `animate()`。逻辑坐标、角度和依赖公式立即更新到目标值，浏览器只负责把画面从当前状态补间过去：

```js
boxCard.animate(
  {
    x: () => viewport.w() - boxCard.w() - 24,
    rotation: 15,
  },
  { duration: 300, easing: 'ease-out' },
);
```

`labelTag.x = () => boxCard.x() + boxCard.w() + 12` 这类公式依赖会自动跟着目标使用同一段过渡，不需要给每个跟随组件再写一遍动画。`x`、`y`、`rotation` 会补间；尺寸、颜色、旋转支点等属性立即更新。默认时长是 `300` 毫秒，也支持直接调整 `duration` 和 `easing`。

## 复用按需要出现

页面本身通常只需要模块级组件、变量和普通函数，不必先包成类。

只有确实会重复创建、并且内部包含多个组件的界面单元，才封装成普通 JavaScript 类，例如标准库的 `Button` 或用户自定义的 `ProjectCard`。只重复计算一个值时写普通函数；一组一次性属性写普通对象，需要命名、继承或复用外观时写 `Style`；只需要一起显隐或批量改样式时用 `Group` 或数组。

不要为了模仿 DOM 的父子结构预先创建空容器。只有真正显示背景、边框、文字，或者本身需要充当定位参考的组件才值得存在。

## 按阅读页面的方式组织代码

- 同一个组件的创建、定位和样式尽量放在一起；不同组件之间留一个空行，让代码按页面结构阅读，而不是按调用顺序阅读。
- 对象创建顺序不决定布局顺序，只决定当前位置能否引用到它。可以先写顶栏、主面板这类定位参考，再写依赖它们的内部组件。
- 链式调用从创建表达式直接开始：普通组件直接接定位方法，组合组件从 `.box` 接；续行与创建语句保持同一缩进，不额外缩进。无关的配置仍放在创建选项或独立赋值里。
- 变量和组件名先说明“它是什么”，再补充修饰词，例如 `boxHeader`、`labelTitle`、`buttonCopyOutput`；普通函数以动词开头，例如 `getPageWidth`、`setVisibleWhen`、`createTabButton`，判断函数使用 `is` 开头。

## 避免硬翻译原生写法

把原生页面翻译成 Stump 时，下面这些写法通常说明还在描述浏览器，而不是描述页面：

| 硬翻译写法 | 更直接的页面描述 |
| --- | --- |
| 先创建透明定位壳，再把真实面板放进去 | 直接让真实面板作为 `insideLeft()`、`below()`、`centerInY()` 的参考对象 |
| `y: () => head.y() + (head.h() - label.h()) / 2` 模拟居中 | `label.centerInY(head)` |
| 从父面板宽度里再次减边框、间距和分隔条来算子组件宽度 | `w: () => rightEdge(panel, -1) - output.x()`，让宽度来自实际左右边缘 |
| 每条属性分别写普通状态和窄屏状态的三元表达式 | `setStyleWhen(target, condition, styleNarrow, styleNormal)` 一次切换整份差异样式 |
| 为了维持布局而复制 DOM 的父子容器 | 只保留真正显示的组件和定位参考；只需要一起显隐时用 `Group` |

写完后可以检查一遍：一行代码能否直接用页面语言读出来；修改一个间距、宽度或状态时，是否只需要改一处关系描述。如果某段代码主要在补偿浏览器边框、层叠或父子流式布局，它通常还可以继续改写成更直接的 Stump 关系。
