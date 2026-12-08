# 🎄 黑金流光 · 3D 粒子圣诞树贺卡（挚友专属版）

纯静态、零编译、内置 Three.js 与电影级辉光依赖（**无外部 CDN 与谷歌字体阻塞，国内/海外均可秒开**），支持电脑大屏高画质交互与手机竖屏自适应浏览。

---

## 一、1 分钟修改专属文案（只需改 `config.js`）

用记事本、VS Code 或任意文本编辑器打开根目录的 **`config.js`**：

1. **修改称呼与署名**：
   - `recipientName`：改成朋友的称呼或昵称（页面内所有 `{recipient}` 会自动同步替换）。
   - `senderName`：改成你的署名。
   - `dateText`：信笺落款日期。
2. **修改树上 5 颗彩蛋星饰（`ornaments`）**：
   - 每一项可修改 `tag`（星语标签）、`title`（小卡标题）、`content`（正文）。
   - **可选配图**：如果想为某颗星饰放照片，将照片放进 `assets/` 文件夹，再把该项的 `image` 改成 `'./assets/你的照片.jpg'` 即可；留空 `''` 则自动呈现纯文字黑金卡片。
3. **修改主圣诞信笺与隐藏彩蛋（`letter`）**：
   - `paragraphs`：主信笺正文段落（每段占一行，可自由增减）。
   - `psUnlockedContent`：朋友点亮树上全部 5 颗星饰后，在信笺末尾解锁的隐藏 `P.S.` 寄语。
4. **背景音乐（`audio`）**：
   - 默认内置零外部加载风险的 **八音盒版《Silent Night 平安夜》** 与水晶风铃交互音效。
   - 如想替换成你们专属的一首歌，把 `.mp3` 文件放到 `assets/` 目录，并将 `customBgmUrl` 改成 `'./assets/bgm.mp3'` 即可。

---

## 二、本地预览方式

- **方式 A（最简单）**：改完 `config.js` 保存后，直接**双击 `index.html`** 即可用 Chrome / Edge 浏览器打开预览。
- **方式 B（推荐用于测试自定义本地 MP3）**：双击 **`启动本地预览.bat`**，会自动拉起本地预览并打开 `http://localhost:8080`。

---

## 三、3 分钟免费部署成在线链接发给朋友

本项目是纯静态文件夹，无需运行 `npm build`，以下任选一种即可生成专属 HTTPS 网页链接：

### 方案 1：腾讯云 EdgeOne Pages（国内微信/电脑访问极速，推荐）
1. 登录 [EdgeOne Pages 控制台](https://console.cloud.tencent.com/edgeone/pages)（或支持直接拖拽上传的静态托管页）。
2. 选择 **直接上传 / Direct Upload**，将整个 **`圣诞卡`** 文件夹拖进去部署。
3. 几秒后生成专属 `https://...` 链接，直接发给朋友即可！

### 方案 2：Cloudflare Pages（全球免费无限流量）
1. 登录 [Cloudflare Dashboard](https://dash.cloudflare.com/) → 左侧 **Workers 和 Pages** → **创建** → **Pages** → **直接上传**。
2. 填写项目名称，直接把整个 **`圣诞卡`** 文件夹拖入上传框，点击 **部署站点**。
3. 部署完成后获得 `https://你的项目名.pages.dev` 链接。

### 方案 3：GitHub Pages
1. 在 GitHub 新建一个公开仓库，上传本文件夹内的全部文件。
2. 进入仓库 **Settings → Pages**，在 **Branch** 中选择 `main` 与 `/ (root)` 并保存。
3. 等待 1~2 分钟，打开 `https://你的用户名.github.io/仓库名/` 即可访问。

> 💡 小提示：上线前记得删掉不需要上传的 `启动本地预览.bat`（留着也不影响运行，仅用于 Windows 本地双击）。
