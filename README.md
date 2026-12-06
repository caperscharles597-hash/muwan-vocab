# Venrin

一款专为 **iPhone 与 iPad** 打造的离线英语学习与 **SEEOS Inbox** 随手记录 PWA（Progressive Web App），零外部运行时依赖，支持每日 Markdown 一键导入、词笺笔记、GitHub Gist 跨设备自动同步，以及直通本机 SEEOS Inbox 的自动收信桥接。

## 核心特性

- **3D 翻转词卡 & 拼写测验**：正面展示单词、音标与美/英发音，背面展示中文释义、高亮例句、例句朗读与单条词笺笔记；拼写测验支持听音拼写、慢速 `0.75×` 朗读、线索提示与逐字母纠错。
- **每日单词一键导入**：粘贴 Markdown 编号列表、表格或纯文本即可实时容错解析并预览，确认后自动按本地日期生成今日词单并立即开背。
- **GitHub Gist 跨设备自动同步**：应用启动及从后台切回前台（`visibilitychange`）自动拉取最新数据；本地改动 1.5 秒防抖自动推送；基于时间戳独立合并词单、掌握状态与笔记，防止 iPhone 与 iPad 互相覆盖；兼容旧版 `muwan_vocab_data.json` 无损迁移至 `venrin_data.json`。
- **直通 SEEOS Inbox（零 Tailscale）**：一键汇总学习进度、词笺笔记或随手记录的日记/体会/想法，经私有 Gist 邮筒自动同步至本机 SEEOS Inbox。
- **iPhone & iPad 原生级 PWA 体验**：完整 `manifest.json`、Service Worker 离线缓存、180×180 `apple-touch-icon`、灵动岛/底部安全区 `env(safe-area-inset-*)` 适配、浅色/深色主题跟随系统或手动切换。

## 本地运行与构建

```bash
# 运行单元测试
npm test

# 构建 dist/ 发布包（自动校验资源并更新 SW 缓存哈希）
npm run build

# 本地预览
npm run preview
# 访问 http://localhost:4173
```

## 本机 SEEOS Inbox 自动收信桥接

```bash
bash scripts/install-seeos-bridge.sh
```
