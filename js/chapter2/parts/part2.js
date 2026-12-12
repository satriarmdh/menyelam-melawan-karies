import { state, dom, videos } from '../state.js';
import { fadeInContainer, fadeOutContainer, fadeAudioIn, hideAllContainersExcept, isContainerVisible, waitForVideoFrameReady, refreshContainerVideoTextures } from '../utils.js';
import { ensurePartLoaded, preloadPart, releasePartVideos, unloadPartVideos } from '../loader.js';

export async function playPart2() {
    // Pengecekan guard
    if (state.isPlaying || !state.part1Finished || (state.currentPart !== 1 && state.currentPart !== 2) || state.isTransitioning) {
        console.log('⏹️ [Part 2] Dibatalkan: Sedang play, Part 1 belum selesai, atau urutan salah.');
        return;
    }
    
    // Pastikan aset Part 2 siap
    ensurePartLoaded(2);

    state.isMarkerLocked = true;
    state.lockedMarker = 2;
    state.isTransitioning = true;
    console.log('🔒 [Part 2] Marker LOCKED');
    
    hideAllContainersExcept(dom.containerPart2);
    
    // Cari layar mana yang lagi nyala secara aman
    const allContainers = [dom.containerPart1, dom.containerPart3]; 
    const previousContainer = allContainers.find(c => c && c.getAttribute('visible') === 'true');
    
    if (previousContainer) {
        console.log('🔄 [Part 2] Memudarkan adegan sebelumnya...');
        fadeOutContainer(previousContainer, 400, async () => { 
            await startPart2Videos(); 
        });
    } else {
        await startPart2Videos();
    }
}

async function startPart2Videos() {
    console.log('🎬 [Part 2] Memulai pemutaran video...');
    const wasVisible = isContainerVisible(dom.containerPart2);
    state.currentPart = 2;
    state.isPlaying = true;
    
    dom.statusBar.textContent = 'Part 2 diputar';
    dom.statusBar.classList.add('tracking');
    dom.statusBar.classList.remove('finished');
    
    for (let prev = 1; prev < 2; prev++) {
        unloadPartVideos(prev);
    }

    // Reset video ke awal
    videos.part2.forEach(v => {
        if (!v) return;
        v.muted = true;
        if (v.currentTime > 0) {
            v.pause();
            v.currentTime = 0;
        }
    });

    // Pastikan video elemen part 2 dalam state bersih (sembunyi sampai frame pertama siap terputar)
    const elElemen2 = document.getElementById('video-elemen-part2');
    const vElemen2 = document.getElementById('vid-elemen-part2');
    if (elElemen2) {
        elElemen2.removeAttribute('animation__scaledown');
        elElemen2.setAttribute('scale', '1 1 1');
        elElemen2.setAttribute('visible', false);
    }

    if (vElemen2 && elElemen2) {
        if (vElemen2._elemenFirstTick) {
            vElemen2.removeEventListener('timeupdate', vElemen2._elemenFirstTick);
            vElemen2._elemenFirstTick = null;
        }
        const showElemenWhenReady = () => {
            if (state.currentPart === 2 && state.isPlaying) {
                elElemen2.setAttribute('visible', true);
            }
        };
        if (vElemen2.currentTime > 0.05) {
            showElemenWhenReady();
        } else {
            const onFirstTick = function () {
                if (this.currentTime > 0.05) {
                    this.removeEventListener('timeupdate', onFirstTick);
                    vElemen2._elemenFirstTick = null;
                    showElemenWhenReady();
                }
            };
            vElemen2._elemenFirstTick = onFirstTick;
            vElemen2.addEventListener('timeupdate', onFirstTick);
        }
    }
    
    await Promise.all(videos.part2.map(v => waitForVideoFrameReady(v, 2500)));

    const playPromises = videos.part2.map(v => v ? v.play().catch(e => console.error('❌ [Part 2] Video play error:', e)) : Promise.resolve());
    await Promise.race([Promise.all(playPromises), new Promise(r => setTimeout(r, 1500))]);
    console.log('📹 [Part 2] Semua video berjalan.');

    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    refreshContainerVideoTextures(dom.containerPart2);
    
    // FREEZE FRAME: pause video ~0.5 detik sebelum tamat agar tidak hitam (khusus elemen-part2: animasi scale-down saat selesai)
    videos.part2.forEach(v => {
        if (!v) return;

        if (v.id === 'vid-elemen-part2') {
            if (v._cleanupFade) {
                v._cleanupFade();
            }

            let isFadingOut = false;
            let fadeTimeout = null;
            let activeEl = null;

            const finalizeHide = () => {
                if (fadeTimeout) {
                    clearTimeout(fadeTimeout);
                    fadeTimeout = null;
                }
                if (activeEl) {
                    activeEl.removeEventListener('animationcomplete__scaledown', finalizeHide);
                    activeEl.setAttribute('visible', false);
                    activeEl.setAttribute('scale', '1 1 1');
                    activeEl.removeAttribute('animation__scaledown');
                }
                v.pause();
                console.log('✨ [Part 2] Video #vid-elemen-part2 selesai durasi dan telah menghilang dengan animasi scale-down.');
            };

            const hideElemen = () => {
                if (isFadingOut) return;
                isFadingOut = true;

                const el = document.getElementById('video-elemen-part2');
                activeEl = el;
                if (!el) {
                    v.pause();
                    return;
                }

                const animDuration = 600;
                el.removeAttribute('animation__scaledown');
                el.setAttribute('animation__scaledown', {
                    property: 'scale',
                    from: '1 1 1',
                    to: '0 0 0',
                    dur: animDuration,
                    easing: 'easeInQuad'
                });

                el.addEventListener('animationcomplete__scaledown', finalizeHide, { once: true });
                fadeTimeout = setTimeout(finalizeHide, animDuration + 50);
            };

            const handleElemenTimeUpdate = function () {
                if (this.duration && (this.duration - this.currentTime <= 0.70)) {
                    this.removeEventListener('timeupdate', handleElemenTimeUpdate);
                    hideElemen();
                }
            };

            const onEnded = () => hideElemen();

            v.addEventListener('ended', onEnded, { once: true });
            v.addEventListener('timeupdate', handleElemenTimeUpdate);

            v._cleanupFade = () => {
                if (fadeTimeout) {
                    clearTimeout(fadeTimeout);
                    fadeTimeout = null;
                }
                if (activeEl) {
                    activeEl.removeEventListener('animationcomplete__scaledown', finalizeHide);
                    activeEl.removeAttribute('animation__scaledown');
                }
                v.removeEventListener('timeupdate', handleElemenTimeUpdate);
                v.removeEventListener('ended', onEnded);
            };
            return;
        }

        if (v._ch2FreezeHandler) {
            v.removeEventListener('timeupdate', v._ch2FreezeHandler);
        }
        const preventBlackScreen = function () {
            if (this.duration && (this.duration - this.currentTime <= 0.5)) {
                this.pause();
                this.removeEventListener('timeupdate', preventBlackScreen);
            }
        };
        v._ch2FreezeHandler = preventBlackScreen;
        v.addEventListener('timeupdate', preventBlackScreen);
    });
    
    if (dom.containerPart2 && !wasVisible) fadeInContainer(dom.containerPart2, 400);
    else if (dom.containerPart2) dom.containerPart2.setAttribute('visible', true);

    setTimeout(() => preloadPart(3), 1200);
    
    try {
        if (dom.soundV2) {
            dom.soundV2.pause();
            dom.soundV2.currentTime = 0;
            dom.soundV2.muted = false;
            dom.soundV2.volume = 1.0;
            const p = dom.soundV2.play();
            if (p !== undefined) {
                p.catch((err) => {
                    console.warn('⚠️ [Part 2] Audio play deferred:', err);
                    const resumeAudio = () => {
                        if (state.currentPart === 2 && !state.part2Finished) {
                            dom.soundV2.muted = false;
                            dom.soundV2.volume = 1.0;
                            dom.soundV2.play().catch(() => {});
                        }
                        window.removeEventListener('click', resumeAudio, true);
                        window.removeEventListener('touchend', resumeAudio, true);
                    };
                    window.addEventListener('click', resumeAudio, { once: true, capture: true });
                    window.addEventListener('touchend', resumeAudio, { once: true, capture: true });
                });
            }
        }
    } catch (e) { 
        console.error('❌ [Part 2] Audio error:', e); 
    }
    
    state.isTransitioning = false;
    
    let hasFinished = false;
    const finishPart2 = () => {
        if (hasFinished) return;
        hasFinished = true;
        clearTimeout(safetyTimer);

        const vElemen = document.getElementById('vid-elemen-part2');
        if (vElemen) {
            if (vElemen._elemenFirstTick) {
                vElemen.removeEventListener('timeupdate', vElemen._elemenFirstTick);
                vElemen._elemenFirstTick = null;
            }
            if (vElemen._cleanupFade) vElemen._cleanupFade();
        }
        const elElemen = document.getElementById('video-elemen-part2');
        if (elElemen) {
            elElemen.removeAttribute('animation__scaledown');
            elElemen.setAttribute('scale', '1 1 1');
            elElemen.setAttribute('visible', false);
        }

        console.log('✅ [Part 2] Selesai! Video dibersihkan.');
        state.isPlaying = false;
        state.part2Finished = true;
        
        // Bersihkan decoder Part 2 & pastikan Part 3 sudah di-prefetch
        releasePartVideos(2);
        preloadPart(3);

        if (dom.containerPart2) {
            fadeOutContainer(dom.containerPart2, 250, () => {
                releasePartVideos(2);
                console.log('🧹 Layar dibersihkan dan video dimatikan.');
            });
        }
        
        state.isMarkerLocked = false;
        state.lockedMarker = null;
        console.log('🔓 [Part 2] Marker UNLOCKED');
        
        dom.statusBar.textContent = 'Tap untuk ulang, atau scan Marker 3';
        dom.statusBar.classList.remove('tracking');
        dom.statusBar.classList.add('finished');
    };

    if (dom.soundV2) {
        dom.soundV2.onended = finishPart2;
    }

    const fallbackDur = Math.max((dom.soundV2 && dom.soundV2.duration) || 0, ...videos.part2.map(v => (v && v.duration) || 0), 12);
    const safetyTimer = setTimeout(finishPart2, (fallbackDur + 0.5) * 1000);
}

export function initPart2() {
    if (!dom.target2) return;

    dom.target2.addEventListener('targetFound', () => {
        const now = Date.now();
        if (now < state.markerIgnoreUntil && state.activeMarkerDetection !== 2) return;
        
        if (state.isMarkerLocked && state.lockedMarker !== 2) {
            dom.statusBar.textContent = `Tunggu Part ${state.lockedMarker} selesai dulu`;
            return;
        }
        
        if (state.currentPart > 2) {
            dom.statusBar.textContent = 'Tidak bisa kembali ke Part sebelumnya. Tekan tombol Ulangi jika perlu.';
            if (dom.containerPart2) dom.containerPart2.setAttribute('visible', false);
            return;
        }
        
        if (state.part1Finished && !state.part2Finished && !state.isPlaying && !state.isTransitioning) {
            console.log('🎯 [Part 2] Marker 2 Terdeteksi!');
            state.activeMarkerDetection = 2;
            state.markerIgnoreUntil = now + state.MARKER_IGNORE_DURATION;
            
            playPart2();
            
            setTimeout(() => {
                if (!state.isPlaying) {
                    state.activeMarkerDetection = null;
                }
            }, state.MARKER_IGNORE_DURATION);
            
        } else if (!state.part1Finished) {
            dom.statusBar.textContent = 'Scan Marker 1 dulu untuk Part 1';
        } else if (state.part2Finished && state.currentPart === 2 && !state.isPlaying) {
            dom.statusBar.textContent = 'Tap untuk ulang, atau scan Marker 3';
            state.lastScannedMarker = 2;
        }
    });
}