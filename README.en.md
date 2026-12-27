<h1 align="center">PocketView · 随看</h1>

<p align="center">Watch Douyin or Bilibili in a floating Edge window. Collapse it to pause and mute the tab.</p>

<p align="center">
  <a href="https://github.com/shark6myx/PocketView/releases/download/v0.4.2/PocketView-0.4.2.exe"><strong>Download for Windows · v0.4.2</strong></a> ·
  <a href="https://github.com/shark6myx/PocketView/releases/latest">Release notes and checksums</a> ·
  <a href="README.md">简体中文</a>
</p>

<p align="center">
  <a href="docs/images/pocketview.gif"><img src="docs/images/pocketview.gif" width="100%" alt="Scroll down to switch from a portrait video to a landscape video. The window resizes smoothly. Collapse it to pause and mute, click the floating button to resume, then scroll up to return to portrait."></a>
</p>

<p align="center"><sub>Recorded in Edge with v0.4.2 and two original sample videos. We added pointer cues and slowed down some transitions. The app interface is in Chinese.<br>
  Screenshots　<a href="docs/images/portrait.png">Portrait</a> · <a href="docs/images/landscape.png">Landscape</a> · <a href="docs/images/ball.png">Floating button</a>
</sub></p>

## Install

PocketView uses desktop Microsoft Edge on Windows. One EXE includes the native helper and the unpacked Edge extension. It installs for the current user.

1. Download [PocketView-0.4.2.exe](https://github.com/shark6myx/PocketView/releases/download/v0.4.2/PocketView-0.4.2.exe). The build is unsigned. To check the file, run `Get-FileHash -Algorithm SHA256 .\PocketView-0.4.2.exe` in PowerShell and compare it with `SHA256SUMS.txt` from the same release.
2. Run the EXE and select **准备并复制路径** to prepare the files and copy the extension path. [View setup](docs/images/setup.png)
3. Open `edge://extensions/`. Enable **Developer mode**, choose **Load unpacked**, paste the path and select the folder. The default location is `%LOCALAPPDATA%\PocketView\extension`.
4. Pin 随看 to the toolbar. Play a video on Douyin or Bilibili, exit fullscreen or browser picture-in-picture, then click the extension or press **Alt + Shift + V**.

## Controls

| Action | How |
| --- | --- |
| Move or resize | Drag the picture to move the window. Release near an edge to snap. Drag any edge or corner to resize proportionally. |
| Switch videos on Douyin | Scroll down for the next video or up for the previous one, including over the controls. |
| Pause or resume | Click the picture. Hover near the bottom for the timeline, mute button and scrolling comments. |
| Toggle danmaku | Click **弹幕关** to show the site's own comments, or **弹幕开** to hide them. Availability depends on the player. |
| Pause and hide | Select **收起**, press **Esc**, or use **Ctrl + Alt + H**. Only this tab is muted. |
| Restore | Click the [floating button](docs/images/ball.png) or press **Ctrl + Alt + H**. The original pause and mute states are preserved. |
| Return to Edge | Hover near the top and select **回网页**, or press **Alt + Shift + V**. **Alt + F4** closes the original tab. |

Hover in the middle for a [clear picture](docs/images/clean.png). The window briefly center-crops the video as it changes shape. It draws the image and rounded edges together to prevent dark seams. [See the before and after frames](docs/verification.md). Animation targets 120 fps on displays reporting at least 120 Hz and 60 fps otherwise. The video keeps its own frame rate.

## Updating and removing

Return the video to Edge first. To update, run the new EXE and select **更新并复制路径** or **准备并复制路径**. Reload the existing extension at `edge://extensions/`, then refresh the video page. To uninstall, remove the extension in Edge and select **移除组件** in the downloaded EXE.

## Scope and privacy

One active tab is supported at a time. Full page navigation ends the session. Sign-in prompts and site changes may affect scrolling or comments. Live streams, cross-origin embeds and protected media have limited testing. If native features are missing, repeat the update steps and check that Edge allows local extensions.

The extension requests `activeTab`, `scripting`, `storage` and `nativeMessaging`. It runs on supported HTTPS pages after user activation. It keeps session state in `chrome.storage.session`. The helper registers under `HKCU\Software\Microsoft\Edge\NativeMessagingHosts\local.pocketview.bridge`. PocketView does not upload video frames, comments or cookies. During resizing, the helper requests preview frames only from the attached Edge window and keeps them in memory. If a complete frame is unavailable in time, it resizes directly.

## Build

Use PowerShell on 64-bit Windows with the .NET Framework 4.x compiler. Only the smoke checks need Node.js. Find the bundled executable in `dist\`.

```powershell
.\build.ps1
.\tests\smoke.ps1
```

[Contributing](CONTRIBUTING.md) · [Test results](docs/verification.md) · [Changelog](CHANGELOG.md) · [Report an issue](https://github.com/shark6myx/PocketView/issues/new/choose) · [MIT license](LICENSE)

This is an independent project unaffiliated with Microsoft, Douyin or Bilibili.
