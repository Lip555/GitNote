# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- 独立开发者 / 学生：碎片时间刷 GitHub 开源项目、找技术选型，诉求是快速看懂、一眼判断值不值得收藏。
- 技术选型者：找替代品、横向对比，诉求是信号可查、收藏有沉淀。
- 开源作者（被收录方）：MVP 不服务其侧功能（认领/回复不进 MVP）。

## Product Purpose

「像刷小红书一样发现值得用的开源项目，并把它收下来、用起来。」双列瀑布流刷 GitHub 开源项目，把「刷到」推进到「看懂 → 收藏/复制命令 → 回访使用」的落地闭环。成功 = 北极星指标「周收藏数」（本周新增收藏的项目数）。

## Positioning

xiaogit（小Git书）验证了「Git 版小红书」形态，但刷完难沉淀（收藏吃灰）。GitNote 补上「刷得懂、管得住」：**卡片中文简介**（README 有中文页优先取其中文简介）与**可沉淀的个人管理**（收藏/关注标签/屏蔽、数据可导出），营销口径统一为「刷完能落地」。本地优先，GitHub 登录后可云同步。

## Operating Context

- Web 单文件前端 + 轻量 Node 服务端（FunctionWeb 同源部署 gitnote.traesite.cn）：GitHub 公开 API 可经 /gh 代理（服务端共享只读令牌），GitHub OAuth 登录后开启云同步（白名单：收藏、关注标签、筛选偏好）。
- 部署：Web 构建产物为单文件 `docs/index.html`，与服务端同源部署；静态镜像可纯本地运行（不支持登录与云同步）。
- API 限额：登录态走服务端代理，本地模式匿名约 60 次/小时；全量缓存（TTL 10 分钟），限额耗尽降级本地预置快照。
- 核心链路：浏览 → 详情判断 → 收藏/复制命令（含「不感兴趣 → 屏蔽 → 继续刷」分支）。

## Capabilities and Constraints

- 发现流：瀑布流卡片（封面/标题/简介/信号条/行动按钮）、视图 Tab（发现/最新/我关注的标签）、筛选（语言/主题/更新时间/最低 Star/许可证）、换一批、`/` 聚焦搜索、方向键浏览；卡片简介优先取项目 README 中文页（README.zh-CN.md、简体中文链接等）的中文简介，无中文页时回落仓库描述/编辑简介（可选 AI 翻译）。
- 项目详情：信号条、README 命令解析一键复制、原始 README（相对路径重写 raw URL）、可选 AI 摘要/翻译（用户自备 DeepSeek 密钥，仅存内存；不填密钥时全部核心功能可用）。
- 行动与沉淀：收藏/取消收藏、屏蔽/不感兴趣、关注标签（内置标签库 + 自定义，「我关注的」聚合流）、复制克隆命令。
- 我的页：收藏列表（可取消）、统计（累计收藏 + 按语言分布，全部本地计算）。
- 设置与隐私：行为记录、个性化排序**默认关闭**（未确认前不写任何 activity）；数据导出、一键清除；首次进入弹隐私确认 + 新手引导。
- 分享与导出：复制仓库地址 / 复制 Agent 安装提示词；导出全部数据（JSON 备份）与推荐脚本（gitnote-recommend.mjs）。
- 硬约束：Web 单文件构建（Vite6 + TS + vite-plugin-singlefile，`npm run build` = tsc --noEmit && vite build）、数据模型 5 表（xgit_settings/projects/collections/blocks/activity）、单页 ≤2MB(gzip)。
- Out of scope（MVP）：自建账号体系、跨用户社区、信号引擎、自然语言榜单、作者认领、移动原生 App。

## Brand Commitments

- 产品名 **GitNote**，定位语「Git 版小红书」，口径「刷完能落地」。
- 全中文 UI 文案与注释。
- 用户钉定视觉参考：https://bigww41.github.io/xiaogit/ 的设计语言（本次改版仅取设计语言：配色/字体/圆角/卡片风，布局结构保持现状）。

## Evidence on Hand

- 产品需求文档：[d:\AI_Work\GitNote-MVP-PRD.md](file:///d:/AI_Work/GitNote-MVP-PRD.md)（v1.0，功能/数据模型/指标/验收标准的真值来源）。
- 36 个编辑精选项目预置快照（编辑撰写中文简介），packages/core/src/data/snapshot.ts。
- M0–M3 已交付并通过 tsc/单测/浏览器冒烟；DSH/WorkBuddy/TRAE 插件包在 release/。
- xiaogit 参考站实测截图记录（顶栏/左导航/分类标签/瀑布流卡片细节）。
- **不存在**：真实用户数据、社区内容、媒体报道——未来工作不得虚构。

## Product Principles

1. **零后端、可白嫖部署**：fork + GitHub Pages 即上线，成本趋近于零。
2. **本地优先与隐私默认关**：数据不出本机；行为记录默认关闭，信任是产品被接受的前提。
3. **可行动卡片**：每张卡片都能直接行动（收藏/复制克隆命令），不做「看完就划走」的卡片。
4. **信息诚实**：AI 摘要显式标注、README 原文可核对、信号只展示可验证事实。
5. **落地闭环优先**：一切取舍向「刷到 → 收藏沉淀」（北极星「周收藏数」）倾斜。

## Accessibility & Inclusion

- 深色/浅色主题（prefers-color-scheme）。
- 键盘可达：`/` 聚焦搜索、方向键浏览/切项目、Esc 关闭详情、Tab 焦点环。
- 移动端响应式（瀑布流降单列），移动端手势（滑动返回详情）。
