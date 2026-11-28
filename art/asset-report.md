# 余点 MoreBit 原四只与日常动作素材

服务原图由 TeleAPI xiadeng-image-1 生成。透明抠色、切帧、对齐和 GIF 编码在本地完成。当前服务脚本仅支持文生图，未使用未经证实的参考图编辑参数。

本组运行素材共 74 个文件，合计 3,389,093 字节。四只伙伴运行帧为192×192，通用行为为128×128。原生原画和每格透明裁切保留实际分辨率，运行图尺寸不会作为高清原画尺寸。

| 运行 GIF | 实际不同帧 | 时长毫秒 | 字节 | 首尾变化像素比例 |
| --- | ---: | ---: | ---: | ---: |
| action-coffee.gif | 12 | 1920 | 20,081 | 0.0947 |
| action-exercise.gif | 8 | 1280 | 25,255 | 0.3496 |
| action-grocery.gif | 8 | 1280 | 15,459 | 0.1609 |
| action-meal.gif | 12 | 1920 | 24,796 | 0.1509 |
| action-medicine.gif | 8 | 1280 | 20,622 | 0.218 |
| action-music.gif | 8 | 1280 | 16,309 | 0.1182 |
| action-reading.gif | 8 | 1280 | 20,258 | 0.2161 |
| action-savings.gif | 8 | 1280 | 16,734 | 0.1514 |
| action-shopping.gif | 8 | 1280 | 20,049 | 0.2002 |
| action-transit.gif | 8 | 1280 | 23,512 | 0.2158 |
| cat-eat.gif | 16 | 2500 | 129,929 | 0.3962 |
| cat-groom.gif | 16 | 2880 | 123,126 | 0.3267 |
| cat-happy.gif | 16 | 1660 | 106,229 | 0.2499 |
| cat-idle.gif | 8 | 2100 | 63,258 | 0.3269 |
| cat-play.gif | 8 | 1600 | 53,599 | 0.2493 |
| cat-ready.gif | 10 | 560 | 73,301 | 0.492 |
| cat-run.gif | 16 | 960 | 93,250 | 0.2454 |
| cat-settle.gif | 10 | 560 | 73,272 | 0.492 |
| cat-walk.gif | 16 | 1440 | 110,008 | 0.2872 |
| otter-eat.gif | 16 | 2500 | 122,749 | 0.3623 |
| otter-groom.gif | 16 | 2880 | 125,674 | 0.3447 |
| otter-happy.gif | 16 | 1660 | 109,771 | 0.3395 |
| otter-idle.gif | 8 | 2100 | 63,033 | 0.3878 |
| otter-play.gif | 16 | 2880 | 115,230 | 0.3306 |
| otter-ready.gif | 10 | 560 | 64,743 | 0.4085 |
| otter-settle.gif | 10 | 560 | 64,701 | 0.4085 |
| otter-walk.gif | 16 | 1440 | 69,922 | 0.1603 |
| rabbit-eat.gif | 16 | 2500 | 111,383 | 0.3597 |
| rabbit-happy.gif | 8 | 1440 | 46,365 | 0.4436 |
| rabbit-idle.gif | 16 | 2780 | 132,288 | 0.3917 |
| rabbit-jump.gif | 8 | 900 | 36,287 | 0.2319 |
| rabbit-ready.gif | 10 | 560 | 62,162 | 0.4933 |
| rabbit-settle.gif | 10 | 560 | 62,202 | 0.4933 |
| rabbit-sniff.gif | 16 | 2880 | 103,464 | 0.319 |
| rabbit-walk.gif | 16 | 1440 | 73,408 | 0.2298 |
| shiba-eat.gif | 16 | 2500 | 122,329 | 0.3104 |
| shiba-happy.gif | 16 | 1660 | 99,054 | 0.2575 |
| shiba-idle.gif | 16 | 2780 | 114,830 | 0.2886 |
| shiba-ready.gif | 10 | 560 | 68,611 | 0.3804 |
| shiba-run.gif | 20 | 1200 | 124,279 | 0.2976 |
| shiba-settle.gif | 10 | 560 | 68,696 | 0.3804 |
| shiba-stretch.gif | 16 | 2880 | 82,104 | 0.1896 |
| shiba-walk.gif | 20 | 1800 | 100,127 | 0.2305 |

四只伙伴的 walk 源图均朝右，客户端向左运动时可镜像。猫与柴犬 run 也朝右。兔子 jump 由自然探索原画中连续八帧推蹬、腾空和落地组成。起跳、腾空、落地三个关键 PNG 位于运行素材目录，完整帧表位于 art/sprites。每动作分别按原生可见尺寸标定，坐姿目标78逻辑像素高、侧身支撑63逻辑像素高，避免1024与2048源混合后发生体型缩水。

猫 walk 采用新的自然四足侧身 patrol 原画。早先由坐姿像素切片制作的骨骼派生版本已淘汰，没有用于最终运行图。猫与水獭默认待机使用已成功的原画中八张真实静坐、抬爪、表情变化姿态，源索引保存在制作脚本。猫 play 使用八张真实抬爪原画，水獭 play 使用十六张玩鹅卵石原画。

兔子原开心图中有直立耳姿态，最终只选用七张垂耳开心姿态和一张垂耳静坐姿态，共八个真实原画帧。未用重复帧补成十六。柴犬 walk/run 原图实际为四列五行，因此保留二十帧。咖啡/早餐图实际为六列四行，因此各保留十二帧。其余通用行为各八帧。

四种伙伴各有一张八原画姿态的起身转向过渡源。最终ready各十帧，包括当前idle首格、八张作者桥姿态、当前walk首格。settle为同样十帧严格逆序，时长也逆序，两者均560毫秒并且GIF不写loop扩展，只播一次。非柴犬初版带方巾的错误过渡图已被clean原画替换。运行桥首末沿用实际当前动作关键帧，存在跨独立原画的体型与视角接缝，需按原速检查。

四个额外自主待机动作分别为cat-groom、shiba-stretch、rabbit-sniff、otter-groom，各十六真实原画帧。绿领巾只属于柴犬，兔保持垂耳，水獭保持棕毛、奶白腹与粗尾。

三个关键姿势来自原画中可识别的阶段。GIF 首尾的变化像素比例是循环接缝的辅助数据，实际观感需在游戏原速播放时检查。浏览器检查页位于 art/animation-review.html。

| 原生透明帧组 | 原画帧数 | 最小有效内容像素 | 最大有效内容像素 |
| --- | ---: | --- | --- |
| action-bills | 8 | 164×101 | 177×222 |
| action-chores | 8 | 172×205 | 180×213 |
| action-coffee | 12 | 239×400 | 244×447 |
| action-exercise | 8 | 210×166 | 239×229 |
| action-grocery | 8 | 289×277 | 300×463 |
| action-meal | 12 | 244×297 | 275×385 |
| action-medicine | 8 | 325×254 | 336×342 |
| action-music | 8 | 433×288 | 438×294 |
| action-petcare | 8 | 144×201 | 151×206 |
| action-reading | 8 | 265×333 | 394×377 |
| action-savings | 8 | 286×279 | 292×415 |
| action-shopping | 8 | 248×324 | 254×335 |
| action-transit | 8 | 357×278 | 386×285 |
| action-travel | 8 | 171×152 | 188×184 |
| cat-eat | 16 | 158×136 | 178×180 |
| cat-groom | 16 | 149×154 | 172×187 |
| cat-happy | 16 | 135×161 | 143×189 |
| cat-idle-selected | 8 | 135×161 | 143×169 |
| cat-play-selected | 8 | 137×167 | 143×189 |
| cat-ready | 8 | 184×162 | 232×175 |
| cat-run | 16 | 195×172 | 213×182 |
| cat-walk | 16 | 193×142 | 197×144 |
| otter-eat | 16 | 190×185 | 198×206 |
| otter-groom | 16 | 183×199 | 189×204 |
| otter-happy | 16 | 152×161 | 174×205 |
| otter-idle-selected | 8 | 154×161 | 174×193 |
| otter-play | 16 | 438×434 | 445×451 |
| otter-ready | 8 | 179×153 | 233×169 |
| otter-walk | 16 | 368×370 | 375×375 |
| rabbit-eat | 16 | 185×177 | 217×208 |
| rabbit-happy | 16 | 126×149 | 149×227 |
| rabbit-happy-lop-selected | 8 | 135×149 | 191×189 |
| rabbit-idle | 16 | 187×185 | 197×189 |
| rabbit-ready | 8 | 218×194 | 234×223 |
| rabbit-sniff | 16 | 176×107 | 200×152 |
| rabbit-walk | 16 | 186×111 | 198×165 |
| shiba-eat | 16 | 146×187 | 153×203 |
| shiba-happy | 16 | 142×166 | 169×216 |
| shiba-idle | 16 | 159×195 | 164×202 |
| shiba-initial | 16 | 167×162 | 196×212 |
| shiba-ready | 8 | 192×191 | 224×208 |
| shiba-run | 20 | 213×143 | 230×155 |
| shiba-stretch | 16 | 159×158 | 183×193 |
| shiba-walk | 20 | 287×311 | 298×324 |

完整原图尺寸见 art/source-resolution.json，每格画布与有效内容尺寸见 art/native-resolution.json 及各帧目录的 dimensions.json。原生动作源为1024×1024或2048×2048，分辨率受服务实际响应约束。未将放大后的像素当作新增原生细节。

已确认的失败请求包括最初 companions 总表、otter 综合表、cat-idle-16、otter-idle-16、cat-walk-16、rabbit-walk-16、cat-play-16 和 rabbit-happy-lop-16。返回200但内容不是有效JSON的请求无图片、无任务ID，没有自动重发。后续猫 patrol、兔 explore、猫与柴犬 run 为新的独立动作设计。完整状态见各 generation-results.json 和 asset-production.md。

本组 GIF 均逐帧解码验证数量、不同帧、时长、透明角点与体积。PNG 精灵表与高清帧放在 art 内，不加入小程序运行主包。公开交付记录仅含相对路径与脱敏状态。
