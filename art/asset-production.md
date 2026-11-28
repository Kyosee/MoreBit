# 余点美术与动画

在浏览器打开[动作验收页](review.html)。选择伙伴或记账道具可以观看原速 GIF、前后翻帧、查看帧时长或直接打开完整精灵图。该页面与项目一起保存在本地后支持离线打开。

| 素材 | 来源和游戏内的使用方式 |
| --- | --- |
| Logo | [TeleAPI 原画](source/morebit-logo.png)将书页组成 M，右上角留一枚金点。[正式图标](../apps/client/src/static/art/icon.png)清理了硬币上的小字，导航、网页 favicon 和桌面安装包使用同一标志 |
| 伙伴 | 17 只伙伴的角色图由 TeleAPI `xiadeng-image-1` 生成，保留原始图。动作采用完整角色的透明格，沿右向移动，左向镜像，按同一脚底线对齐。扩展品种的各动作来源记在各自的制作记录中 |
| 动作过渡 | 离开休息位置先起身转向，到达后收脚、收翼或坐定。过渡只播放一次，消费回应可打断漫游。急停时的前移距离和短尘痕随本次步速变化 |
| 记账道具 | 热饮、开饭、买菜、运动、购物、音乐、护理、存钱、阅读、通勤、养宠、家务、交费和旅行有独立动作图。火锅由伙伴进食和锅具组成 |
| 换装 | [服饰原画](source/wardrobe.png)有三件头饰与三件颈饰，供商店与衣柜展示。衣柜可切换四种动作与左右朝向。小屋按物种和动作逐帧绘制服饰，下巴、长耳和颈毛遮住领口。柴犬的原画单独提取各帧的布片和侧结，再修复底下的毛色。身体和穿戴图加载后在同一帧切换 |
| 互动近景 | 萨摩耶「棉花」使用[独立近景原画](portrait/samoyed-front.png)。头部、眼睛表情、躯干和尾巴分层驱动，转头跟随指针，触摸强度影响摇尾速度。减少动态效果和页面隐藏都会停止播放 |
| 自由转身 | 网页和桌面用 Three.js 实时渲染原创低多边形棉花，胸毛、头、眼睑、尾巴与服饰各自建模，旋转和触摸直接驱动角色。小程序与无 WebGL 环境使用同一模型导出的 24 个视角，服饰保留该角度的深度遮挡 |

`source/`、`variants/` 和 `portrait/` 收录原画。当前 TeleAPI 技能通过文字提示与尺寸提交请求，项目用同一组角色描述和调色规范保持一致性。1024、2048、4096 像素指实际源画布尺寸。小屋使用紧凑的像素格，高清源仍可用于后续制作。GIF 的颜色数受调色板限制。

### 游戏参照

| 参考 | 在余点里的处理 |
| --- | --- |
| 《泰拉瑞亚》的 tModLoader 将装备物品与各部位的穿戴贴图关联 | 商店展示完整商品。穿在伙伴身上时，按本帧的颈口和可见布面绘制，低头和转向都能在衣柜试穿。[tModLoader 装备贴图文档](https://docs.tmodloader.net/docs/stable/class_equip_loader.html) |
| Liberated Pixel Cup 的角色工具按动作和绘制顺序组合各个部位 | 身体和两件服饰共用一张时间表，切动作保留上一帧直至新图就绪。不同物种分别设置领口、下巴和肩形。[LPC 角色工具](https://github.com/LiberatedPixelCup/Universal-LPC-Spritesheet-Character-Generator) |
| 《猫咪后院》通过食物和玩具引出猫的自主行为 | 伙伴自行去食盆、地毯或窗边，不同物种有各自的停留偏好。开饭、通勤和买菜会触发对应的记账回应。[Hit-Point 游戏介绍](https://www.nekoatsume.com/en/) |
| 《任天狗＋猫》提供直接接触伙伴的抚摸操作 | 棉花近景响应手指或鼠标，注视、眨眼与摇尾各自运动。[任天堂游戏说明书](https://www.nintendo.co.jp/3ds/adcj/man_adcj.pdf) |
| 「小只桌宠」官网公开的打字猫以圆头、简化的爪和整块花色呈现，输入时短促抬爪 | 余点保留像素小屋和原创伙伴。近景优先读出眼神、耳朵以及抚摸后的动作，方巾沿颈部自然露出。此处描述官网画面观感，桌面程序使用的资产制作软件未公开确认。[作者官网](https://xiaozhilittleone.com/zh/) |

### 离线复验

使用 Python、Pillow、NumPy 和 SciPy。重做早期四姿势表的中间帧或柴犬净身时还需要 OpenCV。在项目根目录运行以下命令。

```sh
python art/check_animation_frames.py
python art/prepare_wardrobe.py
```

第一步按顺序解码每个 GIF，将其与精灵图的每一格对照，并写出离线验收索引。加上 `--proofs <目录>` 可导出全帧接触表，供检查四肢是否完整、步态是否连贯。加上 `--encode` 可用最终精灵图重编码 GIF。第二步导出穿戴图和游戏身体图集，核对轮廓并写入每帧时长。重新导出立体视图时，启动 H5 开发版，打开 `/scripts/turntable.html`，将生成的七张图集放入 `apps/client/src/static/portrait/`。

人工检查使用源图中实际绘出的行列，核对四足迈步、鸟翼落脚、垂耳形态、首尾和动作之间的衔接。技术参考为 [Aseprite 的相邻帧对照](https://www.aseprite.org/docs/onion-skin/) 和 [Godot 精灵表动画](https://docs.godotengine.org/en/stable/tutorials/2d/2d_sprite_animation.html)。PNG 精灵图和 GIF 保留在仓库，微信加载按需拆分的运行资源。
