// Alle Effekte in Zeichenreihenfolge; core.ts ordnet sie zusaetzlich nach Stufe (warp, light, add, post).
import type {Entry} from './core.js';
import dissolve from './effects/dissolve.js';
import wind from './effects/wind.js';
import water from './effects/water.js';
import lava from './effects/lava.js';
import light from './effects/light.js';
import godrays from './effects/godrays.js';
import particles from './effects/particles.js';
import hitflash from './effects/hitflash.js';
import shockwave from './effects/shockwave.js';
import bloom from './effects/bloom.js';
import grade from './effects/grade.js';

/** Jedes Mal frisch, damit nach einem Kontextverlust alles neu angelegt wird. */
export default function entries(): Entry[] {
    return [
        // Zerfall zuerst: er setzt den Boden frei, den Wind und Wasser danach bewegen. Wasser spiegelt die schwankenden Kronen.
        {effect: dissolve()},
        {effect: wind()},
        {effect: water()},
        {effect: lava()},
        // Dunkelt die Nacht selbst ab; ab Stufe 3 nachts mit eigenen Schatten.
        {effect: light(), darkens: true, replaces: (quality, night) => (quality === 3 && night > 0.5 ? ['night', 'shadows'] : ['night'])},
        {effect: godrays()},
        {effect: particles()},
        {effect: hitflash()},
        {effect: shockwave()},
        {effect: bloom()},
        {effect: grade(), replaces: () => ['night']}
    ];
}
