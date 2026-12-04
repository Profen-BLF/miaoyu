# 喵语 · 听猫叫

给长辈用的手机网页：录一段猫叫，猜猫咪想说什么。可以“添加到主屏幕”，像 App 一样用。

- 录音、分析、记录都只在这台手机上，不上传。
- 字号三档（标准 / 大 / 特大），会自动记住。
- 声音类型用谷歌开源的 [YAMNet](https://github.com/tensorflow/models/tree/master/research/audioset/yamnet)（Apache-2.0），这里把权重转成了约 4 MB 的 `yamnet.bin`，在浏览器里用纯 JavaScript 运行。
- 认猫用 MFCC 声纹比对，猜意思用经验规则 + 当时情况 + 你的纠正。结果都是推测，不是翻译。

## 文件

| 文件 | 作用 |
| --- | --- |
| `index.html` | 页面和样式 |
| `app.js` | 交互、录音、存储（长辈版界面） |
| `core.js` | 音高、声纹、意思打分 |
| `yamnet.js` / `yamnet.bin` | YAMNet 声音模型 |
| `sw.js` / `manifest.webmanifest` / `icons/` | 离线和“添加到主屏幕” |
| `demo/*.wav` | 示例猫叫 |

## 给摄像头模块留的接口

摄像头页面 `#tab-camera` 里有 `#cameraMount` 可以挂界面。脚本里可以用 `window.miaoyu`：

- `miaoyu.reportBehavior(key, catId)`：报告看到的行为（`miaoyu.behaviours` 里的 key，比如 `stare`、`ears`、`hide`），3 分钟内的会自动当作下一次听叫声的“当时情况”。
- `miaoyu.onResult(fn)`：每次听完把结果交给 `fn`。
- `miaoyu.cats()`、`miaoyu.lastResult()`、`miaoyu.mount()`。

## 示例录音出处

都来自 Freesound，原作者以 CC0 公开，片段由 [ESC-50](https://github.com/karolpiczak/ESC-50) 剪辑：
[Jeanine2012](https://freesound.org/people/Jeanine2012/sounds/149940/)、
[peridactyloptrix](https://freesound.org/people/peridactyloptrix/sounds/214759/)、
[Zabuhailo](https://freesound.org/people/Zabuhailo/sounds/146972/)。
