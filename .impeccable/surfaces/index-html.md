---
version: 1
slug: "index-html"
primary_target: "index.html"
related_targets: []
---

# Surface: GitNote 单页应用（index.html）

Scope: 全部界面（发现流 / 我的 / 设置 / 详情浮层 / 试用记录弹窗）的视觉语言替换；布局结构保持现状。Visitor mode: Operate。

Audience & job: 独立开发者与技术选型者，碎片时间刷 GitHub 开源项目、判断值不值得试，把刷到的项目推进到待试用与试用记录。Action/task: 卡片上直接行动（收藏 / 加入待试用 / 复制命令 / 屏蔽），我的页完成状态流转与试用记录。Proof/content: 24 个编辑精选预置快照 + GitHub API 实时数据，信号条只展示可验证事实。Constraints: 零后端、数据本机、隐私默认关、键盘可达（/ 搜索、方向键、Esc）、响应式降单列、`npm run build` 单文件产物。

Chosen direction: xiaogit 设计语言（玫红 #FF2848、浅灰地 #f5f5f7、白色大圆角卡片、胶囊组件、深色激活胶囊、浅粉激活导航、PingFang SC 字系、封面上星标徽章）。Memorable moment: 卡片封面右上角的星标徽章 + 玫红「加入待试用」主按钮——刷到即可行动的小红书式卡片。

Unresolved: 无。

## Direction contract

THESIS: 把小红书式内容流「刷得爽」的物质感嫁接到落地闭环上——卡片既是内容也是行动入口；拒绝 GitHub 结果页式的无性格灰列表，也拒绝只换色不换质感的换皮。

OWN-WORLD: #f5f5f7 浅灰地、纯白 17px 圆角卡片（软阴影、悬停轻抬）、玫红 #FF2848 承担主行动与品牌强调、#202027 深色胶囊承担内容标签激活、#FFF0F2 浅粉 + 玫红字承担导航激活、#212128/#73747C 双灰阶文字、PingFang SC 系 15px 字阶、一切小件胶囊化（标签/徽章/筛选/按钮）、星标徽章浮于封面。内容移除后仍可由「浅灰地 + 白圆角卡 + 玫红点」识别。

STORY: 访客一眼认出这是刷开源项目的地方；相信信息诚实、数据本机；做出的动作是把项目加入待试用并最终填写试用记录——玫红主按钮就是这条路的起点。

FIRST VIEWPORT: 顶栏（Logo「GitNote·小Git书」+ 胶囊搜索框 + 发现/我的/设置胶囊导航，激活=浅粉底玫红字）；其下视图 Tab 行（激活=深色胶囊白字）与胶囊筛选行（末尾玫红「换一批」）；主体双列瀑布流卡片：圆角封面（repo 名标签 + 星标徽章 ★）、标题、灰色简介、信号条（语言·许可证·更新时间）、行动按钮行（加入待试用=玫红主按钮）。主行动位于卡片行动区与详情浮层行动区。

FORM: 小红书式双列内容瀑布流（内容卡片主导、行动内联）。seed: none (pinned)。钉定语句：「https://bigww41.github.io/xiaogit/ 参考这个网页做」「仅取设计语言：保持现有布局结构不变，只换配色、字体、圆角、卡片风（玫红品牌色 #FF2848、浅灰底 #f5f5f7、胶囊标签、大圆角卡片等）」。

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.
