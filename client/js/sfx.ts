// Ton ueber WebAudio: am Handy erst nach der ersten Beruehrung erlaubt. Dazu selbst erzeugte Effekte.
const Context = window.AudioContext || window.webkitAudioContext;
let context: AudioContext | null = null, noise: AudioBuffer | null = null;
const buffers: Record<string, AudioBuffer> = {}, last: Record<string, number> = {};

function ensure() {
    if(!context && Context) {
        context = new Context();
        const buffer = context.createBuffer(1, context.sampleRate, context.sampleRate), data = buffer.getChannelData(0);
        let i;
        for(i = 0; i < data.length; i += 1) { data[i] = Math.random() * 2 - 1; }
        noise = buffer;
    }
    return context;
}

function unlock() {
    // iPhone: auch bei Stummschalter abspielen (ab iOS 16.4).
    if(navigator.audioSession) { try { navigator.audioSession.type = 'playback'; } catch(e) {} }
    if(!ensure()) { return; }
    if(context!.state !== 'running') {
        context!.resume();
        const source = context!.createBufferSource();
        source.buffer = context!.createBuffer(1, 1, 22050);
        source.connect(context!.destination);
        source.start(0);
    }
}
['touchstart', 'touchend', 'pointerdown', 'click', 'keydown'].forEach(function(type) {
    document.addEventListener(type, unlock, true);
});

function load(name: string, url: string) {
    if(!ensure()) { return; }
    fetch(url).then(function(response) { return response.arrayBuffer(); }).then(function(data) {
        context!.decodeAudioData(data, function(buffer) { buffers[name] = buffer; }, function() {});
    }).catch(function() {});
}

function envelope(at: number, length: number, volume: number) {
    const gain = context!.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume, at + Math.min(0.02, length / 4));
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    gain.connect(context!.destination);
    return gain;
}
function tone(type: OscillatorType, from: number, to: number, delay: number, length: number, volume: number) {
    const at = context!.currentTime + delay, osc = context!.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(to, at + length);
    osc.connect(envelope(at, length, volume));
    osc.start(at);
    osc.stop(at + length + 0.05);
}
function hiss(filterType: BiquadFilterType, from: number, to: number, delay: number, length: number, volume: number) {
    const at = context!.currentTime + delay, source = context!.createBufferSource(), filter = context!.createBiquadFilter();
    source.buffer = noise;
    source.loop = true;
    filter.type = filterType;
    filter.frequency.setValueAtTime(from, at);
    filter.frequency.exponentialRampToValueAtTime(to, at + length);
    source.connect(filter);
    filter.connect(envelope(at, length, volume));
    source.start(at);
    source.stop(at + length + 0.05);
}

const synth: Record<string, () => void> = {
    fireball: function() { hiss('bandpass', 300, 2400, 0, 0.35, 0.35); tone('sawtooth', 220, 80, 0, 0.3, 0.08); },
    burn: function() { for(var i = 0; i < 6; i += 1) { hiss('highpass', 2500, 1800, i * 0.07 + Math.random() * 0.03, 0.05, 0.18); } },
    ice: function() { [2100, 2800, 3500, 2500].forEach(function(f, i) { tone('triangle', f, f * 0.7, i * 0.04, 0.18, 0.09); }); hiss('highpass', 5000, 3000, 0, 0.25, 0.12); },
    comet: function() { tone('sine', 1400, 300, 0, 1.7, 0.07); hiss('bandpass', 1200, 300, 0.6, 1.2, 0.12); },
    boom: function() { hiss('lowpass', 1800, 60, 0, 0.9, 0.8); tone('sine', 110, 30, 0, 0.8, 0.6); },
    roar: function() { tone('sawtooth', 130, 55, 0, 0.9, 0.22); tone('square', 97, 41, 0.03, 0.9, 0.12); hiss('lowpass', 700, 150, 0, 0.9, 0.3); },
    spin: function() { hiss('bandpass', 500, 1600, 0, 0.25, 0.4); hiss('bandpass', 1600, 400, 0.22, 0.3, 0.35); },
    gong: function() { [[98, 2.8, 0.45], [147, 2.2, 0.22], [233, 1.7, 0.14], [311, 1.2, 0.09]].forEach(function(n) { tone('sine', n[0]!, n[0]! * 0.97, 0, n[1]!, n[2]!); }); hiss('bandpass', 900, 300, 0, 0.18, 0.35); },
    swing: function() { hiss('bandpass', 900, 2600, 0, 0.12, 0.2); },
    potion: function() { [330, 420, 560].forEach(function(f, i) { tone('sine', f, f * 1.6, i * 0.09, 0.08, 0.2); }); },
    drink: function() { [0, 0.32, 0.64].forEach(function(at) { tone('sine', 420, 130, at, 0.13, 0.25); hiss('lowpass', 900, 250, at, 0.12, 0.18); }); },
    jewel: function() { [988, 1319, 1568, 1976].forEach(function(f, i) { tone('sine', f, f, i * 0.07, 0.35, 0.11); }); },
    quest: function() { [523, 659, 784, 1047].forEach(function(f, i) { tone('square', f, f, i * 0.12, i === 3 ? 0.5 : 0.14, 0.08); }); },
    icecast: function() { [1600, 2100, 2700].forEach(function(f, i) { tone('sine', f, f * 1.3, i * 0.05, 0.2, 0.1); }); hiss('highpass', 3000, 6000, 0, 0.3, 0.15); },
    bolt: function() { hiss('highpass', 800, 3500, 0, 0.12, 0.6); tone('sawtooth', 900, 60, 0, 0.25, 0.2); hiss('lowpass', 900, 100, 0.1, 0.4, 0.4); },
    thunder: function() { hiss('lowpass', 2500, 120, 0, 0.35, 0.7); hiss('lowpass', 500, 50, 0.15, 2.4, 0.7); tone('sine', 70, 28, 0.1, 1.8, 0.4); },
    quack: function() { [0, 0.11].forEach(function(at, i) { tone('square', 340 - i * 40, 190 - i * 30, at, 0.09, 0.13); tone('sawtooth', 170, 110, at, 0.09, 0.09); }); },
    giggle: function() { [700, 900, 760, 980, 820].forEach(function(f, i) { tone('triangle', f, f * 1.15, i * 0.1, 0.08, 0.1); }); }
};

// Dauerrauschen fuer den Regen; 0 = still.
let drizzle: GainNode | null = null, pitch: BiquadFilterNode | null = null;
// howl: tiefes Fauchen fuer den Schneesturm statt Regenprasseln
function rain(volume: number, howl = false) {
    if(!context || context.state !== 'running') { return; }
    if(!drizzle) {
        if(!volume) { return; }
        const source = context.createBufferSource(), filter = context.createBiquadFilter(), gain = context.createGain();
        source.buffer = noise;
        source.loop = true;
        filter.type = 'bandpass';
        filter.frequency.value = 2200;
        filter.Q.value = 0.5;
        gain.gain.value = 0;
        source.connect(filter);
        filter.connect(gain);
        gain.connect(context.destination);
        source.start(0);
        drizzle = gain;
        pitch = filter;
    }
    pitch!.frequency.setTargetAtTime(howl ? 520 + 220 * Math.sin(Date.now() / 1300) : 2200, context.currentTime, 0.3);
    drizzle.gain.setTargetAtTime(volume, context.currentTime, 0.4);
}

export default {
    context: ensure,
    load: load,
    rain: rain,
    // true = abgespielt
    play: function(name: string) {
        if(!context || context.state !== 'running') { return false; }
        const now = Date.now();
        if(synth[name] && !buffers[name]) {
            if(now - (last[name] || 0) > 120) { last[name] = now; synth[name](); }
            return true;
        }
        if(!buffers[name]) { return false; }
        if(now - (last[name] || 0) <= 120) { return true; }
        last[name] = now;
        const source = context.createBufferSource();
        source.buffer = buffers[name];
        source.connect(context.destination);
        source.start(0);
        return true;
    }
};
