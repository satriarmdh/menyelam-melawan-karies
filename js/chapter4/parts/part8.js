import { state, dom, videos } from '../state.js';
import { fadeInContainer, fadeOutContainer, fadeAudioOut, hideAllContainersExcept, isContainerVisible, waitForVideoFrameReady, refreshContainerVideoTextures } from '../utils.js';
import { ensurePartLoaded, unloadPartVideos } from '../loader.js';
import { loadAudioBuffer, preloadAudio, unlockAudioContext } from '../../audioManager.js';

let isPlayButtonActive = false;
let isNavigatingQuiz = false;
let part8SafetyTimer = null;

// Guard permanen agar soundV8 tidak diputar di luar Part 8 aktif
if (dom.soundV8 && !dom.soundV8._guardInstalled) {
    dom.soundV8._guardInstalled = true;
    const origPlay8 = dom.soundV8.play;
    dom.soundV8.play = function () {
        if (this.muted && this.volume === 0) {
            return origPlay8.apply(this, arguments);
        }
        if (state.currentPart !== 8 || !state.hasStarted || window.__quizActiveSeamless || state.currentPart === 'quiz') {
            console.warn('🔇 [Part 8 Guard] sound-v8 dicegah (currentPart: ' + state.currentPart + ', hasStarted: ' + state.hasStarted + ')');
            try {
                this.pause();
                this.currentTime = 0;
                this.muted = true;
            } catch (e) {}
            return Promise.resolve();
        }
        return origPlay8.apply(this, arguments);
    };
}

function showPlayPart8Button() {
    if (isPlayButtonActive) return;
    console.log('✨ [Part 8] Memunculkan tombol Play 3D tersinkronisasi...');
    isPlayButtonActive = true;
    isNavigatingQuiz = false;

    if (dom.btnPlayPart8_3D) {
        dom.btnPlayPart8_3D.setAttribute('visible', true);
        dom.btnPlayPart8_3D.setAttribute('scale', '0.15 0.15 0.15');

        const mesh = dom.btnPlayPart8_3D.getObject3D('mesh');
        if (mesh) {
            mesh.visible = true;
            if (mesh.material) {
                mesh.material.depthWrite = false;
                mesh.material.transparent = true;
                mesh.material.opacity = 0;
            }
        }

        setTimeout(() => {
            if (isPlayButtonActive && !isNavigatingQuiz) {
                dom.btnPlayPart8_3D.emit('play-fade-in', null, false);
            }
        }, 50);

        setTimeout(() => {
            if (isPlayButtonActive && !isNavigatingQuiz) {
                dom.btnPlayPart8_3D.setAttribute('scale', '1 1 1');
                dom.btnPlayPart8_3D.emit('play-pulse-start', null, false);
            }
        }, 650);
    }

    if (dom.btnPlayPart8_Plane) {
        dom.btnPlayPart8_Plane.setAttribute('visible', true);
        const mesh = dom.btnPlayPart8_Plane.getObject3D('mesh');
        if (mesh) {
            mesh.visible = true;
            if (mesh.material) {
                mesh.material.depthWrite = false;
                mesh.material.transparent = true;
                mesh.material.opacity = 0.001;
            }
        }
    }

    const cameraEl = document.querySelector('a-camera');
    if (cameraEl && cameraEl.components && cameraEl.components.raycaster) {
        cameraEl.components.raycaster.refreshObjects();
    }
}

function hidePlayPart8Button() {
    isPlayButtonActive = false;
    if (dom.btnPlayPart8_3D) {
        dom.btnPlayPart8_3D.setAttribute('visible', false);
        const mesh = dom.btnPlayPart8_3D.getObject3D('mesh');
        if (mesh) {
            mesh.visible = false;
            if (mesh.material) {
                mesh.material.opacity = 0;
            }
        }
    }
    if (dom.btnPlayPart8_Plane) {
        dom.btnPlayPart8_Plane.setAttribute('visible', false);
        const mesh = dom.btnPlayPart8_Plane.getObject3D('mesh');
        if (mesh) mesh.visible = false;
    }
}

export function handleNavigateToQuiz() {
    if (isNavigatingQuiz || window.__quizActiveSeamless) return;
    isNavigatingQuiz = true;
    window.__quizActiveSeamless = true;
    state.currentPart = 'quiz';
    state.isPlaying = false;
    state.part8Finished = true;
    isPlayButtonActive = false;

    if (part8SafetyTimer) {
        clearTimeout(part8SafetyTimer);
        part8SafetyTimer = null;
    }

    console.log('🐚 [Part 8] Tombol Play ditekan! Transisi slide ke kuis Bab 4...');

    if (dom.btnPlayPart8_3D) {
        dom.btnPlayPart8_3D.setAttribute('scale', '1.25 1.25 1.25');
    }

    hidePlayPart8Button();

    if (dom.soundV8) {
        dom.soundV8.pause();
        dom.soundV8.currentTime = 0;
        dom.soundV8.muted = true;
        dom.soundV8.onended = null;
    }
    videos.part8.forEach(v => {
        if (v) {
            v.pause();
            v.currentTime = 0;
        }
    });

    state.isMarkerLocked = false;
    state.lockedMarker = null;

    if (dom.statusBar) {
        dom.statusBar.textContent = 'Membuka Kuis 1...';
        dom.statusBar.classList.add('finished');
        dom.statusBar.onclick = null;
    }

    // Warm up Quiz 1 video & audio decoding immediately
    try {
        unlockAudioContext();
        const q1Benar = document.getElementById('vid-quiz1-benar');
        const q1Salah = document.getElementById('vid-quiz1-salah');
        const q1Sound = document.getElementById('sound-quiz1-pertanyaan');
        const q1SoundBenar = document.getElementById('sound-quiz1-benar');
        const q1SoundSalah = document.getElementById('sound-quiz1-salah');
        [q1Sound, q1SoundBenar, q1SoundSalah].forEach(el => {
            if (!el) return;
            const src = el.getAttribute('src') || el.src;
            if (src) preloadAudio(src);
        });
        if (q1SoundBenar) { q1SoundBenar.preload = 'auto'; q1SoundBenar.load(); }
        if (q1SoundSalah) { q1SoundSalah.preload = 'auto'; q1SoundSalah.load(); }
        if (q1Benar) {
            q1Benar.muted = true;
            q1Benar.preload = 'auto';
            try { q1Benar.currentTime = 0; } catch (e) {}
            q1Benar.play().catch(() => {});
        }
        if (q1Salah) {
            q1Salah.muted = true;
            q1Salah.preload = 'auto';
            try { q1Salah.currentTime = 0; } catch (e) {}
            q1Salah.play().catch(() => {});
        }
        if (q1Sound) {
            q1Sound.muted = false;
            q1Sound.volume = 1.0;
            const p = q1Sound.play();
            if (p !== undefined) {
                p.then(() => {}).catch(() => {
                    try { q1Sound.load(); } catch (err) {}
                });
            }
        }
    } catch (err) {
        console.warn('⚠️ Quiz 1 warm up warning:', err);
    }

    if (dom.containerPart8) {
        dom.containerPart8.emit('trigger-slide-out', null, false);
    }

    setTimeout(() => {
        if (dom.containerPart8) {
            dom.containerPart8.setAttribute('visible', false);
        }
        if (window.__startQuizSeamless) {
            window.__startQuizSeamless(1);
        }
    }, 380);
}

window.__restorePart8FromQuiz = function () {
    isNavigatingQuiz = false;
    window.__quizActiveSeamless = false;
    state.currentPart = 8;
    state.part8Finished = true;
    if (dom.soundV8) {
        dom.soundV8.muted = false;
    }
    if (dom.containerPart8) {
        dom.containerPart8.setAttribute('position', '0 0 0');
        dom.containerPart8.setAttribute('scale', '1 1 1');
        dom.containerPart8.setAttribute('visible', true);
    }
    showPlayPart8Button();
    if (dom.statusBar) {
        dom.statusBar.textContent = 'Tap untuk ulang, atau mulai Kuis';
        dom.statusBar.classList.remove('tracking');
        dom.statusBar.classList.add('finished');
    }
};

function checkPlayButtonInteraction(clientX, clientY) {
    if (!isPlayButtonActive || isNavigatingQuiz) return false;
    if (!dom.btnPlayPart8_3D || !dom.arScene) return false;

    const camera = dom.arScene.camera;
    if (!camera) return false;

    try {
        const raycaster = new THREE.Raycaster();
        const mouse = new THREE.Vector2(
            (clientX / window.innerWidth) * 2 - 1,
            -(clientY / window.innerHeight) * 2 + 1
        );
        raycaster.setFromCamera(mouse, camera);

        const targetObjects = [];
        if (dom.btnPlayPart8_3D && dom.btnPlayPart8_3D.object3D) targetObjects.push(dom.btnPlayPart8_3D.object3D);
        if (dom.btnPlayPart8_Plane && dom.btnPlayPart8_Plane.object3D) targetObjects.push(dom.btnPlayPart8_Plane.object3D);

        const intersects = raycaster.intersectObjects(targetObjects, true);
        if (intersects && intersects.length > 0) {
            console.log('🎯 [Three.js Raycaster Match] Intersected Part 8 Play Button object!');
            handleNavigateToQuiz();
            return true;
        }
    } catch (err) {
        console.warn('Play button raycaster check warning:', err);
    }

    try {
        const btnWorldPos = new THREE.Vector3();
        dom.btnPlayPart8_3D.object3D.getWorldPosition(btnWorldPos);

        const screenPos = btnWorldPos.clone().project(camera);
        if (screenPos.z < 1) {
            const screenX = (screenPos.x * 0.5 + 0.5) * window.innerWidth;
            const screenY = (-screenPos.y * 0.5 + 0.5) * window.innerHeight;
            const dist = Math.hypot(clientX - screenX, clientY - screenY);

            const edgePos = btnWorldPos.clone().add(new THREE.Vector3(0.055, 0, 0));
            const screenEdge = edgePos.project(camera);
            const projectedRadius = Math.abs((screenEdge.x - screenPos.x) * 0.5 * window.innerWidth);
            const hitRadius = Math.max(24, Math.min(65, projectedRadius * 1.3));

            if (dist <= hitRadius) {
                console.log(`🎯 [Touch Target Match] Screen-space tap on Part 8 Play Button! dist=${dist.toFixed(1)}px <= ${hitRadius.toFixed(1)}px`);
                handleNavigateToQuiz();
                return true;
            }
        }
    } catch (err) {
        console.warn('Play button screen projection check warning:', err);
    }

    return false;
}

export async function playPart8() {
    if (window.__quizActiveSeamless || state.isPlaying || !state.part7Finished || (state.currentPart !== 7 && state.currentPart !== 8) || state.isTransitioning) {
        console.log('⏹️ [Part 8] Dibatalkan: Sedang kuis, sedang play, Part 7 belum selesai, atau urutan salah.');
        return;
    }

    ensurePartLoaded(8);

    state.isMarkerLocked = true;
    state.lockedMarker = 8;
    state.isTransitioning = true;
    console.log('🔒 [Part 8] Marker LOCKED');

    hideAllContainersExcept(dom.containerPart8);
    hidePlayPart8Button();
    fadeAudioOut(dom.soundV7, 300);

    const allContainers = [
        dom.containerPart1, dom.containerPart2, dom.containerPart3,
        dom.containerPart4, dom.containerPart5, dom.containerPart6, dom.containerPart7
    ];
    const previousContainer = allContainers.find(c => c && isContainerVisible(c));

    if (previousContainer) {
        console.log('🔄 [Part 8] Memudarkan adegan sebelumnya...');
        fadeOutContainer(previousContainer, 400, async () => {
            await startPart8Videos();
        });
    } else {
        await startPart8Videos();
    }
}

async function startPart8Videos() {
    console.log('🎬 [Part 8] Memulai pemutaran video...');
    const wasVisible = isContainerVisible(dom.containerPart8);
    state.currentPart = 8;
    state.isPlaying = true;

    dom.statusBar.textContent = 'Part 8 diputar';
    dom.statusBar.classList.add('tracking');
    dom.statusBar.classList.remove('finished');

    hidePlayPart8Button();

    for (let prev = 1; prev <= 7; prev++) {
        unloadPartVideos(prev);
    }

    videos.part8.forEach((v) => {
        if (v) {
            v.muted = true;
            v.pause();
            v.currentTime = 0;
        }
    });

    const audioReadyPromise = (dom.soundV8 && dom.soundV8.src)
        ? Promise.race([
            loadAudioBuffer(dom.soundV8.src).catch(() => null),
            new Promise(r => setTimeout(r, 1500))
        ])
        : Promise.resolve();

    await Promise.all([
        ...videos.part8.map(v => waitForVideoFrameReady(v, 2500)),
        audioReadyPromise
    ]);

    const playPromises = videos.part8.map(async (v) => {
        if (!v) return;
        try {
            v.muted = true;
            await v.play();
        } catch (e) {
            console.error(`   ❌ [Part 8 Video ERROR] Gagal memutar #${v.id}:`, e);
        }
    });
    await Promise.race([Promise.all(playPromises), new Promise(r => setTimeout(r, 1200))]);
    console.log('📹 [Part 8] Seluruh video Part 8 telah dimulai.');

    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    refreshContainerVideoTextures(dom.containerPart8);

    // Freeze frame pada frame terakhir
    videos.part8.forEach(v => {
        if (!v) return;
        if (v._ch4FreezeHandler) {
            v.removeEventListener('timeupdate', v._ch4FreezeHandler);
        }
        const preventBlackScreen = function () {
            if (this.duration && this.currentTime > 1.0 && (this.duration - this.currentTime <= 0.5)) {
                this.pause();
                console.log(`⏸️ [Part 8 Freeze Frame] #${this.id} di-freeze pada detik ${this.currentTime.toFixed(2)}s`);
                this.removeEventListener('timeupdate', preventBlackScreen);
            }
        };
        v._ch4FreezeHandler = preventBlackScreen;
        v.addEventListener('timeupdate', preventBlackScreen);
    });

    // Sinkronisasi tombol Play saat ikon putih muncul pada MASCOT-4.mp4 di detik ke-8.0
    const vidSync = document.getElementById('vid-part8-mascot');
    if (vidSync) {
        if (vidSync._ch4SyncHandler) {
            vidSync.removeEventListener('timeupdate', vidSync._ch4SyncHandler);
        }
        const syncButtonOnAppear = function () {
            if (vidSync.currentTime >= 8.0 && !isPlayButtonActive && state.currentPart === 8 && state.isPlaying) {
                console.log(`🎬 [Part 8] Ikon Play muncul di papan (${vidSync.currentTime.toFixed(2)}s) -> Memicu tombol Play 3D!`);
                showPlayPart8Button();
                vidSync.removeEventListener('timeupdate', syncButtonOnAppear);
            }
        };
        vidSync._ch4SyncHandler = syncButtonOnAppear;
        vidSync.addEventListener('timeupdate', syncButtonOnAppear);
    }

    await new Promise(r => setTimeout(r, 150));
    if (dom.containerPart8 && !wasVisible) fadeInContainer(dom.containerPart8, 400);
    else if (dom.containerPart8) dom.containerPart8.setAttribute('visible', true);

    state.isTransitioning = false;

    let hasFinished = false;
    const finishPart8 = () => {
        if (hasFinished || window.__quizActiveSeamless || state.currentPart === 'quiz') return;
        hasFinished = true;
        if (part8SafetyTimer) {
            clearTimeout(part8SafetyTimer);
            part8SafetyTimer = null;
        }

        console.log('✅ [Part 8] Selesai! Video frozen di frame terakhir.');
        state.isPlaying = false;
        state.part8Finished = true;

        if (dom.containerPart8) {
            dom.containerPart8.setAttribute('visible', true);
        }

        showPlayPart8Button();

        state.isMarkerLocked = false;
        state.lockedMarker = null;
        console.log('🔓 [Part 8] Marker UNLOCKED');

        dom.statusBar.textContent = 'Tap untuk ulang, atau mulai Kuis';
        dom.statusBar.classList.remove('tracking');
        dom.statusBar.classList.add('finished');
        dom.statusBar.style.cursor = 'pointer';
        dom.statusBar.onclick = () => {
            handleNavigateToQuiz();
        };
    };

    if (dom.soundV8) {
        dom.soundV8.onended = finishPart8;
    }

    try {
        if (dom.soundV8) {
            dom.soundV8.pause();
            dom.soundV8.currentTime = 0;
            dom.soundV8.muted = false;
            dom.soundV8.volume = 1.0;
            const playPromise = dom.soundV8.play();
            if (playPromise !== undefined) {
                playPromise.catch((err) => {
                    console.warn('⚠️ [Part 8] Audio play deferred:', err);
                    const resumeAudio = () => {
                        if (state.currentPart === 8 && !state.part8Finished) {
                            unlockAudioContext();
                            dom.soundV8.muted = false;
                            dom.soundV8.volume = 1.0;
                            dom.soundV8.play().catch(() => {});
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
        console.warn('⚠️ [Part 8] Audio error:', e);
    }

    // Tunda preload aset Quiz 1 sampai setelah audio Part 8 mulai agar tidak berebut bandwidth & decoder
    setTimeout(() => {
        if (state.currentPart !== 8 || window.__quizActiveSeamless) return;
        try {
            const q1Benar = document.getElementById('vid-quiz1-benar');
            const q1Salah = document.getElementById('vid-quiz1-salah');
            if (q1Benar) { q1Benar.preload = 'auto'; q1Benar.load(); }
            if (q1Salah) { q1Salah.preload = 'auto'; q1Salah.load(); }
            ['sound-quiz1-pertanyaan', 'sound-quiz1-benar', 'sound-quiz1-salah'].forEach(id => {
                const audioEl = document.getElementById(id);
                if (audioEl) {
                    const src = audioEl.getAttribute('src') || audioEl.src;
                    if (src) preloadAudio(src);
                }
            });
            console.log('📦 [Part 8] Preloaded Quiz 1 assets in background.');
        } catch (e) {}
    }, 1500);

    const fallbackDuration = Math.max(
        (dom.soundV8 && Number.isFinite(dom.soundV8.duration) && dom.soundV8.duration > 0) ? dom.soundV8.duration : 0,
        ...videos.part8.map(v => (v && Number.isFinite(v.duration) && v.duration > 0) ? v.duration : 0),
        14.86
    );
    part8SafetyTimer = setTimeout(finishPart8, (fallbackDuration + 0.5) * 1000);
}

export function initPart8() {
    if (!dom.target8) return;

    const onTouchOrClick = (e) => {
        if (e) {
            e.stopPropagation();
            if (e.preventDefault) e.preventDefault();
        }
        handleNavigateToQuiz();
    };

    if (dom.btnPlayPart8_3D) {
        dom.btnPlayPart8_3D.addEventListener('click', onTouchOrClick);
        dom.btnPlayPart8_3D.addEventListener('touchend', onTouchOrClick);
    }
    if (dom.btnPlayPart8_Plane) {
        dom.btnPlayPart8_Plane.addEventListener('click', onTouchOrClick);
        dom.btnPlayPart8_Plane.addEventListener('touchend', onTouchOrClick);
    }

    window.addEventListener('click', (e) => {
        if (!window.__quizActiveSeamless && state.currentPart === 8 && isPlayButtonActive && !isNavigatingQuiz) {
            checkPlayButtonInteraction(e.clientX, e.clientY);
        }
    }, true);

    window.addEventListener('touchend', (e) => {
        if (!window.__quizActiveSeamless && state.currentPart === 8 && isPlayButtonActive && !isNavigatingQuiz && e.changedTouches && e.changedTouches.length > 0) {
            const t = e.changedTouches[0];
            const handled = checkPlayButtonInteraction(t.clientX, t.clientY);
            if (handled) {
                e.preventDefault();
            }
        }
    }, { passive: false, capture: true });

    dom.target8.addEventListener('targetFound', () => {
        state.isTargetInView[8] = true;
        if (window.__quizActiveSeamless) return;
        if (!state.hasStarted || !state.cameraReady) return;
        const now = Date.now();
        if (now < state.markerIgnoreUntil && state.activeMarkerDetection !== 8) return;

        if (state.isMarkerLocked && state.lockedMarker !== 8) {
            dom.statusBar.textContent = `Tunggu Part ${state.lockedMarker} selesai dulu`;
            return;
        }

        if (state.part7Finished && !state.part8Finished && !state.isPlaying && !state.isTransitioning) {
            console.log('🎯 [Part 8] Marker 8 Terdeteksi!');
            state.activeMarkerDetection = 8;
            state.markerIgnoreUntil = now + state.MARKER_IGNORE_DURATION;

            playPart8();

            setTimeout(() => {
                if (!state.isPlaying) {
                    state.activeMarkerDetection = null;
                }
            }, state.MARKER_IGNORE_DURATION);
        } else if (!state.part7Finished) {
            dom.statusBar.textContent = 'Selesaikan Part 7 terlebih dahulu sebelum Part 8.';
        }
    });

    dom.target8.addEventListener('targetLost', () => {
        state.isTargetInView[8] = false;
        console.log('💨 [Part 8] Marker 8 Hilang dari pandangan kamera');
    });
}
