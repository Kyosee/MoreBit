# 棉花分层近景

运行组件为 `apps/client/src/components/LivePortrait.vue`，参数为 `outfit?: { head: string; neck: string }` 与 `still?: boolean`。容器使用稳定的正方形，内部按原画332×406的比例排布。

真实生成的原画位于 `art/portrait/samoyed-front.png`，1024×1024。`prepare_portrait.py` 从同张原画分离头、身体与尾巴，四层共享332×406注册画布。闭眼头部沿用原画毛发纹理，以局部毛发贴片与眼睑线派生。运行素材位于 `apps/client/src/static/portrait/`。

独立头部随鼠标或手指的XY位置平滑转动，身体呼吸，尾巴根据轻抚速度摆动。减少动态、页面隐藏、组件离屏和销毁都会停止计时器。服饰跟随同一个头颈骨架，颈饰位于胸部之前和头颈毛之后，头饰使用耳部和毛发前景遮罩。

最初 `samoyed-layers` 请求返回 fetch failed，无HTTP状态、无任务ID、无文件，没有重复同一提交。后续单张正面坐姿是独立构图并成功。穿戴部件独立图和角色穿戴参考图两个请求均返回HTTP504，无任务ID和文件，没有重复提交。

专用穿戴采用已有真实生成原画中的布料区域。方巾从实际已穿戴的猫过渡图提取绿色布料纹理，重新裁为肩颈弧线和三角胸布。领结重新裁取布料双环，针织围脖只取前方织物表面并去除后环。帽子拆为后冠与前沿两层，发夹重新缩小定位在左侧耳前。所有专用运行图位于 `static/portrait/worn-*.png`，不读取衣柜商品运行图。头饰上方再盖真实耳/毛前景遮罩，颈饰上方盖真实下巴毛。

`bare-and-scarf.png` 在同一注册位置并排显示素体和方巾效果，`worn-all-comparison.png` 展示六个穿戴状态。`worn-verification.json` 记录眼、鼻、嘴像素不变以及布料被下巴毛遮挡的像素量。全部近景素材约110KB，低于250KB目标。

`layers.json` 记录实际原图尺寸、分层范围、运行文件体积和派生处理。正面合成检查图为 `portrait-composite.png`。
