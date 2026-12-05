# 暮湾词笺 (Muwan Vocab)

一款专为 **iPhone 与 iPad** 打造的温润护眼英语单词学习 PWA（Progressive Web App），零外部运行时依赖，支持离线运行、每日 Markdown 一键导入与 **GitHub Gist** 跨设备自动同步。

## 核心特性

- **3D 翻转词卡 & 拼写测验**：正面展示单词、音标与美/英发音，背面展示中文释义、高亮例句与例句朗读；拼写测验支持听音拼写、慢速 `0.75x` 朗读、线索提示与逐字母纠错。
- **每日单词一键导入**：粘贴 Markdown 编号列表、表格或纯文本即可实时容错解析并预览，确认后自动按本地日期生成今日词单并立即开背。
- **GitHub Gist 跨设备自动同步**：应用启动及从后台切回前台（`visibilitychange`）自动拉取最新数据；本地改动 1.5 秒防抖自动推送；基于 `updatedAt` / `statusUpdatedAt` 时间戳合并，防止 iPhone 与 iPad 互相覆盖进度；离线照常学习，联网自动补推。
- **iPhone & iPad 原生级 PWA 体验**：完整 `manifest.json`、Service Worker 离线缓存、180×180 `apple-touch-icon`、灵动岛/底部安全区 `env(safe-area-inset-*)` 适配、浅色（汐纸）/深色（夜泊）跟随系统或手动切换。

## 本地运行与构建

```bash
# 运行单元测试（解析器与 Gist 时间戳合并）
npm test

# 构建 dist/ 发布包（自动校验资源并更新 SW 缓存哈希）
npm run build

# 本地预览
npm run preview
# 访问 http://localhost:4173
```

## 部署到 GitHub Pages

1. 新建 GitHub 仓库并将本项目推送至 `main` 分支。
2. 在仓库 `Settings → Pages` 中：
   - **方式 A（推荐，GitHub Actions）**：将 Source 设为 **GitHub Actions**，推送后自动运行测试、构建 `dist/` 并发布。
   - **方式 B（零构建直出）**：将 Source 设为 **Deploy from a branch** → 选择 `main` 分支与 `/ (root)` 目录保存即可（项目已全部采用相对路径并内置 `.nojekyll`）。
3. 在 iPhone / iPad Safari 中打开部署后的 HTTPS 网址，点击底部/顶部的「分享」图标 → 选择 **「添加到主屏幕」** 即可全屏离线使用。
