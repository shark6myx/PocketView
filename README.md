<h1 align="center">随看 · PocketView</h1>

<p align="center">把 Edge 里的抖音或 B 站视频放在桌面一角，点一下就能收成静音悬浮球。</p>

<p align="center">
  <a href="https://github.com/shark6myx/PocketView/releases/download/v0.4.2/PocketView-0.4.2.exe"><strong>下载 Windows 版 v0.4.2</strong></a>　·　
  <a href="https://github.com/shark6myx/PocketView/releases/latest">发布说明和校验文件</a>　·　
  <a href="README.en.md">English</a>
</p>

<p align="center">
  <a href="docs/images/pocketview.gif"><img src="docs/images/pocketview.gif" width="100%" alt="向下滚动切换视频，小窗从竖屏平滑变为横屏。点收起后暂停并静音，点击悬浮球恢复播放，向上滚动回到竖屏。"></a>
</p>

<p align="center"><sub>v0.4.2 在 Edge 中播放两段原创示例视频的实录。已添加鼠标提示并放慢部分转场。<br>
  查看截图　<a href="docs/images/portrait.png">竖屏</a> · <a href="docs/images/landscape.png">横屏</a> · <a href="docs/images/ball.png">悬浮球</a>
</sub></p>

## 先用起来

适用于 **Windows 桌面版 Microsoft Edge**。只需下载一个 EXE，内含本机程序和 Edge 扩展。首次使用需要手动加载扩展，之后点击工具栏图标即可。

1. 运行 [PocketView-0.4.2.exe](https://github.com/shark6myx/PocketView/releases/download/v0.4.2/PocketView-0.4.2.exe)，点击 **准备并复制路径**。安装在当前用户目录，无需管理员权限。
2. 打开 `edge://extensions/`，启用 **开发人员模式**，点击 **加载解压缩的扩展**。粘贴刚复制的路径，选择该文件夹。路径为 `%LOCALAPPDATA%\PocketView\extension`。
3. 在 Edge 工具栏固定“随看”。打开抖音或哔哩哔哩视频，退出网页全屏或原生画中画，点击图标或按 **Alt + Shift + V**。

<details>
<summary>查看安装界面与文件校验方法</summary>

![随看首次设置](docs/images/setup.png)

当前提供未签名的本地开发版。请从本仓库的 [Releases](https://github.com/shark6myx/PocketView/releases) 获取文件。可在下载目录打开 PowerShell，将下面命令输出的哈希与同版本 `SHA256SUMS.txt` 比对。

```powershell
Get-FileHash -Algorithm SHA256 .\PocketView-0.4.2.exe
```

如果电脑由组织管理且禁用了加载本地扩展，请先确认是否允许安装。

</details>

## 画面和操作

鼠标移到上沿，只显示返回、适配和收起。移到底部才出现进度条和弹幕开关。停在中间，两栏都会隐藏。

| 想做什么 | 操作 |
| --- | --- |
| 移动和贴边 | 按住画面拖动，靠近工作区边缘松手即可吸附 |
| 调整尺寸 | 拖任一条边或角，窗口按视频比例联动缩放。顶部四角框可重新适配 |
| 切换抖音视频 | 在顶部、画面或进度条上滚动，向下看下一条，向上回到上一条 |
| 播放与暂停 | 单击画面，或使用底部播放键。可拖进度、切换静音 |
| 显示弹幕 | 移到底部点 **弹幕关**。弹幕来自当前播放器，换片后会重新绑定 |
| 收起并静音 | 点 **收起**、按 **Esc** 或 **Ctrl + Alt + H**。仅暂停和静音当前标签页 |
| 恢复 | 点悬浮球或再按 **Ctrl + Alt + H**。保留收起前的暂停和静音状态。悬浮球也可以拖动和贴边 |
| 回到网页 | 点 **回网页** 或按 **Alt + Shift + V**。直接按 **Alt + F4** 会关闭原标签页 |

- **画面随视频变化**。横竖切换约用三分之一秒，过渡中临时居中裁切。画面和圆角一起更新，避免分块接缝。[查看修复前后对比](docs/verification.md)。屏幕刷新率达到 120 Hz 时动画目标为 120 帧/秒，其余为 60 帧/秒。视频自身帧率不变。
- **细边框**。隐藏网页滚动条，四条直边按 1 个物理像素绘制。弹幕顶部预留空间，菜单展开时首行自动让开。[看首行弹幕](docs/images/comments.png) · [看纯画面](docs/images/clean.png)
- **保留网页会话**。移动原标签页，沿用网页的登录状态、播放器和播放进度。一次只管理一个视频页。

## 常见问题

<details>
<summary>升级或卸载</summary>

**升级**　先点“回网页”。运行新版 EXE，点击 **更新并复制路径** 或 **准备并复制路径**。在 `edge://extensions/` 中重新加载随看并刷新视频页。已加载过的扩展无需再次添加。

**卸载**　先回网页，在 Edge 扩展页移除随看，再运行下载的 EXE，点击 **移除组件**。使用期间请勿删除扩展文件夹。

</details>

<details>
<summary>小窗显示“未置顶”、仍有标题栏，或收起后没有悬浮球</summary>

本机程序负责置顶、窗口裁切和悬浮球。先回网页，重新运行安装程序并加载新版扩展，再刷新视频页。连接不可用时可以从任务栏恢复。入口快捷键可在 `edge://extensions/shortcuts` 中检查，全局快捷键被占用时仍可点击按钮。

</details>

<details>
<summary>滚轮无法换片，弹幕显示“等待中”</summary>

滚轮换片仅用于抖音。先确认网页有上一条或下一条。若站点弹出登录提示或新手引导，先回网页处理。弹幕取决于该视频与当前时间段是否有原生弹幕，点“等待中”可取消等待。

已测试抖音推荐流、抖音视频详情页和 B 站普通视频。整页跳转后需要重新进入小窗。直播、跨域内嵌播放器、受保护内容和网站改版可能影响功能。片源自带的黑边会保留。

</details>

## 权限与数据

扩展使用 `activeTab`、`scripting`、`storage` 和 `nativeMessaging`。点击入口后，只在支持的抖音和 B 站 HTTPS 页面注入脚本。扩展把会话状态保存在 `chrome.storage.session`。随看不上传视频、弹幕或 Cookie。

变形时，本机程序只向当前绑定的 Edge 小窗请求预览帧，临时保存在内存里。如果无法及时取得完整预览，小窗会直接切换到目标尺寸。换片等待新视频时，扩展最多保留上一帧 1.1 秒。应用不会把这些帧写入文件。本机程序注册在当前用户的 `HKCU\Software\Microsoft\Edge\NativeMessagingHosts\local.pocketview.bridge`，不添加开机启动项。

## 构建与参与

在 64 位 Windows 的 PowerShell 中进入项目目录运行以下命令。构建使用系统 .NET Framework 4.x 的 C# 编译器，输出到 `dist\`。快速测试另需 Node.js。

```powershell
.\build.ps1
.\tests\smoke.ps1
```

- [贡献与测试指南](CONTRIBUTING.md) · [实测记录](docs/verification.md) · [更新日志](CHANGELOG.md)
- [反馈问题或提出建议](https://github.com/shark6myx/PocketView/issues/new/choose) · [MIT 许可证](LICENSE)

随看是独立开源项目，与 Microsoft、抖音及哔哩哔哩无隶属关系。
