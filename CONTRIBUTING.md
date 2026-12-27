# 参与随看开发

## 反馈与改进

先搜索 [Issues](https://github.com/shark6myx/PocketView/issues)。复现问题时请写明应用版本、Windows 与 Edge 版本、显示缩放、网页缩放、刷新率、页面类型和最短操作步骤。截图请裁掉个人信息，视频链接请去掉追踪参数。请不要粘贴 Cookie、账号信息、本机完整路径或私人视频。

欢迎改进多屏不同缩放比例下的贴边和拖动、站点播放器变更后的兼容性、键盘操作和无障碍体验。建议每次提交聚焦一个问题，并带上能演示该问题的本地样例或测试。

## 构建和快速检查

在 64 位 Windows 上安装 Git 和 Node.js，使用 Windows PowerShell 进入仓库。EXE 由系统 .NET Framework 4.x 编译器构建，快速检查用 Node.js 做脚本语法检查。构建应用本身无需下载 npm 包。

```powershell
git clone https://github.com/shark6myx/PocketView.git
Set-Location PocketView
.\build.ps1
.\tests\smoke.ps1
```

输出文件在 `dist\`。`build.ps1` 先生成图标，再把 `extension\` 下的 PNG、JS 和 JSON 嵌入 EXE。`smoke.ps1` 核对版本、扩展资源、权限、等比例缩放计算以及 JavaScript 语法。它还用 [FrameCases.cs](tests/FrameCases.cs) 直接调用预览绘制代码，检查透明圆角、单像素边框和内部接缝。整个检查不启动浏览器，也不注册本机组件。

## 代码入口

| 文件 | 功能 |
| --- | --- |
| [extension/manifest.json](extension/manifest.json) | Manifest V3 权限、固定扩展标识的公钥和快捷键 |
| [extension/worker.js](extension/worker.js) | 原标签页移动、会话状态、窗口尺寸、收起静音和本机通信 |
| [extension/player.js](extension/player.js) | 选择主视频、显示站点原生弹幕、控制区和滚轮操作 |
| [native/Program.cs](native/Program.cs) | 安装界面、资源解包、当前用户注册及移除 |
| [native/Bridge.cs](native/Bridge.cs) | Edge Native Messaging、窗口匹配及全局快捷键 |
| [native/PhoneWindow.cs](native/PhoneWindow.cs) · [Aspect.cs](native/Aspect.cs) | 裁切、移动、吸附与比例约束 |
| [native/FrameClock.cs](native/FrameClock.cs) · [Transition.cs](native/Transition.cs) | 读取显示模式、安排过渡帧、整帧提交和窗口交接 |
| [native/PreviewFrames.cs](native/PreviewFrames.cs) · [FramePainter.cs](native/FramePainter.cs) | 在后台接收当前 Edge 小窗的完整画面，居中裁切并绘制圆角、边框 |
| [native/FloatBall.cs](native/FloatBall.cs) | 悬浮球的绘制、拖动与恢复 |

扩展标识需要与本机程序允许的扩展来源一致。清单里的 `key` 是公开的扩展公钥。不要提交私钥、浏览器用户目录或真实媒体文件。

## 桌面测试

准备 Microsoft Edge、Node.js、Python 和可交互的 Windows 桌面。在仓库根目录安装可选的测试依赖。

```powershell
npm install --no-save --package-lock=false playwright
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install pywin32 numpy Pillow
```

按顺序运行以下脚本。它们使用 [本地画面](tests/fixture.html)、临时的浏览器配置和随机命名的当前用户通信注册项。测试结束后脚本移除该项。测试需要使用同一个 `build\test-host.json`，请勿并行运行。

```powershell
.\tests\native-edge.ps1 tests\edge.js
.\tests\native-edge.ps1 tests\transition.js
.\tests\native-edge.ps1 tests\recommend.js
$env:TEST_FLASH = 'verify'
.\tests\native-edge.ps1 tests\transition.js
Remove-Item -LiteralPath Env:\TEST_FLASH
```

- 像素检查会读取测试区域的桌面画面，样图写入 `build\`。请保持屏幕解锁，避免其他窗口遮挡。若右侧已有置顶窗口，可在启动前设 `$env:PV_TEST_LEFT = 'yes'` 将测试小窗放在左侧。
- 启用 `TEST_FLASH=verify` 后，脚本用纯色画面检查横竖互转、快速反向和拖边放大。每次检查都要求有多个中间尺寸，并逐行、逐列检测额外暗线。输出中的 `Seams` 与 `missing rim` 都应为 0。[检测方法和版本对比](docs/verification.md)
- `tests\phone.js` 和 `tests\shortcuts.js` 会实际移动鼠标或发送快捷键，适合在独立的空闲桌面上单独运行。
- 可选的联网测试使用临时配置访问公开站点。`.\tests\native-edge.ps1 tests\feed.js` 检查抖音推荐流。`.\tests\native-edge.ps1 tests\sites.js $url` 需要先把 `$url` 设为公开的抖音或 B 站视频详情页地址。需要验证弹幕或抖音换片时可分别将 `$env:TEST_DANMAKU` 或 `$env:TEST_WHEEL` 设为 `'yes'`。测试日志会包含页面标题、播放状态和视频标识，请勿直接上传原始日志。
- 站点推荐、登录提示和内容可用性会影响联网结果。提交修复时请尽量先在本地样例中复现。

## 发布前核对

1. 对齐扩展版本、程序集版本、安装页标题、构建产物和测试引用，更新中英文说明和 [更新日志](CHANGELOG.md)。
2. 在干净目录完成构建与快速检查。记录桌面环境、实际运行的场景和限制。
3. 使用 `vX.Y.Z` 标签发布对应版本的 EXE 和 `SHA256SUMS.txt`。校验值应来自待上传的那一份二进制文件。构建时间等因素可能导致不同构建的文件哈希不同。
4. 用匿名访问核对下载链接、安装包哈希及 README 截图。
