# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- 独立开发者 / 学生：碎片时间刷 GitHub 开源项目、找技术选型，诉求是快速看懂、一眼判断值不值得试。
- 技术选型者：找替代品、横向对比，诉求是信号可查、试完有记录。
- 开源作者（被收录方）：MVP 不服务其侧功能（认领/回复不进 MVP）。

## Product Purpose

「像刷小红书一样发现值得用的开源项目，并把它真的用起来、记下来。」双列瀑布流刷 GitHub 开源项目，把「刷到」推进到「加入待试用 → 填写结构化试用记录 → 统计消化率」的落地闭环。成功 = 北极星指标「周试用记录完成数」（本周提交且 worked≠null 的记录数）。

## Positioning

xiaogit（小Git书）验证了「Git 版小红书」形态，但没有落地闭环（收藏吃灰）。GitNote 做 xiaogit 做不了的第一件事：**落地闭环**——结构化「试用记录」是与 xiaogit 的唯一本质差异，营销口径统一为「刷完能落地」。零后端、本地优先，可 fork 白嫖部署。

## Operating Context

- 纯静态站点 + GitHub 公开 API（匿名调用），全部数据存本机 IndexedDB，不注册、不上传。
- 部署：fork 仓库 + 开启 GitHub Pages 即上线；构建产物为单文件 `docs/index.html`。
- 匿名 API 限额约 60 次/小时：全量缓存（TTL 10 分钟），限额耗尽降级本地预置快照。
- 核心链路：浏览 → 详情判断 → 加入待试用 → 试用记录 → 完成沉淀（含「不值得试 → 屏蔽 → 继续刷」分支）。

## Capabilities and Constraints

- 发现流：瀑布流卡片（封面/标题/简介/信号条/行动按钮）、视图 Tab（发现/最新/我关注的标签）、筛选（语言/主题/更新时间/最低 Star/许可证）、换一批、`/` 聚焦搜索、方向键浏览。
- 项目详情：信号条、README 命令解析一键复制、原始 README（相对路径重写 raw URL）、可选 AI 摘要/翻译（用户自备 DeepSeek 密钥，仅存内存；不填密钥时全部核心功能可用）。
- 落地闭环：收藏/屏蔽/不感兴趣、待试用清单（优先级：本周/稍后/再说）、试用记录模板（安装方式/是否跑通/卡点/上手时长/结论/一句话评价/评分）与状态流转（待试用→试用中→已完成/已放弃，放弃需填原因）。
- 我的页：收藏/待试用/试用记录/统计（消化率 = 已完成 / 已加入，全部本地计算）。
- 设置与隐私：行为记录、个性化排序**默认关闭**（未确认前不写任何 activity）；数据导出、一键清除；首次进入弹隐私确认 + 新手引导。
- 分享：复制仓库地址 / 复制 Agent 安装提示词；试用记录导出 Markdown/JSON。
- 硬约束：零后端、单文件构建（Vite6 + TS + vite-plugin-singlefile，`npm run build` = tsc --noEmit && vite build）、数据模型 7 表（xgit_settings/projects/collections/trylist/trylog/blocks/activity）、单页 ≤2MB(gzip)。
- Out of scope（MVP）：账号体系、云同步、跨用户社区、信号引擎、自然语言榜单、作者认领、移动原生 App。

## Brand Commitments

- 产品名 **GitNote**，定位语「Git 版小红书」，口径「刷完能落地」。
- 全中文 UI 文案与注释。
- 用户钉定视觉参考：https://bigww41.github.io/xiaogit/ 的设计语言（本次改版仅取设计语言：配色/字体/圆角/卡片风，布局结构保持现状）。

## Evidence on Hand

- 产品需求文档：[d:\AI_Work\GitNote-MVP-PRD.md](file:///d:/AI_Work/GitNote-MVP-PRD.md)（v1.0，功能/数据模型/指标/验收标准的真值来源）。
- 24 个编辑精选项目预置快照（中文标题+简介+标签），src/data/snapshot.ts。
- M0–M3 已交付并通过 tsc/单测/浏览器冒烟；DSH/WorkBuddy/TRAE 插件包在 release/。
- xiaogit 参考站实测截图记录（顶栏/左导航/分类标签/瀑布流卡片细节）。
- **不存在**：真实用户数据、社区内容、试用记录样本、媒体报道——未来工作不得虚构。

## Product Principles

1. **零后端、可白嫖部署**：fork + GitHub Pages 即上线，成本趋近于零。
2. **本地优先与隐私默认关**：数据不出本机；行为记录默认关闭，信任是产品被接受的前提。
3. **可行动卡片**：每张卡片都能直接行动（Star/复制安装命令/加入待试用），不做「看完就划走」的卡片。
4. **信息诚实**：AI 摘要显式标注、README 原文可核对、信号只展示可验证事实。
5. **落地闭环优先**：一切取舍向「周试用记录完成数」倾斜。

## Accessibility & Inclusion

- 深色/浅色主题（prefers-color-scheme）。
- 键盘可达：`/` 聚焦搜索、方向键浏览/切项目、Esc 关闭详情、Tab 焦点环。
- 移动端响应式（瀑布流降单列），移动端手势（滑动返回详情）。
