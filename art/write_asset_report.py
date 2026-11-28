"""Write a portable inventory of the actual generated and runtime artwork."""

from pathlib import Path
import json

from PIL import Image


ART = Path(__file__).resolve().parent
records = json.loads((ART / "asset-verification.json").read_text(encoding="utf-8"))
sources = []
for path in sorted((ART / "source").glob("*.png")):
    with Image.open(path) as image:
        sources.append({"file": f"art/source/{path.name}", "size": list(image.size), "bytes": path.stat().st_size})

native = []
for directory in sorted((ART / "native-frames").iterdir()):
    dimension_file = directory / "dimensions.json"
    if not dimension_file.exists():
        continue
    dimensions = json.loads(dimension_file.read_text(encoding="utf-8"))
    native.append({
        "animation": directory.name,
        "frames": len(dimensions),
        "canvas_min": [min(frame["canvas"][axis] for frame in dimensions) for axis in [0, 1]],
        "canvas_max": [max(frame["canvas"][axis] for frame in dimensions) for axis in [0, 1]],
        "visible_min": [min(frame["visible"][axis] for frame in dimensions) for axis in [0, 1]],
        "visible_max": [max(frame["visible"][axis] for frame in dimensions) for axis in [0, 1]],
    })
(ART / "source-resolution.json").write_text(json.dumps(sources, indent=2), encoding="utf-8")
(ART / "native-resolution.json").write_text(json.dumps(native, indent=2), encoding="utf-8")

total_bytes = sum(record["bytes"] for record in records)
lines = [
    "# 余点 MoreBit 原四只与日常动作素材",
    "",
    "服务原图由 TeleAPI xiadeng-image-1 生成。透明抠色、切帧、对齐和 GIF 编码在本地完成。当前服务脚本仅支持文生图，未使用未经证实的参考图编辑参数。",
    "",
    f"本组运行素材共 {len(records)} 个文件，合计 {total_bytes:,} 字节。四只伙伴运行帧为192×192，通用行为为128×128。原生原画和每格透明裁切保留实际分辨率，运行图尺寸不会作为高清原画尺寸。",
    "",
    "| 运行 GIF | 实际不同帧 | 时长毫秒 | 字节 | 首尾变化像素比例 |",
    "| --- | ---: | ---: | ---: | ---: |",
]
for record in records:
    if record["file"].endswith(".gif"):
        lines.append(
            f"| {record['file']} | {record['distinct_frames']} | {record['duration_ms']} | "
            f"{record['bytes']:,} | {record.get('loop_changed_fraction', '')} |"
        )
lines += [
    "",
    "四只伙伴的 walk 源图均朝右，客户端向左运动时可镜像。猫与柴犬 run 也朝右。兔子 jump 由自然探索原画中连续八帧推蹬、腾空和落地组成。起跳、腾空、落地三个关键 PNG 位于运行素材目录，完整帧表位于 art/sprites。每动作分别按原生可见尺寸标定，坐姿目标78逻辑像素高。猫侧行保持作者四足步态，以同源分层将躯干横向压至0.78、头部放大至1.5，并提高侧行画幅，减轻与大头坐姿切换时的头部骤缩。其余侧身支撑63逻辑像素高，避免1024与2048源混合后发生体型缩水。",
    "",
    "猫 walk 采用新的自然四足侧身 patrol 原画。早先由坐姿像素切片制作的骨骼派生版本已淘汰，没有用于最终运行图。猫与水獭默认待机使用已成功的原画中八张真实静坐、抬爪、表情变化姿态，源索引保存在制作脚本。猫 play 使用八张真实抬爪原画，水獭 play 使用十六张玩鹅卵石原画。",
    "",
    "兔子原开心图中有直立耳姿态，最终只选用七张垂耳开心姿态和一张垂耳静坐姿态，共八个真实原画帧。未用重复帧补成十六。柴犬 walk/run 原图实际为四列五行，因此保留二十帧。咖啡/早餐图实际为六列四行，因此各保留十二帧。其余通用行为各八帧。",
    "",
    "四种伙伴各有一张八原画姿态的起身转向过渡源。最终ready各十帧，包括当前idle首格、八张作者桥姿态、当前walk首格。settle为同样十帧严格逆序，时长也逆序，两者均560毫秒并且GIF不写loop扩展，只播一次。非柴犬初版带方巾的错误过渡图已被clean原画替换。运行桥首末沿用实际当前动作关键帧，存在跨独立原画的体型与视角接缝，需按原速检查。",
    "",
    "四个额外自主待机动作分别为cat-groom、shiba-stretch、rabbit-sniff、otter-groom，各十六真实原画帧。兔保持垂耳，水獭保持棕毛、奶白腹与粗尾。",
    "",
    "柴犬原始服务图带有固定绿色领巾，与自由换装冲突。最终八个运行动作共124帧已逐帧去除绿色布片及近邻深色缝边，并用同图现有毛色调色板补齐颈部。透明通道逐像素保持不变。原图与原戴巾运行表保留在art/source与art/shiba-coat/before，可见原布片同画布提取为art/sprites/shiba-<动作>-neck.png。参考布片仍有少量与主片不相邻的颜色点，由主代理最终穿戴制作时清理。对照图与每帧原布片范围见art/shiba-coat。",
    "",
    "三个关键姿势来自原画中可识别的阶段。GIF 首尾的变化像素比例是循环接缝的辅助数据，实际观感需在游戏原速播放时检查。浏览器检查页位于 art/animation-review.html。",
    "",
    "| 原生透明帧组 | 原画帧数 | 最小有效内容像素 | 最大有效内容像素 |",
    "| --- | ---: | --- | --- |",
]
for record in native:
    lines.append(
        f"| {record['animation']} | {record['frames']} | "
        f"{record['visible_min'][0]}×{record['visible_min'][1]} | "
        f"{record['visible_max'][0]}×{record['visible_max'][1]} |"
    )
lines += [
    "",
    "完整原图尺寸见 art/source-resolution.json，每格画布与有效内容尺寸见 art/native-resolution.json 及各帧目录的 dimensions.json。原生动作源为1024×1024或2048×2048，分辨率受服务实际响应约束。未将放大后的像素当作新增原生细节。",
    "",
    "已确认的失败请求包括最初 companions 总表、otter 综合表、cat-idle-16、otter-idle-16、cat-walk-16、rabbit-walk-16、cat-play-16 和 rabbit-happy-lop-16。返回200但内容不是有效JSON的请求无图片、无任务ID，没有自动重发。后续猫 patrol、兔 explore、猫与柴犬 run 为新的独立动作设计。完整状态见各 generation-results.json 和 asset-production.md。",
    "",
    "本组 GIF 均逐帧解码验证数量、不同帧、时长、透明角点与体积。PNG 精灵表与高清帧放在 art 内，不加入小程序运行主包。公开交付记录仅含相对路径与脱敏状态。此统计为主代理最终统一编码前的本组快照，最终包体以主代理交付报告为准。",
    "",
    "地线清理只移除与动物分离的细长暗色连通片。连着腿或身体的争议像素保留，避免旧横行阈值切断脚。真实猫走路第7格已验证清理前后身体alpha逐像素相等。四只所有walk/run已重提，柴犬戴巾缓存八组已刷新后再净身。ready/settle与最终idle/walk的端点alpha相等，settle严格逆序，各GIF帧alpha与对应PNG表相等，复验数据见art/movement-repair/verification.json。",
]
(ART / "asset-report.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
print(json.dumps({"report": "art/asset-report.md", "runtime_files": len(records), "runtime_bytes": total_bytes}))
