import Class from './lib/class.js';
import Animation from './animation.js';
import sprites from './sprites.js';
import type {SpriteData, SpriteAnimation} from './sprites.js';

// Weisse Treffer-Kopie und Umriss des Sprites.
export interface SpriteVariant {
    image: HTMLCanvasElement;
    isLoaded: boolean;
    offsetX: number;
    offsetY: number;
    width: number;
    height: number;
}

export interface Sprite {
    name: string;
    scale: number;
    isLoaded: boolean;
    offsetX: number;
    offsetY: number;
    width: number;
    height: number;
    id: string;
    custom: boolean;
    filepath: string;
    animationData: Record<string, SpriteAnimation>;
    image: HTMLImageElement | HTMLCanvasElement;
    loadFailed?: boolean;
    onload_func?: () => void;
    whiteSprite?: SpriteVariant;
    silhouetteSprite?: SpriteVariant;
    loadJSON(data: SpriteData): void;
    load(): void;
    createAnimations(): Record<string, Animation>;
    createHurtSprite(): void;
    getHurtSprite(): SpriteVariant | undefined;
    createSilhouette(): void;
}

    var Sprite = Class.extend<Sprite, [name: string, scale: number]>({
        init: function(this: Sprite, name: string, scale: number) {
            this.name = name;
            this.scale = scale;
            this.isLoaded = false;
            this.offsetX = 0;
            this.offsetY = 0;
            this.loadJSON(sprites[name]!);
        },

        loadJSON: function(this: Sprite, data: SpriteData) {
            this.id = data.id;
            this.custom=data.custom===true && /^custom_[a-f0-9]{32}$/.test(data.id);
            this.filepath=this.custom?data.path!:"img/" + this.scale + "/" + this.id + ".png?v=20261229-waldklang-2";
            this.animationData = data.animations;
            this.width = data.width;
            this.height = data.height;
            this.offsetX = (data.offset_x !== undefined) ? data.offset_x : -16;
            this.offsetY = (data.offset_y !== undefined) ? data.offset_y : -16;

            this.load();
        },

        load: function(this: Sprite) {
            var self=this,image=new Image();
            this.image=image;
            image.onload=function(){
                if(self.custom && self.scale>1){
                    var scaled=document.createElement('canvas'),ctx=scaled.getContext('2d')!;
                    scaled.width=image.width*self.scale;scaled.height=image.height*self.scale;
                    ctx.imageSmoothingEnabled=false;
                    ctx.drawImage(image,0,0,scaled.width,scaled.height);
                    self.image=scaled;
                }
                self.isLoaded=true;
                if(self.onload_func)self.onload_func();
            };
            if(this.custom){
                image.onerror=function(){
                    self.loadFailed=true;
                    self.isLoaded=true;
                    if(self.onload_func)self.onload_func();
                };
            }
            image.src=this.filepath;
        },

        createAnimations: function(this: Sprite) {
            var animations: Record<string, Animation> = {};

            for(var name in this.animationData) {
                var a = this.animationData[name]!;
                animations[name] = new Animation(name, a.length, a.row, this.width, this.height, this.custom ? (a.start||0) : 0);
            }

            return animations;
        },

        createHurtSprite: function(this: Sprite) {
            var canvas = document.createElement('canvas'),
                ctx = canvas.getContext('2d')!,
                width = this.image.width,
                height = this.image.height,
                spriteData, data;

            canvas.width = width;
            canvas.height = height;
            ctx.drawImage(this.image, 0, 0, width, height);

            try {
                spriteData = ctx.getImageData(0, 0, width, height);

                data = spriteData.data;

                for(var i=0; i < data.length; i += 4) {
                    data[i] = 255;
                    data[i+1] = data[i+2] = 75;
                }

                ctx.putImageData(spriteData, 0, 0);

                this.whiteSprite = {
                    image: canvas,
                    isLoaded: true,
                    offsetX: this.offsetX,
                    offsetY: this.offsetY,
                    width: this.width,
                    height: this.height
                };
            } catch(e) {
                console.error("Error getting image data for sprite : "+this.name);
            }
        },

        getHurtSprite: function(this: Sprite) {
            return this.whiteSprite;
        },

        createSilhouette: function(this: Sprite) {
            var canvas = document.createElement('canvas'),
                ctx = canvas.getContext('2d')!,
                width = this.image.width,
                height = this.image.height,
                finalData, fdata: Uint8ClampedArray, data: Uint8ClampedArray;

            canvas.width = width;
            canvas.height = height;
            ctx.drawImage(this.image, 0, 0, width, height);
            data = ctx.getImageData(0, 0, width, height).data;
            finalData = ctx.getImageData(0, 0, width, height);
            fdata = finalData.data;

            var getIndex = function(x: number, y: number) {
                return ((width * (y-1)) + x - 1) * 4;
            };

            var getPosition = function(i: number) {
                var x, y;

                i = (i / 4) + 1;
                x = i % width;
                y = ((i - x) / width) + 1;

                return { x: x, y: y };
            };

            var hasAdjacentPixel = function(i: number) {
                var pos = getPosition(i);

                if(pos.x < width && !isBlankPixel(getIndex(pos.x + 1, pos.y))) {
                    return true;
                }
                if(pos.x > 1 && !isBlankPixel(getIndex(pos.x - 1, pos.y))) {
                    return true;
                }
                if(pos.y < height && !isBlankPixel(getIndex(pos.x, pos.y + 1))) {
                    return true;
                }
                if(pos.y > 1 && !isBlankPixel(getIndex(pos.x, pos.y - 1))) {
                    return true;
                }
                return false;
            };

            var isBlankPixel = function(i: number) {
                if(i < 0 || i >= data.length) {
                    return true;
                }
                return data[i] === 0 && data[i+1] === 0 && data[i+2] === 0 && data[i+3] === 0;
            };

            for(var i=0; i < data.length; i += 4) {
                if(isBlankPixel(i) && hasAdjacentPixel(i)) {
                    fdata[i] = fdata[i+1] = 255;
                    fdata[i+2] = 150;
                    fdata[i+3] = 150;
                }
            }

            ctx.putImageData(finalData, 0, 0);

            this.silhouetteSprite = {
                image: canvas,
                isLoaded: true,
                offsetX: this.offsetX,
                offsetY: this.offsetY,
                width: this.width,
                height: this.height
            };
        }
    });

export default Sprite;
