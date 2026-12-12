import { dom } from './state.js';

export function fadeOutContainer(container, duration, callback) {
    if (!container) {
        if (callback) callback();
        return;
    }

    container.setAttribute('animation', {
        property: 'scale',
        from: '1 1 1',
        to: '0.8 0.8 0.8',
        dur: duration,
        easing: 'easeInQuad'
    });

    setTimeout(() => {
        container.setAttribute('visible', false);
        container.removeAttribute('animation');
        container.removeAttribute('animation__opacity');
        if (callback) callback();
    }, duration);
}

export function fadeInContainer(container, duration) {
    if (!container) return;
    container.setAttribute('visible', true);
    container.setAttribute('scale', '0.8 0.8 0.8');

    container.setAttribute('animation', {
        property: 'scale',
        from: '0.8 0.8 0.8',
        to: '1 1 1',
        dur: duration,
        easing: 'easeOutQuad'
    });

    setTimeout(() => {
        container.removeAttribute('animation');
        container.removeAttribute('animation__opacity');
    }, duration);
}

export function fadeAudioIn(audio, duration) {
    if (!audio) return;
    const steps = 30;
    const stepDuration = duration / steps;
    const volumeStep = 1.0 / steps;
    let currentStep = 0;

    const fadeInterval = setInterval(() => {
        currentStep++;
        audio.volume = Math.min(currentStep * volumeStep, 1.0);

        if (currentStep >= steps) {
            clearInterval(fadeInterval);
            audio.volume = 1.0;
        }
    }, stepDuration);
}

export function fadeAudioOut(audio, duration) {
    if (!audio) return;
    const steps = 20;
    const stepDuration = duration / steps;
    const volumeStep = 1.0 / steps;
    let currentStep = steps;

    const fadeInterval = setInterval(() => {
        currentStep--;
        audio.volume = Math.max(currentStep * volumeStep, 0);

        if (currentStep <= 0) {
            clearInterval(fadeInterval);
            audio.volume = 0;
            audio.pause();
        }
    }, stepDuration);
}

export function hideAllContainersExcept(exceptContainer) {
    const allContainers = [
        dom.containerPart1, dom.containerPart2, dom.containerPart3,
        dom.containerPart4, dom.containerPart5, dom.containerPart6, dom.containerPart7
    ];
    allContainers.forEach(container => {
        if (container && container !== exceptContainer) {
            container.setAttribute('visible', false);
        }
    });
}

// Helper: cek apakah container A-Frame sedang terlihat (visible attribute = true)
export function isContainerVisible(container) {
    if (!container) return false;
    const v = container.getAttribute('visible');
    return v === true || v === 'true';
}

export function waitForVideoFrameReady(video, timeoutMs = 2500) {
    if (!video || (video.readyState >= 2 && video.videoWidth > 0)) {
        return Promise.resolve();
    }
    return new Promise((resolve) => {
        let settled = false;
        const done = () => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            video.removeEventListener('loadeddata', onReady);
            video.removeEventListener('canplay', onReady);
            video.removeEventListener('playing', onReady);
            video.removeEventListener('error', done);
            resolve();
        };
        const onReady = () => {
            if (video.readyState >= 2 && video.videoWidth > 0) {
                done();
            }
        };
        const timer = setTimeout(done, timeoutMs);
        video.addEventListener('loadeddata', onReady);
        video.addEventListener('canplay', onReady);
        video.addEventListener('playing', onReady);
        video.addEventListener('error', done, { once: true });
    });
}

export function refreshContainerVideoTextures(container) {
    if (!container) return;
    const aVids = container.querySelectorAll('a-video');
    aVids.forEach((av) => {
        const m = av && av.components && av.components.material && av.components.material.material;
        if (!m) return;
        if (m.uniforms && m.uniforms.tex && m.uniforms.tex.value) {
            const t = m.uniforms.tex.value;
            const img = t.image;
            const ready = !!(img && img.readyState >= 2 && img.videoWidth > 0 && img.videoHeight > 0);
            if (ready) {
                m._hasVideoFrame = true;
                if (m.uniforms.uReady) {
                    m.uniforms.uReady.value = 1.0;
                }
                t._lastVideoTime = -1;
                t.needsUpdate = true;
            }
        }
        if (m.map && m.map.image && m.map.image.readyState >= 2 && m.map.image.videoWidth > 0) {
            m.map.needsUpdate = true;
        }
    });
}
