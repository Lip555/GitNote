---
name: GitNote
description: 「Git 版小红书」开源项目发现与收藏沉淀——xiaogit 设计语言：浅灰地 + 白色大圆角卡片 + 玫红唯一强调 + 胶囊小件
colors:
  surface: "#F5F5F7"
  card: "#FFFFFF"
  surface-muted: "#ECECEF"
  text: "#212128"
  text-muted: "#6A6B73"
  border: "rgba(33, 33, 40, 0.10)"
  brand: "#FF2848"
  brand-strong: "#E01B3D"
  brand-strong-hover: "#C4162F"
  brand-soft: "#FFF0F2"
  brand-text: "#D81B44"
  pill-dark: "#202027"
  pill-dark-text: "#FFFFFF"
  ok-soft: "#E8F6EE"
  ok-text: "#0E7A45"
  warn-soft: "#FFF4E0"
  warn-text: "#A26806"
  danger-soft: "#FDEBE9"
  danger-text: "#D2352B"
  star: "#EFAA17"
  cover-mist: "#F1F1F4"
  cover-blush: "#FDEFF1"
  cover-cream: "#FFF4E4"
  cover-sky: "#EAF2FB"
  cover-mint: "#EAF6EF"
typography:
  display:
    fontFamily: "\"SF Pro Text\", \"PingFang SC\", system-ui, -apple-system, \"Segoe UI\", Roboto, sans-serif"
    fontSize: "26px"
    fontWeight: 600
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "\"SF Pro Text\", \"PingFang SC\", system-ui, -apple-system, \"Segoe UI\", Roboto, sans-serif"
    fontSize: "20px"
    fontWeight: 600
  title:
    fontFamily: "\"SF Pro Text\", \"PingFang SC\", system-ui, -apple-system, \"Segoe UI\", Roboto, sans-serif"
    fontSize: "16px"
    fontWeight: 600
    lineHeight: "22px"
  body:
    fontFamily: "\"SF Pro Text\", \"PingFang SC\", system-ui, -apple-system, \"Segoe UI\", Roboto, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: "22px"
  caption:
    fontFamily: "\"SF Pro Text\", \"PingFang SC\", system-ui, -apple-system, \"Segoe UI\", Roboto, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: "20px"
  label:
    fontFamily: "\"SF Pro Text\", \"PingFang SC\", system-ui, -apple-system, \"Segoe UI\", Roboto, sans-serif"
    fontSize: "12px"
    fontWeight: 400
rounded:
  radius: "12px"
  radius-card: "17px"
  radius-full: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
components:
  button-primary:
    backgroundColor: "{colors.brand-strong}"
    textColor: "#FFFFFF"
    typography: "{typography.body}"
    rounded: "{rounded.radius-full}"
    padding: "6px 15px"
  button-primary-hover:
    backgroundColor: "{colors.brand-strong-hover}"
    textColor: "#FFFFFF"
  button-secondary:
    backgroundColor: "{colors.card}"
    textColor: "{colors.text}"
    typography: "{typography.body}"
    rounded: "{rounded.radius-full}"
    padding: "6px 15px"
  button-secondary-hover:
    textColor: "{colors.brand-text}"
  button-ghost-danger:
    backgroundColor: "transparent"
    textColor: "{colors.text-muted}"
    typography: "{typography.body}"
    rounded: "{rounded.radius-full}"
    padding: "6px 15px"
  button-ghost-danger-hover:
    textColor: "{colors.danger-text}"
  input-search:
    backgroundColor: "{colors.surface-muted}"
    textColor: "{colors.text}"
    rounded: "{rounded.radius-full}"
    padding: "9px 16px"
  input-search-focus:
    backgroundColor: "{colors.card}"
  nav-pill-active:
    backgroundColor: "{colors.brand-soft}"
    textColor: "{colors.brand-text}"
    rounded: "{rounded.radius-full}"
    padding: "6px 16px"
  tab-pill-active:
    backgroundColor: "{colors.pill-dark}"
    textColor: "{colors.pill-dark-text}"
    rounded: "{rounded.radius-full}"
    padding: "6px 16px"
  badge:
    backgroundColor: "{colors.surface-muted}"
    textColor: "{colors.text-muted}"
    typography: "{typography.label}"
    rounded: "{rounded.radius-full}"
    padding: "2px 11px"
  feed-card:
    backgroundColor: "{colors.card}"
    rounded: "{rounded.radius-card}"
  modal:
    backgroundColor: "{colors.card}"
    rounded: "{rounded.radius-card}"
    padding: "22px 24px"
  toast:
    backgroundColor: "{colors.pill-dark}"
    textColor: "{colors.pill-dark-text}"
    rounded: "{rounded.radius-full}"
    padding: "9px 18px"
---

# Design System: GitNote

## Overview

**Creative North Star: "「纸灰展厅里的玫红行动卡」"**

GitNote 的视觉世界是一间浅灰纸感的展厅：浅灰地（{colors.surface}）托起一张张白色大圆角卡片，玫红是全系统唯一被允许高声说话的颜色。它承接「像刷小红书一样刷开源项目」的内容愉悦感，但每张卡片都不是划走即忘的内容——封面右上角的星标徽章、卡片上的收藏星标与「复制命令」按钮，都在把「刷到」推向「收下来、用起来」。卡片既是内容，也是行动入口。

密度上系统刻意克制：卡片只承载标题、两行简介、信号条与收藏、复制命令两个行动按钮（封面另有不感兴趣），其余交给详情浮层；小件（按钮、标签、徽章、筛选、搜索框、命令条、Toast）一律胶囊化，深度只由软阴影和悬停轻抬表达，没有描边卡片、没有硬投影。封面用 5 种稳定 pastel 底色 × 3 档高度制造瀑布流的节奏与记忆点，同一项目永远得到同一张封面。

已确认的拒绝：拒绝 GitHub 结果页式的无性格灰列表；拒绝只换色不换质感的换皮；旧世界绿色 #0FDC78 工具风整体退场，系统内不再存在任何绿色强调。暗色模式不是另一套设计，而是同一套令牌在 `prefers-color-scheme: dark` 下的整体翻转（暗色值见 `.impeccable/design.json` 的 `extensions.darkOverrides` 与 `src/styles.css`）。

**Key Characteristics:**
- 浅灰地 + 白色 17px 圆角卡片 + 软阴影的三层底面关系，内容移除后仍可由「浅灰地 + 白圆角卡 + 玫红点」识别
- 玫红家族唯一强调：深玫红填充主行动、玫红描边/条形/焦点、浅粉底激活、玫红字点睛
- 一切小件胶囊化（999px）：按钮 / 标签 / 徽章 / 筛选 / 搜索 / 命令条 / Toast
- 双激活态胶囊：浅粉底玫红字（主导航）与深胶囊白字（视图 Tab / 分段选择）
- xiaogit 卡片语言：封面 = 作者名胶囊标签 + 玫红星标徽章 + 短名大字（5 pastel × 3 高度稳定映射）
- 交互语法：hover 卡片轻抬、弹窗 pop-in、toast 上滑，统一缓动 cubic-bezier(0.22, 1, 0.36, 1)

## Colors

调色板性格：大面积低饱和纸灰与白面，加一支果断的玫红，再配三对「浅底深字」语义色与一枚金黄星——除玫红外没有任何高饱和色参与布局。

### Primary
- **玫红（Rose）**（#FF2848）：品牌强调的本体。用于控件 hover 描边、搜索框聚焦描边、统计条形、blockquote 左条、链接 hover、Logo 点、光标与文本选区（18% 透明度）。
- **深玫红（Deep Rose）**（#E01B3D）：承载白字的玫红填充。主行动按钮（每处唯一的 CTA，如设置页「保存令牌」）、星标徽章、复选框 accent、焦点环；一屏内玫红填充只允许出现在主行动上。
- **深玫红-hover（Deep Rose Hover）**（#C4162F）：主行动按钮 hover 填充加深，白字对比 5.99:1；暗色沿用同值。
- **浅粉底（Rose Wash）**（#FFF0F2）：主导航激活底色、提示条（notice）底色、AI 摘要面板底色——玫红的"软"形态。
- **玫红字（Rose Ink）**（#D81B44）：浅粉底与白底上的玫红文字：激活导航、链接 hover、AI 面板注记、README 链接。

### Neutral
- **浅灰地（Paper Ground）**（#F5F5F7）：body 背景，展厅地面；永不承载文字。
- **卡面白（Card White）**（#FFFFFF）：卡片、顶栏、弹窗、行卡、统计块的统一面。
- **灰槽底（Muted Trough）**（#ECECEF）：输入/搜索/命令条/代码块的填充底与徽章/chip 的默认底；只做底不做字。
- **墨黑字（Ink）**（#212128）：主文字、标题、封面标签字。
- **灰次字（Muted Ink）**（#6A6B73）：简介、元信息、标签、占位符、说明文字；正文只有这两档灰。
- **淡墨描边（Hairline）**（rgba(33, 33, 40, 0.10)）：可交互控件的细边框与分隔线；卡片不用描边。
- **深胶囊（Dark Pill）**（#202027）：内容 Tab / 分段按钮激活底、Toast 底——与浅粉激活并行的第二套激活语言。
- **胶囊白字（Pill White）**（#FFFFFF）：深胶囊与玫红填充之上的文字。

### Semantic
语义色永远成对使用「浅底 + 深字」：
- **成功对（ok）**（#E8F6EE / #0E7A45）：成功/完成类状态徽章与结论。
- **提醒对（warn）**（#FFF4E0 / #A26806）：需要注意的提醒类状态徽章与提示。
- **危险对（danger）**（#FDEBE9 / #D2352B）：危险/放弃类状态、表单错误、弱化危险按钮 hover。
- **星金（Star Gold）**（#EFAA17）：星标与评分星，全系统唯一允许的第三色相。

### Cover Pastels
封面 5 种稳定 pastel 底色，按项目 id 定映射、不随机：**雾灰**（#F1F1F4）、**浅绯**（#FDEFF1）、**奶油**（#FFF4E4）、**晴蓝**（#EAF2FB）、**薄荷**（#EAF6EF）；暗色下各自换成同色相深底（见 sidecar `darkOverrides`）。

### Named Rules
**The One Voice Rule.** 玫红家族只出现在主行动、品牌点、激活态与焦点上；任何一屏玫红面积 ≤10%，稀缺即辨识度。
**The Two-Gray Rule.** 正文只有两档灰（#212128 / #6A6B73）；不允许第三档「正文灰」稀释层级，#ECECEF 只做底不做字。
**The Soft-Bg-Dark-Text Rule.** 语义色必须成对出现：-soft 浅底 + -text 深字；禁止用 soft 做文字，也禁止用 text 做大面积底。
**The Theme-Flip Rule.** 暗色不是新配色：组件只引用 `var()` 令牌，靠 `@media (prefers-color-scheme: dark)` 整套翻转；不为暗色手写第二套组件样式。

## Typography

**Display Font:** SF Pro Text / PingFang SC 系（`"SF Pro Text", "PingFang SC", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`）
**Body Font:** 同上（单一字族）
**Label/Mono Font:** 命令与代码用 `ui-monospace, monospace`（仅代码场景）

**Character:** 单一无衬线字族贯穿全系统，靠字号与两档灰阶分层；字面克制、中性，把性格让给玫红与封面。数字（星数、统计、计数）一律 tabular-nums。

### Hierarchy
- **Display**（600，26px，letter-spacing -0.02em）：封面短名大字，居中、82% 不透明度、单行省略号截断。
- **Headline**（600，20px）：详情浮层标题、Logo（letter-spacing -0.01em）。
- **Title**（600，16px/22px）：卡片标题、行卡标题（15px 变体）。
- **Body**（400，15px/22px）：全局正文基线（body 直接挂 400 15px/22px），按钮与输入继承。
- **Caption**（400，13px/20px）：卡片简介（2 行截断）、说明文字、AI 摘要正文。
- **Label**（400，12px）：徽章、信号条、封面标签/星徽、统计标签、计数器、时间戳。

### Named Rules
**The One Family Rule.** 只用 SF Pro Text / PingFang SC 一族；不引入衬线体或第二无衬线做展示字，展示层级由 26px 封面大字承担。
**The Three-Weight Rule.** 字重只用 400 / 500 / 600（500 仅用于激活态与 CTA）；不出现 300、700+。

## Layout

空间模型：单列居中容器（max-width 1080px、左右 padding 16px、底部 32px）内装双列瀑布流——CSS 多列布局（`columns: 2`，列间距 14px），卡片 `break-inside: avoid`，卡片间距 14px，是全系统唯一的列式结构。设置页收窄到 720px 单列（卡片间距 16px）；统计用 `auto-fill, minmax(140px, 1fr)` 自适应网格。

间距节奏为 4 / 8 / 12 / 14 / 16 / 24 的小步快频（对应 frontmatter `spacing` 五档 + 14px 瀑布流节奏）：4px 用于星与信号条内隙，8px 用于按钮/标签间隙，12px 用于卡片内容边距与面板内距，14px 用于瀑布流列/卡间距，16px 用于页面边距与行卡间隙，24px 用于弹窗内距与页脚留白。信息密度偏高但留白均匀，卡片内部靠 12/14px 边距自成一体。

浮层规格：通用弹窗 560px（内距 22px 24px，关注标签面板 600px）、详情浮层 860px（内距 26px 30px，遮罩上留 40px 可滚动）、灯箱全屏。顶栏为浮在浅灰地上的白色圆角条（内距 14px 20px），可换行；搜索框 `flex: 1 1 260px`。

### Named Rules
**The Single-Breakpoint Rule.** 响应式只认 640px 一个断点：瀑布流降单列、行卡纵向堆叠、表单双列降单列、统计网格降单列、浮层内距收缩到 12/16px；不为中间尺寸发明新布局。

## Elevation & Depth

系统是「软影分层」的混合式：面与面的深度由一档环境软阴影 + 地面色差表达，交互再叠加位移与影深。没有硬投影、没有彩色投影、没有描边卡片。遮罩层（半透明墨色）与灯箱（近黑 88%）承担浮层与内容的纵深切割。

### Shadow Vocabulary
- **卡面软影**（`box-shadow: 0 1px 2px rgba(33, 33, 40, 0.05), 0 12px 28px -18px rgba(33, 33, 40, 0.18)`）：一切静止面板——卡片、行卡、统计块、设置卡、顶栏。
- **悬停抬影**（`box-shadow: 0 2px 4px rgba(33, 33, 40, 0.06), 0 20px 40px -18px rgba(33, 33, 40, 0.26)`）：卡片 hover，同时 `translateY(-2px)` 轻抬，0.24s 缓动。
- **浮层投影**（`box-shadow: 0 24px 64px -24px rgba(33, 33, 40, 0.32)`）：弹窗、详情浮层、Toast——系统内最大投影，只给浮起的东西。

### Named Rules
**The Lifted-On-Touch Rule.** 静止面只有卡面软影一档；影深变化只由交互触发（hover 轻抬 -2px + 抬影，弹窗 pop-in 用浮层投影），不允许静态堆叠多层阴影制造纵深。

## Shapes

形态语言三档圆角，别无他物：**12px**（弹窗内输入框、信号块、AI 面板、README 内件、灯箱图片）、**17px**（卡片、行卡、弹窗、统计块、设置卡、顶栏——一切"面板"）、**999px 胶囊**（按钮、标签、徽章、筛选选择器、搜索框、命令条、Toast、滚动条拇指——一切"小件"）。边框只有一种发丝线（{colors.border}），用于可交互控件与分隔（含虚线批次分隔线）；封面 `overflow: hidden` 顶满卡片上缘，封面自身的圆角由卡片裁切而来。

### Named Rules
**The Three-Radius Rule.** 圆角只有 12 / 17 / 999 三档；新组件从三档中选，不发明中间值（README 正文内件 6px 为既有内容特例，不外溢）。
**The Pill Rule.** 一切小件胶囊化：凡是"可点、可选、可标注"的元素都用 999px，胶囊是系统的触觉签名。

## Components

组件性格一句话：**温软的胶囊、果断的玫红**——静态柔和，行动明确。

### Buttons
- **Shape:** 一律胶囊（999px），内距 6px 15px（卡片行动区 5px 13px、字号 13.5px）。
- **Primary:** 深玫红填充白字（{colors.brand-strong} / #FFFFFF，font-weight 500，无描边）；hover 填充加深至 {colors.brand-strong-hover}（#C4162F，白字 5.99:1）；只用于每处唯一的主行动（如设置页「保存令牌」、关注标签「添加」）。
- **Hover / Focus:** 状态过渡 0.18s 统一缓动；`:active` 轻压 `scale(0.97)`；`:focus-visible` 玫红焦点环（2px {colors.brand-strong}，offset 2px）。
- **Secondary / Ghost:** 白底细边胶囊，hover 边框转玫红 + 字转玫红字；**Ghost-danger**（不感兴趣/删除）无边框灰字，hover 才转危险红字——危险永远弱化呈现，不用红填充。

### Chips / Badges
- **Style:** 12px 胶囊，灰槽底灰字为默认；语义徽章按「浅底深字」三对上色（warn=提醒、ok=成功、danger=危险 等）。
- **State:** 无选中态；分段选择器（seg-btn）是其可点变体——默认白底细边，激活转深胶囊白字。

### Cards / Containers
- **Corner Style:** 17px（{rounded.radius-card}），`overflow: hidden`。
- **Background:** 卡面白（{colors.card}）浮于浅灰地。
- **Shadow Strategy:** 卡面软影；hover 轻抬 -2px + 抬影（见 Elevation）。
- **Border:** 无。
- **Internal Padding:** 内容边距 12/14px；封面顶满上缘不内缩。
- **封面（Signature）:** 三件套——左上作者名胶囊标签（半透明白底 92%、墨字、12px）、右上玫红星标徽章（深玫红底白字、「★ 1.2k」式 tabular-nums）、居中短名大字（Display 26px）。高度三档：186px（id%3==0）/ 150px（默认）/ 118px（id%3==2）；底色 5 pastel 按 id%5 稳定映射。
- **正文结构:** 标题（Title，hover 转玫红字）→ 简介（Caption，2 行截断，空态「暂无简介」）→ 信号条（Label：作者/语言/许可证/更新时间，行尾收藏星标）→ 行动按钮行（复制命令）。

### Inputs / Fields
- **Style:** 单行输入/搜索为胶囊（灰槽底、无边或细边）；多行与表单输入为 12px 圆角、灰槽底、细边。
- **Focus:** 描边转玫红 + 底转白（不发光晕）；全局 `:focus-visible` 玫红焦点环。
- **Error / Disabled:** 错误文字用 danger-text；按钮 disabled 透明度 0.55、撤 hover 效果。

### Navigation
- **Style:** 顶栏白色 17px 圆角条（Logo「GitNote·小Git书」+ 玫红点 + 胶囊搜索 + 主导航）。
- **主导航激活:** 浅粉底玫红字（{colors.brand-soft} / {colors.brand-text}，font-weight 500）；hover 仅字色转深。
- **视图 Tab / 我的子导航激活:** 深胶囊白字（{colors.pill-dark} / {colors.pill-dark-text}）；hover 仅字色转深。
- **Mobile:** 顶栏 flex-wrap 自然换行，无独立移动导航。

### Modal / Toast（浮层语言）
- 弹窗与详情浮层：白面 17px 圆角 + 浮层投影 + `pop-in`（0.26s，自 `translateY(12px) scale(0.985)` 弹入）；遮罩为半透明墨色（45%/50%）。
- Toast：深胶囊白字、底部居中、`toast-in`（0.28s，自下方 10px 上滑）、浮层投影。
- 弹窗关闭钮：无边框大字符（22–24px），hover 只转字色。

### Named Rules
**The Action-Inline Rule.** 每张卡片自带行动按钮行与收藏星标，行动入口常驻卡片；不做「看完就划走」的纯内容卡——卡片的职责是把浏览推进为行动。

## Do's and Don'ts

### Do:
- **Do** 主行动一律深玫红填充白字胶囊（#E01B3D），hover 加深至 #C4162F（白字 5.99:1）；每屏/每卡只保留一个玫红填充按钮。
- **Do** 激活态分两套胶囊各司其职：导航=浅粉底玫红字（#FFF0F2 / #D81B44），内容 Tab/分段=深胶囊白字（#202027 / #FFFFFF）。
- **Do** 语义状态成对用浅底深字（ok / warn / danger 三对），徽章 12px 胶囊呈现。
- **Do** 交互统一缓动 `cubic-bezier(0.22, 1, 0.36, 1)`：状态切换 0.18s、卡片悬停 0.24s、弹窗 pop-in 0.26s、toast 上滑 0.28s。
- **Do** 数字信息（星数、统计、计数）用 tabular-nums；焦点环 2px 玫红 + 2px offset。
- **Do** 封面底色/高度按项目 id 稳定映射（5 pastel × 3 档），同一项目永远同一张封面。

### Don't:
- **Don't** 使用旧世界绿色（#0FDC78 及任何工具风绿色强调）——已整体退场，系统内不设绿色。
- **Don't** 给卡片加描边或硬投影/彩色投影；深度只靠软阴影与悬停轻抬。
- **Don't** 把玫红铺成大面积背景或用于长正文；它只做主行动与点睛。
- **Don't** 引入第三档正文灰、第二字族或 400/500/600 之外的字重。
- **Don't** 圆角离开 12 / 17 / 999 三档（README 正文内件 6px 为既有特例，不外溢到产品 UI）。
- **Don't** 为暗色手写第二套组件样式或沿用亮色硬编码色值；翻转 `@media (prefers-color-scheme: dark)` 令牌即可（封面标签半透明白胶囊为既有双主题例外）。
