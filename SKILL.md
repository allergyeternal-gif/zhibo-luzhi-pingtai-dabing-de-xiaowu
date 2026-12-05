---
name: dabing-live-studio
display_name: 直播录制平台大兵的小屋
display_name_en: Dabing Live Recording Studio
description: 用本机 Chrome 录制抖音和快手直播，按录像时间关联观众弹幕、互动指标和手动高亮片段。
description_zh: 录制网页版直播，把画面、声音、弹幕和高亮时间线保存在本机。
description_en: Record Douyin and Kuaishou browser tabs with timestamped chat and engagement data.
examples_zh:
  - "帮我录制这个直播间，结束后把录像和弹幕时间线放在一起。"
  - "请从这场录制的时间线里找出被高亮的提问及其回看时间。"
examples_en:
  - "Record this live room with its timestamped chat."
  - "List the highlighted questions and their video offsets."
version: 1.0.0
---
# 直播录制平台大兵的小屋

## 开始录制

使用用户日常的桌面版 Chrome 116 或更高版本。已有扩展时直接使用。首次安装，将技能包内的 templates/extension 复制到稳定目录，从 chrome://extensions 加载该文件夹。在 GitHub 单独下载源码时，加载含 manifest.json 的项目根目录。

优先使用用户指定的直播页。只有账号名时，搜索后核对门店、账号以及播放器里正在变化的画面。搜索卡可能晚于播放页更新，播放器显示「直播已结束」时不要把推荐内容当作目标直播。

从目标标签页点扩展图标打开控制台，开始录制并选择本机场次目录。核对计时、声音和监看画面。若用户要求清屏，先使用直播播放器实际提供的清屏选项并检查监看画面。清屏后看不到的指标可能无法采集。

## 记录与交付

需要把观众的问题呈现在录像中时，点击控制台对应弹幕；同一条记录的 id 和高亮事件的 chatId 可用于关联。用户要求干净画面时，把选段依据写入单独的时间清单。可见数字或新弹幕未采到时，使用「指定页面上的采集位置」。

结束时点「停止并保存」。打开输出目录核对 WebM 非空，并检查 JSONL 的 start、end 和实际采到的事件。交付文件位置，说明缺失字段。收到已有时间线时，直接按 elapsed_ms / 1000 换算回看秒数；缺少高亮的片段需结合录像确认。操作细节见 references/manual.html。
