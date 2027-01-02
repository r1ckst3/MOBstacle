// Gebietsmusik als lueckenlose Schleife ueber WebAudio. Nach aussen wie ein <audio>, damit das Ueberblenden in
// audio.ts gleich bleibt. <audio loop> setzt bei MP3 hoerbar ab (Fuellproben am Anfang und Ende). Deshalb enthaelt die
// Datei vor `start` und nach `end` je eine halbe Sekunde Fortsetzung der Schleife: verschiebt ein Browser beim
// Dekodieren alles um ein paar Millisekunden, passt die Naht trotzdem.
import Sfx from './sfx.js';

export interface LoopTrack {url: string; start: number; end: number; boost?: number}
interface Playing {source: AudioBufferSourceNode; gain: GainNode}

export default class MusicLoop {
    fadingIn: ReturnType<typeof setInterval> | null = null;
    fadingOut: ReturnType<typeof setInterval> | null = null;
    // Immer "bereit": pause() muss auch waehrend des Ladens wirken.
    readonly readyState = 4;
    readonly ended = false;
    currentTime = 0;
    paused = true;
    private level = 1;
    private share = 1;
    private boost = 1;
    private buffer: AudioBuffer | null = null;
    private loading = false;
    private playing: Playing | null = null;

    private readonly track: LoopTrack;

    constructor(track: LoopTrack) {
        this.track = track;
        this.boost = track.boost ?? 1;
        // Handy und Tablet: nicht weiterspielen, wenn der Bildschirm aus oder eine andere App vorn ist.
        document.addEventListener('visibilitychange', () => { this.applyVolume(); });
    }

    get volume() { return this.level; }
    set volume(value: number) {
        this.level = value;
        this.applyVolume();
    }

    // Zusaetzlicher Anteil neben der Lautstaerke, damit das Ueberblenden unberuehrt bleibt.
    set duck(value: number) {
        this.share = value;
        this.applyVolume();
    }

    // Geladen wird erst beim ersten Abspielen.
    play(): Promise<void> {
        this.paused = false;
        if(this.buffer) { this.begin(); } else { this.fetchTrack(); }
        return Promise.resolve();
    }

    pause() {
        const context = Sfx.context(), playing = this.playing;
        this.paused = true;
        this.playing = null;
        if(!context || !playing) { return; }
        // Kurz ausklingen, sonst knackt es.
        playing.gain.gain.setTargetAtTime(0, context.currentTime, 0.015);
        playing.source.stop(context.currentTime + 0.1);
    }

    private applyVolume() {
        const context = Sfx.context();
        if(!context || !this.playing) { return; }
        const silent = document.hidden && navigator.maxTouchPoints > 0;
        this.playing.gain.gain.setTargetAtTime(silent ? 0 : this.level * this.share * this.boost, context.currentTime, 0.015);
    }

    private fetchTrack() {
        const context = Sfx.context(), url = this.track.url;
        if(this.loading || !context || !window.fetch) { return; }
        this.loading = true;
        window.fetch(url).then(function(response) {
            if(!response.ok) { throw new Error('HTTP ' + response.status); }
            return response.arrayBuffer();
        }).then(function(data) {
            // Rueckrufe statt Promise: aeltere iOS-Fassungen kennen nur diese Form.
            return new Promise<AudioBuffer>(function(resolve, reject) {
                const decoding = context.decodeAudioData(data, resolve, reject);
                if(decoding && decoding.catch) { decoding.catch(reject); }
            });
        }).then((buffer) => {
            this.loading = false;
            this.buffer = buffer;
            if(!this.paused) { this.begin(); }
        }).catch((error: unknown) => {
            this.loading = false;
            console.error('Error: ' + url + ' could not be loaded. ' + error);
        });
    }

    private begin() {
        const context = Sfx.context();
        if(!context || !this.buffer || this.playing) { return; }
        const source = context.createBufferSource(), gain = context.createGain();
        source.buffer = this.buffer;
        source.loop = true;
        source.loopStart = this.track.start;
        source.loopEnd = this.track.end;
        gain.gain.value = 0;
        source.connect(gain);
        gain.connect(context.destination);
        source.start(0, this.track.start);
        this.playing = {source: source, gain: gain};
        this.applyVolume();
    }
}
