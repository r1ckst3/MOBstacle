(function(root) {
    'use strict';
    if(!root) return;
    // Arztstube: Bett, Schrank mit rotem Kreuz und Tische mit Flaschen und Verband, alles selbst gezeichnet.
    function infirmary(renderer: {scale?: number}, ctx: CanvasRenderingContext2D | null | undefined,
        kind: string, x: number, y: number) {
        if(!ctx || typeof ctx.fillRect !== 'function') return;
        var s = renderer.scale || 1;
        function px(dx: number, dy: number, w: number, h: number, color: string) {
            ctx!.fillStyle = color;
            ctx!.fillRect((x * 16 + dx) * s, (y * 16 + dy) * s, w * s, h * s);
        }
        if(kind === 'bed') {
            // Krankenbett: Holzrahmen, Kissen, weisses Laken mit roter Decke.
            px(1, -3, 14, 19, '#3a2010'); px(2, -2, 12, 17, '#9a6434');
            px(3, -1, 10, 15, '#eef0ea'); px(4, 0, 8, 4, '#ffffff'); px(4, 4, 8, 1, '#c9ccc4');
            px(3, 6, 10, 8, '#b8323a'); px(3, 6, 10, 2, '#e0686c'); px(3, 13, 10, 1, '#7d1d24');
            px(1, 16, 2, 2, '#3a2010'); px(13, 16, 2, 2, '#3a2010');
        } else if(kind === 'cabinet') {
            // Holzschrank: Deckplatte, Fach mit Flaschen, Tuer mit rotem Kreuz.
            px(1, -4, 14, 20, '#3a2010'); px(2, -3, 12, 4, '#d29a62'); px(2, 1, 12, 14, '#9a6434');
            px(3, 2, 10, 5, '#2c180c'); px(4, 3, 2, 4, '#d83a3a'); px(7, 4, 2, 3, '#3f9bf0');
            px(10, 3, 2, 4, '#e9e4d6'); px(3, 8, 10, 7, '#f2efe6');
            px(7, 9, 2, 5, '#c8262e'); px(5, 11, 6, 1, '#c8262e');
        } else if(kind === 'table') {
            px(1, 6, 14, 6, '#3a2618'); px(2, 6, 12, 4, '#e9e4d6');
            px(2, 12, 2, 3, '#3a2618'); px(12, 12, 2, 3, '#3a2618');
            px(3, 2, 3, 5, '#d83a3a'); px(4, 0, 1, 2, '#cfd8dc');
            px(7, 3, 3, 4, '#3f9bf0'); px(8, 1, 1, 2, '#cfd8dc');
            px(11, 4, 3, 3, '#ffffff'); px(12, 5, 1, 1, '#c8262e');
        }
    }
    root.MobstacleSunnysideArt = {
        decorate: function(renderer, ctx, tileIndex, gridWidth) {
            var layout = root.MobstacleSunnysideLayout,
                m = renderer && renderer.game && renderer.game.map;
            if(!layout || !layout.active(m!)) return false;
            var x = tileIndex % gridWidth, y = Math.floor(tileIndex / gridWidth),
                furniture = layout.furnitureAt(x,y);
            if(!furniture) return false;
            infirmary(renderer!, ctx, furniture.kind, x, y);
            return true;
        }
    };
})(typeof window !== 'undefined' ? window : null);
