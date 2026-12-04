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

每次听完（示例录音除外），会自动把结果按摄像头版约定的格式发出去：同一页面里有 `window.CatVision.pushAudioEvent` 就直接调用它，否则用 `postMessage` 发给外层页面或打开本页的页面。格式：

```json
{"type": "cat-audio-event", "source": "cat-voice", "catName": "团子", "label": "喵叫",
 "intent": "讨食", "emotion": "着急", "confidence": 0.62, "notCat": false, "at": 1796400000000}
```

`catName` 认不出是哪只猫时为 `null`；`miaoyu.lastAudioEvent()` 可随时取最近一条。网页在 HTTPS 下不能直接访问局域网的 Frigate 插件（`http://<主机>:8099/api/audio-event`），所以要从插件面板的“打开猫语识别”链接打开本页，面板收到结果后再转发给插件。

反过来，打开本页的摄像头页面（`window.open` 或 `target="_blank" rel="opener"`）或外层 iframe 可以用 `postMessage` 发来看到的行为：

```json
{"type": "cat-behavior-event", "behavior": "eat", "catId": null, "catName": "团子"}
```

`behavior` 直接用摄像头版的 key：eat/drink（饭盆旁）、litter（猫砂盆旁）、sleep/rest（床上沙发）、play（刚玩过）、fight（炸毛）、scratch/groom/walk（只显示不影响推测）；也接受本页 `miaoyu.behaviours` 的 key。`catName` 按名字对应到“我的猫”。3 分钟内收到的行为会当作下一次听叫声的“当时情况”。只接受打开本页的窗口或外层页面发来的消息。

## 示例录音出处

都来自 Freesound，原作者以 CC0 公开，片段由 [ESC-50](https://github.com/karolpiczak/ESC-50) 剪辑：
[Jeanine2012](https://freesound.org/people/Jeanine2012/sounds/149940/)、
[peridactyloptrix](https://freesound.org/people/peridactyloptrix/sounds/214759/)、
[Zabuhailo](https://freesound.org/people/Zabuhailo/sounds/146972/)。
