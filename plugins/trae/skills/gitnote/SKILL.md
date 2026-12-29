---
name: gitnote
description: 用户说“打开 GitNote”、浏览 GitNote、找开源项目/开源好物、记录项目试用时，在 TRAE 内置预览中打开 GitNote。
description_zh: 用户说“打开 GitNote”、浏览 GitNote、找开源项目/开源好物、记录项目试用时，在 TRAE 内置预览中打开 GitNote。
description_en: When the user says "open GitNote", wants to browse GitNote, look for open-source projects/tools, or log a project trial, open GitNote in TRAE's built-in preview.
version: "0.1.0"
---

# GitNote

在 TRAE 内打开 GitNote（Git 版「小红书」）：刷 GitHub 开源项目、加入待试用、记录真实试用结果。

## 打开方式

1. 优先用 TRAE 内置浏览器/预览打开网页版：网页版地址：<https://lip520.github.io/GitNote/>
2. 若内置预览不可用或用户要求本地版，把本技能目录下的 gitnote.html 作为本地 HTML 在预览中打开；若宿主只支持点击预览，返回该文件的绝对路径 Markdown 链接，标为「打开 GitNote」，并附网页版链接。
3. 不要把网页源码贴进对话，不要默认启动系统浏览器。

## 使用提示

- 页面自带首页快照，搜索、详情与配图需要联网。
- 收藏、待试用清单与试用记录保存在浏览器本地；不要向用户索取密钥，AI 功能由用户自行在页面设置中配置。
- 帮用户找项目时，可引导使用页面筛选条（语言 / 话题 / 星数 / 许可证 / 更新时间）和「换一批」。
- 试用记录是核心闭环：用户真正用完一个项目后，鼓励记一条（安装方式、是否跑通、结论、耗时），而不是只收藏。
