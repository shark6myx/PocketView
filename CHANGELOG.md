# 更新日志

## [0.4.2](https://github.com/shark6myx/PocketView/releases/tag/v0.4.2)

[下载 Windows 安装程序](https://github.com/shark6myx/PocketView/releases/download/v0.4.2/PocketView-0.4.2.exe) · [对比截图与复测结果](docs/verification.md)

- 修复横屏转竖屏时偶发的暗线，同时处理反向切换和拖边缩放时的同类接缝。每次更新一起提交画面、圆角、描边和位置。
- 防止缩放滤镜把暗色描边混入视频。新帧未就绪时沿用最近的完整画面，快速反向切换时丢弃旧尺寸的结果。
- 增加逐行、逐列的桌面像素检查和 688 个离屏绘制测试。用新版重录中英文 README 的操作演示。

## [0.4.1](https://github.com/shark6myx/PocketView/releases/tag/v0.4.1)

首个 GitHub 公开版本。[下载 Windows 安装程序](https://github.com/shark6myx/PocketView/releases/download/v0.4.1/PocketView-0.4.1.exe)

- 隐藏抖音小窗右侧和底部的网页滚动条，退出时恢复站点原有样式。
- 将静止窗口和过渡预览的直边统一为 1 个物理像素，校正 Windows 分数缩放造成的上下误差。
- 为弹幕首行留出 12 个网页像素。展开顶部控件时增至 52 个，收起控件后复原。
- 移除底部装饰短线，保留播放进度条和各区域的抖音滚轮操作。

## 早期本地版本

| 版本 | 主要变化 |
| --- | --- |
| 0.4 | 跟随当前抖音卡片切换弹幕层。窗口可按视频比例缩放，横竖切换时居中裁切并暂留上一帧 |
| 0.3 | 分离顶部和底部控件，加入弹幕开关和 60 / 120 帧动画调度，处理浏览器白边与过渡闪烁 |
| 0.2 | 加入圆角小窗、边缘吸附、抖音滚轮切换和独立悬浮球 |
| 0.1 | 将 Edge 视频标签页移入桌面小窗，支持收起静音、暂停与恢复 |

[查看 0.4.1 实测结果](https://github.com/shark6myx/PocketView/blob/v0.4.1/docs/verification.md) · [反馈问题](https://github.com/shark6myx/PocketView/issues/new/choose)
