Touch Stream 局域网模式

1. 电脑和手机连接同一个 Wi‑Fi。
2. 电脑安装 Node.js 18 或更高版本：https://nodejs.org/
3. 双击 start-lan.bat。第一次会自动安装依赖。
4. 电脑端使用自动打开的地址：
   http://localhost:8080/touch-stream.html?lan=1
   （用 localhost 打开，浏览器才允许电脑捕获游戏画面。）
5. 在电脑命令行执行 ipconfig，找到无线网卡的 IPv4 地址，例如 192.168.1.23。
6. 手机浏览器打开：
   http://192.168.1.23:8080/touch-stream.html?lan=1
7. 电脑创建房间，手机输入房间码加入。

说明：
- 这是局域网直连模式：不使用 Railway 公网信令、不使用 STUN/TURN。
- 语音和麦克风功能已完全关闭。
- 设置按钮缩成左上角小圆点，点击后展开。
- 手机保留双摇杆和右侧滑屏移动视角。
- Windows 防火墙若弹窗，请允许 Node.js 在“专用网络”通信。
- 电脑上的 vJoy/ViGEm 桥接器仍需单独运行，端口通常为 127.0.0.1:8765。
- 该模式只在同一局域网工作；跨网络请使用公网版本。
