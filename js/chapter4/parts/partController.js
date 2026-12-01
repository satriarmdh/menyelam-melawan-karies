import { state, dom, videos } from '../state.js';
import { fadeInContainer, fadeOutContainer, fadeAudioOut, hideAllContainersExcept, isContainerVisible } from '../utils.js';
import { ensurePartLoaded, preloadPart, releasePartVideos } from '../loader.js';

/**
 * Factory controller bersama untuk Part 1 s/d Part 7 Chapter 4
 * Menghindari duplikasi logika penguncian marker, transisi container, tekstur GPU, freeze frame, dan audio.
 */
export function createStandardPart(partNum) {
    const prevPart = partNum - 1;
    const nextPart = partNum + 1;
    const targetEl = dom[`target${partNum}`];
    const containerEl = dom[`containerPart${partNum}`];
    const soundEl = dom[`soundV${partNum}`];
    const prevSoundEl = prevPart >= 1 ? dom[`soundV${prevPart}`] : null;
    const partVideos = videos[`part${partNum}`] || [];
    const finishedKey = `part${partNum}Finished`;
    const prevFinishedKey = prevPart >= 1 ? `part${prevPart}Finished` : null;

    async function startPartVideos() {
        console.log(`🎬 [Part ${partNum}] Memulai pemutaran video...`);
        const wasVisible = isContainerVisible(containerEl);
        state.currentPart = partNum;
        state.isPlaying = true;

        dom.statusBar.textContent = `Part ${partNum} diputar`;
        dom.statusBar.classList.add('tracking');
        dom.statusBar.classList.remove('finished');

        partVideos.forEach(v => {
            if (!v) return;
            v.muted = true;
            if (v.currentTime > 0) {
                v.pause();
                v.currentTime = 0;
            }
        });

        if (containerEl && !wasVisible) fadeInContainer(containerEl, 300);
        else if (containerEl) containerEl.setAttribute('visible', true);

        const playPromises = partVideos.map(v => {
            if (!v) return Promise.resolve();
            v.muted = true;
            return v.play().catch(e => console.error(`❌ [Part ${partNum}] Video play error:`, e));
        });
        await Promise.race([Promise.all(playPromises), new Promise(r => setTimeout(r, 600))]);

        // Refresh binding tekstur WebGL shader agar langsung menampilkan frame video
        if (containerEl) {
            containerEl.querySelectorAll('a-video').forEach(av => {
                if (av && av.components && av.components.material && av.components.material.material) {
                    const m = av.components.material.material;
                    if (m.uniforms && m.uniforms.tex && m.uniforms.tex.value) {
                        m.uniforms.tex.value.needsUpdate = true;
                    }
                    if (m.map) m.map.needsUpdate = true;
                }
            });
        }

        // Freeze frame 0.5s sebelum EOF agar tidak black screen saat menunggu audio berakhir
        partVideos.forEach(v => {
            if (!v) return;
            const preventBlackScreen = function () {
                if (this.duration && this.currentTime > 1.0 && (this.duration - this.currentTime <= 0.5)) {
                    this.pause();
                    this.removeEventListener('timeupdate', preventBlackScreen);
                }
            };
            v.addEventListener('timeupdate', preventBlackScreen);
        });

        // Putar audio narasi Part ini
        try {
            if (soundEl) {
                soundEl.pause();
                soundEl.currentTime = 0;
                soundEl.muted = false;
                soundEl.volume = 1.0;
                const p = soundEl.play();
                if (p !== undefined) {
                    p.catch((err) => {
                        console.warn(`⚠️ [Part ${partNum}] Audio play deferred:`, err);
                        const resumeAudio = () => {
                            if (state.currentPart === partNum && !state[finishedKey]) {
                                soundEl.muted = false;
                                soundEl.volume = 1.0;
                                soundEl.play().catch(() => { });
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
            console.error(`❌ [Part ${partNum}] Audio error:`, e);
        }

        state.isTransitioning = false;

        let hasFinished = false;
        const finishPart = () => {
            if (hasFinished) return;
            hasFinished = true;
            clearTimeout(safetyTimer);

            console.log(`✅ [Part ${partNum}] Selesai! Transisi ke Part ${nextPart} siap.`);
            state.isPlaying = false;
            state[finishedKey] = true;

            releasePartVideos(partNum);
            preloadPart(nextPart);

            if (containerEl) {
                fadeOutContainer(containerEl, 250, () => {
                    releasePartVideos(partNum);
                    preloadPart(nextPart);
                });
            }

            state.isMarkerLocked = false;
            state.lockedMarker = null;

            dom.statusBar.textContent = `Part ${partNum} selesai! Arahkan kamera ke Marker ${nextPart}`;
            dom.statusBar.classList.remove('tracking');
            dom.statusBar.classList.add('finished');
        };

        if (soundEl) {
            soundEl.onended = finishPart;
        }

        const soundDur = (soundEl && Number.isFinite(soundEl.duration) && soundEl.duration > 0) ? soundEl.duration : 15;
        const videoDurs = partVideos.map(v => (v && Number.isFinite(v.duration) && v.duration > 0) ? v.duration : 0);
        const fallbackDur = Math.max(soundDur, ...videoDurs, 15);
        const safetyTimer = setTimeout(finishPart, (fallbackDur + 0.5) * 1000);
    }

    async function playPart() {
        const prevReady = prevFinishedKey ? state[prevFinishedKey] : true;
        const validOrder = partNum === 1
            ? (state.currentPart === 0 || state.currentPart === 1)
            : (state.currentPart === prevPart || state.currentPart === partNum);

        if (state.isPlaying || !prevReady || !validOrder || state.isTransitioning) {
            console.log(`⏹️ [Part ${partNum}] Dibatalkan: Sedang memutar part lain atau belum waktunya.`);
            return;
        }

        ensurePartLoaded(partNum);
        preloadPart(nextPart);

        state.isMarkerLocked = true;
        state.lockedMarker = partNum;
        state.isTransitioning = true;
        console.log(`🔒 [Part ${partNum}] Marker LOCKED`);

        hideAllContainersExcept(containerEl);
        if (prevSoundEl) fadeAudioOut(prevSoundEl, 300);

        const otherContainers = [1, 2, 3, 4, 5, 6, 7, 8]
            .filter(i => i !== partNum)
            .map(i => dom[`containerPart${i}`]);
        const previousContainer = otherContainers.find(c => c && isContainerVisible(c));

        if (previousContainer) {
            fadeOutContainer(previousContainer, 400, async () => {
                await startPartVideos();
            });
        } else {
            await startPartVideos();
        }
    }

    function initPart() {
        if (!targetEl) return;

        targetEl.addEventListener('targetFound', () => {
            state.isTargetInView[partNum] = true;
            state.pendingPart = partNum;
            if (!state.hasStarted || !state.cameraReady) return;

            const now = Date.now();
            if (now < state.markerIgnoreUntil && state.activeMarkerDetection !== partNum) return;

            if (state.isMarkerLocked && state.lockedMarker !== partNum) {
                dom.statusBar.textContent = `Tunggu Part ${state.lockedMarker} selesai dulu`;
                return;
            }

            if (state.currentPart > partNum) {
                dom.statusBar.textContent = 'Tidak bisa kembali ke Part sebelumnya. Tekan tombol Ulangi jika perlu.';
                if (containerEl) containerEl.setAttribute('visible', false);
                return;
            }

            const prevOk = prevFinishedKey ? state[prevFinishedKey] : (state.currentPart === 0 || state.currentPart === 1);
            if (prevOk && !state[finishedKey] && !state.isPlaying && !state.isTransitioning) {
                state.activeMarkerDetection = partNum;
                state.markerIgnoreUntil = now + state.MARKER_IGNORE_DURATION;
                playPart();
                setTimeout(() => {
                    if (!state.isPlaying) state.activeMarkerDetection = null;
                }, state.MARKER_IGNORE_DURATION);
            } else if (prevFinishedKey && !state[prevFinishedKey]) {
                dom.statusBar.textContent = `Selesaikan Part ${prevPart} dulu`;
            } else if (state[finishedKey] && state.currentPart === partNum && !state.isPlaying) {
                dom.statusBar.textContent = `Tap untuk ulang, atau scan Marker ${nextPart}`;
                state.lastScannedMarker = partNum;
            }
        });

        targetEl.addEventListener('targetLost', () => {
            state.isTargetInView[partNum] = false;
        });
    }

    return { playPart, initPart };
}
