# 我有一计 · 每日计划

> 一个简洁清爽的每日计划 / 周计划记录工具：按日期记下要做的事，点一下右侧方框就算完成。
> 这是安卓 APK 版本——原生 WebView 外壳 + 本地网页界面，无联网、无登录、无广告，数据只保存在手机本地。

作者：Y-shi-R

## 截图

| 日计划 | 周计划 | 历史计划与导出 |
| :---: | :---: | :---: |
| ![日计划](docs/screenshot-day.png) | ![周计划](docs/screenshot-week.png) | ![历史计划与导出](docs/screenshot-history.png) |

## 下载与安装

- **APK 下载**：[Releases 最新版](https://github.com/Y-shi-R/woyouyiji-plan/releases/latest)（仓库内也保留了 [`dist/我有一计-v1.0.0.apk`](dist/我有一计-v1.0.0.apk)）
- **系统要求**：Android 7.0 及以上（minSdk 24 / targetSdk 34），仅竖屏
- **应用信息**：应用名「我有一计」，包名 `com.woyouyiji.plan`，版本 v1.0.0，约 75 KB
- **安装步骤**：把 APK 传到安卓手机（数据线、微信 / QQ 传文件均可）→ 点开安装包 → 按提示允许「安装未知来源应用」→ 完成安装
- **覆盖安装提示**：若提示「签名不一致 / 应用未安装」，请先卸载旧版本再安装（本项目早期构建使用过临时调试签名）

应用不申请任何系统权限，也不包含统计、广告等第三方 SDK。

## 功能

- **日视图**：左右箭头或点击日期切换当天、跨月跨年；添加、编辑、删除计划；计划可设时间段（开始 / 结束可只填一端）；未完成在前、已完成沉底，同组内按时间段从早到晚排序。
- **完成方式**：每条计划最右侧有占行宽四分之一的完成框，点一下整块变蓝并打钩，再点一下取消。
- **周视图**：以周一为一周的开始，7 张日卡片一屏总览；顶部有独立于每天的「一周总计划」栏，可添加、勾选、编辑、删除；左右切换上一周 / 下一周。
- **日历**：月历网格（周一开头），蓝点表示当天还有未完成计划，浅蓝点表示已全部完成；点日期进入当天日视图。
- **历史计划**：自动汇总今天之前的所有计划，按日期由近到远分组并显示当天完成进度，可继续勾选、编辑、删除。
- **导出备份**：历史页右上角「导出」，把全部计划（历史、今天、未来的每日计划 + 一周总计划）导出成 JSON 备份文件。Android 10+ 保存到 `下载/我有一计/我有一计-备份-YYYY-MM-DD.json`；Android 7–9 保存到应用专属外部目录（导出后界面会提示具体路径）。

## 数据与备份

- 数据保存在应用本地（WebView `localStorage`，key 为 `daily-plan-items-v1`），每次新增、编辑、勾选、删除都会立即写入，重启应用后仍在。
- 应用完全离线，不会上传数据；卸载应用或在系统设置里「清除数据」会清空计划，重要数据请及时用「导出」备份。
- 导出文件为 UTF-8 JSON，外层结构为 `{ app, format: "wbyj-plan-backup", version: 1, exportedAt, count, items }`，`items` 中每条计划字段如下：

| 字段 | 说明 |
|---|---|
| `id` | 计划 id |
| `scope` | `day` 每日计划 / `week` 一周总计划 |
| `date` | 每日计划所属日期 `YYYY-MM-DD`；周计划为空字符串 |
| `weekStart` | 周计划所属周的周一 `YYYY-MM-DD`；日计划为空字符串 |
| `title` / `note` | 计划内容 / 备注 |
| `startTime` / `endTime` | 开始 / 结束时间 `HH:mm`，可为空（周计划恒为空） |
| `done` | 是否完成 |
| `createdAt` / `updatedAt` | 创建 / 最后修改时间（毫秒时间戳） |

目前仅提供导出，导入恢复尚未实现。

## 项目结构

```
android-app/
├─ web/                 网页版界面与逻辑（改功能改这里）
│  ├─ index.html
│  ├─ app.css
│  ├─ app.js
│  └─ assets/logo.png   页面左上角图标
├─ android/             安卓原生外壳
│  ├─ AndroidManifest.xml
│  ├─ java/com/woyouyiji/plan/MainActivity.java   全屏 WebView + 导出保存桥接
│  └─ res/              应用名、主题、启动图标（含自适应图标前景）
├─ docs/                README 截图
├─ build.sh             一键构建脚本
├─ dist/我有一计-v1.0.0.apk   构建产物
└─ LICENSE              个人使用许可
```

## 从源码构建

不需要 Android Studio / Gradle，Git Bash 里一条命令即可：

```bash
bash build.sh
```

需要准备：

- JDK 17（Microsoft OpenJDK 或任意 OpenJDK 17）
- Android SDK Platform 34 与 Build-Tools 34.0.0（可用 `sdkmanager "platforms;android-34" "build-tools;34.0.0"` 安装）
- Python 3、Git Bash（提供 `bash`、`find`、`cygpath` 等，Windows 下安装 Git for Windows 即可）

脚本默认在 `C:\Users\ASUS\.workbuddy\toolchains` 寻找工具链（`jdk-17\jdk-17.0.21.1+2` 与 `android-sdk`），目录不同时用环境变量指定：

```bash
WBYJ_TC=/path/to/toolchains bash build.sh
# 或分别指定：
WBYJ_JDK=/path/to/jdk-17 WBYJ_TC=/path/to/toolchains bash build.sh
```

构建流程：`web/` 同步到 `android/assets/web/` → `aapt2` 编译链接资源 → `javac` 编译 Java → `d8` 生成 dex（含全部 class 与内部类）→ 合并进 APK → `zipalign` → `apksigner` 签名 → 输出到 `dist/`。

签名说明：脚本使用本地调试密钥签名，密钥首次构建时生成在 `<工具链根目录>/keys/wbyj-debug.keystore`（不提交到仓库，可用 `WBYJ_KEY_DIR` 改位置），之后重复构建复用同一把，方便覆盖安装。如果要发布到应用商店或对外分发，请换成你自己的正式签名密钥。

## 已知限制

- 数据仅保存在本机，不同设备之间不同步（可以把导出的 JSON 手动保存留档）。
- 导出目前没有配套的导入恢复功能。
- 界面与逻辑已在桌面浏览器环境（jsdom 交互测试 + 无头浏览器截图）及 APK 结构层面验证，但尚未在真机上实测，个别机型的 WebView 差异可能带来显示或交互细节问题，欢迎提 Issue 反馈。

## 许可

本项目源码公开，采用自定义的「个人使用许可」：

- **允许**：个人免费下载、安装、使用，用于学习、生活等非商业用途；可以查看、修改源码并在非商业前提下分享，须保留原作者署名与本许可声明。
- **禁止**：未经作者书面许可，不得将本软件（含源码、APK、修改版及衍生作品）用于任何商业用途，包括出售、付费分发、集成进商业产品或商业服务、投放商业广告等。

详见 [LICENSE](LICENSE)。严格来说，禁止商用的许可不属于 OSI 定义的开源许可，本项目属于「源码公开、非商业使用」许可（source-available, non-commercial）。如需商业授权，请通过 GitHub 联系作者。
