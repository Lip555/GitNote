# GitNote · 小Git书

> 像刷小红书一样发现值得用的开源项目，并把它收下来、用起来。

双列瀑布流刷 GitHub 开源项目，把「刷到」推进到「看懂 → 收藏/复制命令 → 回访使用」的落地闭环。

**在线体验**：[gitnote.traesite.cn](https://gitnote.traesite.cn)

## 功能

- **发现流**：瀑布流卡片（封面/中文简介/信号条/行动按钮），无限滚动加载，「换一批」（新批次排前 +「上次看到这里」分隔条），支持筛选（语言/更新时间/最低 Star/许可证）
- **两大类 + 标签**：极客码农 / 新手小白 / 我关注的，组内「全部」按批轮换组内话题，两个大类内容互不重叠
- **模糊搜索**：用自然语言提问，自动匹配推荐最佳项目并附上能力讲解
- **榜单**：涨星榜（日/周/月切换，本机观测差分，不外推不估算）+ 新锐榜
- **可行动卡片**：收藏、复制 git clone 命令、项目链接、屏蔽/不感兴趣——不做「看完就划走」的卡片
- **卡片中文简介**：优先取项目 README 中文页（README.zh-CN.md、简体中文链接等）的中文简介，无中文页时回落仓库描述
- **AI 接口**：内置 11 家大模型预设（DeepSeek、小米 MiMo、通义千问、智谱 GLM、Kimi、豆包、OpenAI、Gemini、Claude、Grok、Ollama 本地），支持连通性测试；不配密钥时全部核心功能可用
- **本地优先**：数据存本机（收藏/关注/屏蔽/设置），支持 GitHub 登录云同步；行为记录默认关闭
- **体验**：深色/浅色主题、手机端响应式、`/` 聚焦搜索、方向键浏览、Esc 关闭详情

## 快速开始

```bash
npm install

npm run dev        # 前端开发（Vite）
npm run build      # 构建：tsc 类型检查 + 打包 → docs/index.html 单文件
npm run preview    # 本地预览构建产物
npm run api        # （可选）本地轻量服务端
```

构建产物是单文件 `docs/index.html`（脚本与样式全内联），fork 后开 GitHub Pages 指向 `docs/` 即可免费上线；纯静态运行时登录与云同步不可用，其余功能不受影响。

## 仓库结构

```
apps/web          # 单文件前端（Vite 6 + TypeScript）
packages/core     # GitHub/AI API、数据模型、编辑精选快照、分类与榜单
services/api      # 轻量 Node 服务端（/gh 代理、GitHub OAuth 云同步）
docs/index.html   # 构建产物（单文件，可直接静态部署）
release/          # 插件包
PRODUCT.md        # 产品定义与原则
DESIGN.md         # 设计规范
```

## 开发说明

- Web 单文件为硬约束：`npm run build` = `tsc --noEmit && vite build`（vite-plugin-singlefile），产物 ≤2MB(gzip)
- 数据模型 5 表（xgit_settings / projects / collections / blocks / activity），全部本地计算
- 36 个编辑精选项目预置快照（编辑撰写中文简介）：[packages/core/src/data/snapshot.ts](packages/core/src/data/snapshot.ts)，离线/限额耗尽时兜底展示
- API 限额：匿名约 60 次/小时，结果全量缓存；建议在设置中填入自己的 GitHub Token

## License

[MIT](LICENSE)
