import { videos } from './state.js';
import { getMediaUrl } from '../cdnConfig.js?v=20261201a';
import { preloadAudio } from '../audioManager.js';

export const PART_CONFIG = {
    1: {
        videos: [
            { id: 'vid-part1-background', localSrc: './compressed_ultra-videos/chapter4/part1/BACKGROUND-1.mp4' },
            { id: 'vid-part1-orang-mascot', localSrc: './compressed_ultra-videos/chapter4/part1/ORANG&MASCOT-2.mp4' },
            { id: 'vid-part1-goa', localSrc: './compressed_ultra-videos/chapter4/part1/GOA-3.mp4' },
            { id: 'vid-part1-rumput', localSrc: './compressed_ultra-videos/chapter4/part1/RUMPUT-4.mp4' }
        ],
        audio: { id: 'sound-v1', localSrc: './sounds/chapter4/output-sounds/sound-v1.mp3' }
    },
    2: {
        videos: [
            { id: 'vid-part2-rumput', localSrc: './compressed_ultra-videos/chapter4/part2/RUMPUT-1.mp4' },
            { id: 'vid-part2-meja-makanan', localSrc: './compressed_ultra-videos/chapter4/part2/MEJA&MAKANAN-2.mp4' },
            { id: 'vid-part2-elemen', localSrc: './compressed_ultra-videos/chapter4/part2/ELEMEN-3.mp4' }
        ],
        audio: { id: 'sound-v2', localSrc: './sounds/chapter4/output-sounds/sound-v2.mp3' }
    },
    3: {
        videos: [
            { id: 'vid-part3-background', localSrc: './compressed_ultra-videos/chapter4/part3/BACKGROUND-1.mp4' },
            { id: 'vid-part3-maskot', localSrc: './compressed_ultra-videos/chapter4/part3/MASKOT-2.mp4' },
            { id: 'vid-part3-elemen', localSrc: './compressed_ultra-videos/chapter4/part3/ELEMEN-3.mp4' }
        ],
        audio: { id: 'sound-v3', localSrc: './sounds/chapter4/output-sounds/sound-v3.mp3' }
    },
    4: {
        videos: [
            { id: 'vid-part4-background', localSrc: './compressed_ultra-videos/chapter4/part4/BACKGROUND-1.mp4' },
            { id: 'vid-part4-mascot', localSrc: './compressed_ultra-videos/chapter4/part4/MASCOT-2.mp4' },
            { id: 'vid-part4-macotkiri', localSrc: './compressed_ultra-videos/chapter4/part4/MACOTKIRI-3.mp4' },
            { id: 'vid-part4-elemen', localSrc: './compressed_ultra-videos/chapter4/part4/ELEMEN-4.mp4' }
        ],
        audio: { id: 'sound-v4', localSrc: './sounds/chapter4/output-sounds/sound-v4.mp3' }
    },
    5: {
        videos: [
            { id: 'vid-part5-background', localSrc: './compressed_ultra-videos/chapter4/part5/BACKGROUND-1.mp4' },
            { id: 'vid-part5-mascot', localSrc: './compressed_ultra-videos/chapter4/part5/MASCOT-2.mp4' },
            { id: 'vid-part5-makanan', localSrc: './compressed_ultra-videos/chapter4/part5/MAKANAN-3.mp4' },
            { id: 'vid-part5-elemen', localSrc: './compressed_ultra-videos/chapter4/part5/ELEMEN-4.mp4' }
        ],
        audio: { id: 'sound-v5', localSrc: './sounds/chapter4/output-sounds/sound-v5.mp3' }
    },
    6: {
        videos: [
            { id: 'vid-part6-background', localSrc: './compressed_ultra-videos/chapter4/part6/BACKGROUND-1.mp4' },
            { id: 'vid-part6-anak', localSrc: './compressed_ultra-videos/chapter4/part6/ANAK-2.mp4' },
            { id: 'vid-part6-mascot', localSrc: './compressed_ultra-videos/chapter4/part6/MASCOT-3.mp4' },
            { id: 'vid-part6-elemen', localSrc: './compressed_ultra-videos/chapter4/part6/ELEMEN-4.mp4' }
        ],
        audio: { id: 'sound-v6', localSrc: './sounds/chapter4/output-sounds/sound-v6.mp3' }
    },
    7: {
        videos: [
            { id: 'vid-part7-background', localSrc: './compressed_ultra-videos/chapter4/part7/BACKGROUND-1.mp4' },
            { id: 'vid-part7-anak', localSrc: './compressed_ultra-videos/chapter4/part7/ANAK-2.mp4' },
            { id: 'vid-part7-elemen', localSrc: './compressed_ultra-videos/chapter4/part7/ELEMEN-3.mp4' }
        ],
        audio: { id: 'sound-v7', localSrc: './sounds/chapter4/output-sounds/sound-v7.mp3' }
    },
    8: {
        videos: [
            { id: 'vid-part8-background', localSrc: './compressed_ultra-videos/chapter4/part8/BACKGROUND-1.mp4' },
            { id: 'vid-part8-mascot', localSrc: './compressed_ultra-videos/chapter4/part8/MASCOT-4.mp4' },
            { id: 'vid-part8-teks', localSrc: './compressed_ultra-videos/chapter4/part8/TEKS-3.mp4' }
        ],
        audio: { id: 'sound-v8', localSrc: './sounds/chapter4/output-sounds/sound-v8.mp3' }
    }
};

const loadedParts = new Set();

function resolveUrl(item) {
    if (!item) return '';
    return getMediaUrl(item.localSrc || item.src);
}

/**
 * Memuat video dan audio untuk part tertentu secara on-demand / background prefetch
 * @param {number} partNum - Nomor part (1 s/d 8)
 */
export function preloadPart(partNum) {
    if (loadedParts.has(partNum)) return;
    const config = PART_CONFIG[partNum];
    if (!config) return;
    loadedParts.add(partNum);

    console.log(`📥 [Chapter 4 Prefetch] Memulai background prefetch Part ${partNum}...`);

    if (config.audio) {
        const audioSrc = resolveUrl(config.audio);
        preloadAudio(audioSrc);
        const aEl = document.getElementById(config.audio.id);
        if (aEl && (!aEl.src || aEl.src === '' || aEl.src.endsWith('#'))) {
            aEl.src = audioSrc;
            aEl.preload = 'none';
        }
    }

    if (config.videos) {
        config.videos.forEach(v => {
            const vEl = document.getElementById(v.id);
            if (vEl && (!vEl.src || vEl.src === '' || vEl.src.endsWith('#'))) {
                vEl.src = resolveUrl(v);
                vEl.preload = 'auto';
                vEl.load();
            }
        });
    }
}

/**
 * Memastikan part yang akan diputar sudah memiliki src
 */
export function ensurePartLoaded(partNum) {
    const config = PART_CONFIG[partNum];
    if (!config) return;

    if (config.audio) {
        const audioSrc = resolveUrl(config.audio);
        preloadAudio(audioSrc);
        const aEl = document.getElementById(config.audio.id);
        if (aEl && (!aEl.src || aEl.src === '' || aEl.src.endsWith('#'))) {
            aEl.src = audioSrc;
            aEl.preload = 'none';
        }
    }

    preloadPart(partNum);
}

/**
 * Melepas penuh decoder hardware & buffer memori video untuk part yang sudah lewat
 */
export function unloadPartVideos(partNum) {
    if (!videos['part' + partNum]) return;
    videos['part' + partNum].forEach(v => {
        if (!v) return;
        try {
            v.pause();
            if (v.getAttribute('src') || v.src) {
                v.removeAttribute('src');
                v.load();
            }
        } catch (e) { }
    });
    loadedParts.delete(partNum);
}

/**
 * Menghentikan dan mengosongkan decoder video dari part yang sudah selesai
 */
export function releasePartVideos(partNum) {
    if (videos['part' + partNum]) {
        videos['part' + partNum].forEach(v => {
            if (v) {
                try {
                    v.pause();
                    v.currentTime = 0;
                } catch (e) { }
            }
        });
    }
    if (partNum > 1) {
        unloadPartVideos(partNum - 1);
    }
}

if (PART_CONFIG[1] && PART_CONFIG[1].audio) {
    preloadAudio(resolveUrl(PART_CONFIG[1].audio));
}
if (PART_CONFIG[2] && PART_CONFIG[2].audio) {
    preloadAudio(resolveUrl(PART_CONFIG[2].audio));
}
