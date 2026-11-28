"""Extract the six accessories and produce the exact sprite clocks and attachment points used by the room."""

import json
import numpy as np
from PIL import Image
from scipy import ndimage

from check_animation_frames import ASSETS, ROOT, sheet_for
from prepare_assets import remove_magenta
from worn_layers import draw_worn,HEAD,NECK

META = ROOT.parent / "apps/client/src/domain/motion.json"


def wearables():
    image = Image.open(ROOT / "source/wardrobe.png")
    for i, name in enumerate(["scarf", "bow", "knit", "beret", "daisy", "star"]):
        col, row = i % 3, i // 3
        part = remove_magenta(image.crop((col * image.width // 3, row * image.height // 2,
                                        (col + 1) * image.width // 3, (row + 1) * image.height // 2)))
        part = part.crop(part.getbbox())
        part.thumbnail((72,72), Image.Resampling.NEAREST)
        part.save(ASSETS / f"wear-{name}.png", optimize=True)


def normalize_outline(frame):
    rgba=np.array(frame)
    mask=rgba[:,:,3]>=128
    edge=mask & ~ndimage.binary_erosion(mask)
    # Redraw the exposed silhouette on the logical pixel grid. Eyes, fur patches,
    # interior folds and the bird's feather markings retain their source colours.
    rgba[edge,:3]=[69,49,43]
    rgba[:,:,3]=mask*255
    return Image.fromarray(rgba)


def shiba_scarf(authored):
    rgb=np.asarray(authored.convert("RGBA")).astype("int16")
    red,green,blue,alpha=rgb.transpose(2,0,1)
    green_fabric=(green-red>5)&(green-blue>8)&(alpha>127)
    components,n=ndimage.label(green_fabric, structure=np.ones((3,3)))
    if not n:
        raise ValueError("Shiba frame is missing its painted neckerchief")
    area=np.bincount(components.ravel())
    main=components==area[1:].argmax()+1
    local=ndimage.binary_dilation(main,iterations=5)
    core=green_fabric & local
    seam=ndimage.binary_dilation(core)&(alpha>127)&(green<78)
    result=np.zeros_like(rgb,dtype=np.uint8)
    palette=np.array([[38,73,64],[44,106,91],[58,139,117],[95,179,150],[152,207,174]],dtype=np.uint8)
    result[:,:,:3]=palette[np.digitize(green,[58,83,112,151])]
    result[:,:,3]=(core|seam)*255
    return Image.fromarray(result)


def compile_frames():
    result={}
    for gif in sorted(ASSETS.glob("*.gif")):
        pet, pose=gif.stem.split("-",1)
        if pet=="action":
            continue
        try:
            source=sheet_for(pet,pose)
        except StopIteration:
            continue
        with Image.open(source) as atlas, Image.open(gif) as clip:
            columns=atlas.width//clip.width
            logical=96
            grid=Image.new("RGBA",(columns*logical,(atlas.height//clip.height)*logical))
            wear_grid=Image.new('RGBA',(grid.width*3,grid.height*2))
            neck_sheet=None
            if pet=="shiba":
                with Image.open(ROOT/"sprites"/f"shiba-{pose}-neck.png") as original:
                    neck_sheet=original.convert("RGBA")
            frames=[]
            for i in range(clip.n_frames):
                x,y=i%columns*clip.width,i//columns*clip.height
                tile=atlas.crop((x,y,x+clip.width,y+clip.height)).convert("RGBA")
                tile=normalize_outline(tile.resize((logical,logical),Image.Resampling.NEAREST))
                grid.paste(tile,(i%columns*logical,i//columns*logical))
                for k,item in enumerate((*HEAD,*NECK)):
                    if neck_sheet is not None and item=="scarf":
                        neck=neck_sheet.crop((x,y,x+clip.width,y+clip.height))
                        layer=shiba_scarf(neck.resize((logical,logical),Image.Resampling.NEAREST))
                    else:
                        layer=draw_worn(tile,pet,pose,i,clip.n_frames,item)
                    dest=((k%3)*grid.width+(i%columns)*logical,(k//3)*grid.height+(i//columns)*logical)
                    wear_grid.paste(layer,dest)
                clip.seek(i)
                frames.append(clip.info["duration"])
            indexed=grid.quantize(colors=128,method=Image.Quantize.FASTOCTREE,dither=Image.Dither.NONE)
            indexed.save(ASSETS / ("frames-"+gif.stem+".png"),optimize=True)
            equipment=wear_grid.quantize(colors=64,method=Image.Quantize.FASTOCTREE,dither=Image.Dither.NONE)
            equipment.save(ASSETS / ("worn-"+gif.stem+".png"),optimize=True)
            assert np.array_equal(np.asarray(wear_grid)[:,:,3]>0,np.asarray(equipment.convert("RGBA"))[:,:,3]>0)
            # The device sheet is sampled at the logical pixel size. Check every exported cell
            # after PNG palette quantization, including its alpha channel and attachment points.
            decoded=indexed.convert("RGBA")
            for i in range(len(frames)):
                left, top=i%columns*logical, i//columns*logical
                box=(left,top,left+logical,top+logical)
                original=np.asarray(grid.crop(box))
                final=np.asarray(decoded.crop(box))
                visible=original[:,:,3]>0
                assert np.array_equal(visible,final[:,:,3]>0), f"{gif.stem}: device transparency frame {i+1}"
                assert np.abs(original[:,:,:3][visible].astype("int16")-final[:,:,:3][visible]).mean()<8, f"{gif.stem}: device palette frame {i+1}"
            result[gif.stem]={"columns":columns,"rows":grid.height//logical,"frames":frames}
    META.write_text(json.dumps(result,separators=(",",":"))+"\n",encoding="utf-8")
    print(f"{len(result)} wearable animation tracks")


if __name__=="__main__":
    wearables()
    compile_frames()
