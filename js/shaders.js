// Shared helpers for safe video texture lifecycle and readiness guarding
function isVideoFrameReady(img) {
    return !!(img && img.readyState >= 2 && img.videoWidth > 0 && img.videoHeight > 0);
}

function createOptimizedVideoTexture(el) {
    const videoTexture = new THREE.VideoTexture(el);
    videoTexture.minFilter = THREE.LinearFilter;
    videoTexture.magFilter = THREE.LinearFilter;
    videoTexture.format = THREE.RGBAFormat;
    videoTexture.generateMipmaps = false;
    videoTexture.wrapS = THREE.ClampToEdgeWrapping;
    videoTexture.wrapT = THREE.ClampToEdgeWrapping;
    videoTexture._lastVideoTime = -1;
    return videoTexture;
}

function bindVideoReadiness(material, videoTexture, el) {
    if (!material || !videoTexture) return;

    if (typeof material._videoReadyCleanup === 'function') {
        material._videoReadyCleanup();
        material._videoReadyCleanup = null;
    }

    let hasFrame = isVideoFrameReady(el);
    material._hasVideoFrame = hasFrame;

    const syncReady = () => {
        const ready = isVideoFrameReady(el);
        if (ready) {
            hasFrame = true;
            material._hasVideoFrame = true;
            if (material.uniforms && material.uniforms.uReady) {
                material.uniforms.uReady.value = 1.0;
            }
            videoTexture._lastVideoTime = -1;
            videoTexture.needsUpdate = true;
        } else if (!hasFrame && material.uniforms && material.uniforms.uReady) {
            material.uniforms.uReady.value = 0.0;
        }
    };

    const onEmptied = () => {
        if (!isVideoFrameReady(el)) {
            hasFrame = false;
            material._hasVideoFrame = false;
            if (material.uniforms && material.uniforms.uReady) {
                material.uniforms.uReady.value = 0.0;
            }
        }
    };

    const onTimeUpdate = () => {
        if (material.uniforms && material.uniforms.uReady && material.uniforms.uReady.value < 0.5) {
            syncReady();
        }
    };

    syncReady();

    if (el && typeof el.addEventListener === 'function') {
        const events = ['loadeddata', 'canplay', 'canplaythrough', 'playing', 'seeked'];
        events.forEach((evt) => el.addEventListener(evt, syncReady));
        el.addEventListener('emptied', onEmptied);
        el.addEventListener('timeupdate', onTimeUpdate);
        material._videoReadyCleanup = () => {
            events.forEach((evt) => el.removeEventListener(evt, syncReady));
            el.removeEventListener('emptied', onEmptied);
            el.removeEventListener('timeupdate', onTimeUpdate);
        };
    }

    if (typeof videoTexture.update === 'function' && !videoTexture._uReadyWrapped) {
        videoTexture._uReadyWrapped = true;
        const origUpdate = videoTexture.update.bind(videoTexture);
        videoTexture.update = function () {
            const ready = isVideoFrameReady(el);
            if (ready) {
                hasFrame = true;
                material._hasVideoFrame = true;
                if (material.uniforms && material.uniforms.uReady) {
                    material.uniforms.uReady.value = 1.0;
                }
                origUpdate();
            } else if (!hasFrame && material.uniforms && material.uniforms.uReady) {
                material.uniforms.uReady.value = 0.0;
            }
        };
    }
}

function updateVideoShaderTexture(shaderInstance, data) {
    if (!data || !data.src) return;
    let el = data.src;
    if (typeof el === 'string') {
        el = document.querySelector(el) || document.getElementById(el.replace('#', ''));
    }
    if (!el || !shaderInstance.material || !shaderInstance.material.uniforms || !shaderInstance.material.uniforms.tex) return;

    const currentTex = shaderInstance.material.uniforms.tex.value;
    if (currentTex && currentTex.image === el) {
        if (!shaderInstance.material._videoReadyCleanup) {
            bindVideoReadiness(shaderInstance.material, currentTex, el);
        } else if (isVideoFrameReady(el)) {
            shaderInstance.material._hasVideoFrame = true;
            if (shaderInstance.material.uniforms.uReady) {
                shaderInstance.material.uniforms.uReady.value = 1.0;
            }
        } else if (!shaderInstance.material._hasVideoFrame && shaderInstance.material.uniforms.uReady) {
            shaderInstance.material.uniforms.uReady.value = 0.0;
        }
        return;
    }

    const videoTexture = createOptimizedVideoTexture(el);
    if (currentTex && typeof currentTex.dispose === 'function') {
        currentTex.dispose();
    }
    shaderInstance.material.uniforms.tex.value = videoTexture;
    shaderInstance.material.map = videoTexture;
    bindVideoReadiness(shaderInstance.material, videoTexture, el);
    shaderInstance.material.needsUpdate = true;
}

function tickVideoShaderTexture(material) {
    if (!material || !material.uniforms || !material.uniforms.tex || !material.uniforms.tex.value) return;
    const t = material.uniforms.tex.value;
    const img = t.image;
    const ready = isVideoFrameReady(img);
    if (ready) {
        material._hasVideoFrame = true;
        if (material.uniforms.uReady) {
            material.uniforms.uReady.value = 1.0;
        }
        if (t._lastVideoTime !== img.currentTime) {
            t._lastVideoTime = img.currentTime;
            t.needsUpdate = true;
        }
    } else if (!material._hasVideoFrame && material.uniforms.uReady) {
        material.uniforms.uReady.value = 0.0;
    }
}

// CHROMAKEY Shaders - Ultra Clean
AFRAME.registerShader('chromakey-advanced', {
    schema: { src: {type: 'map'} },
    init: function(data) {
        let el = data.src;
        if (typeof el === 'string') {
            el = document.querySelector(el) || document.getElementById(el.replace('#', ''));
        }
        const videoTexture = createOptimizedVideoTexture(el || data.src);
        this.material = new THREE.ShaderMaterial({
            uniforms: {
                tex: {value: videoTexture},
                uReady: {value: isVideoFrameReady(el) ? 1.0 : 0.0}
            },
            vertexShader: `
                varying vec2 vUv;
                void main() {
                    vUv = uv;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }
            `,
            fragmentShader: `
                uniform sampler2D tex;
                uniform float uReady;
                varying vec2 vUv;
                void main() {
                    if (uReady < 0.5) {
                        gl_FragColor = vec4(0.0, 0.0, 0.0, 0.0);
                        return;
                    }
                    vec4 color = texture2D(tex, vUv);
                    
                    // Dominasi warna hijau terhadap merah dan biru
                    float maxRB = max(color.r, color.b);
                    float greenDiff = color.g - maxRB;
                    
                    // Transisi halus feathered (tidak ekstrem, tepi lembut & anti-aliased):
                    float isGreen = smoothstep(0.04, 0.28, greenDiff) * smoothstep(0.30, 0.60, color.g);
                    
                    // Perlindungan mutlak area gelap / mata / pupil / garis hitam
                    float darkProtection = smoothstep(0.02, 0.10, max(color.g, maxRB));
                    isGreen *= darkProtection;
                    
                    float alpha = 1.0 - isGreen;
                    
                    // Despill halus menghilangkan sisa border/halo hijau di tepian objek
                    vec3 finalColor = color.rgb;
                    if (alpha < 0.98 && finalColor.g > maxRB) {
                        float despillWeight = 1.0 - smoothstep(0.70, 0.98, alpha);
                        finalColor.g = mix(finalColor.g, maxRB, despillWeight);
                    }
                    
                    gl_FragColor = vec4(finalColor, alpha);
                }
            `,
            transparent: true,
            side: THREE.DoubleSide,
            depthWrite: false
        });
        this.material.map = videoTexture;
        bindVideoReadiness(this.material, videoTexture, el || data.src);
    },
    update: function(data) {
        updateVideoShaderTexture(this, data);
    },
    tick: function() {
        tickVideoShaderTexture(this.material);
    }
});

AFRAME.registerShader('chromakey-gentle', {
    schema: { src: {type: 'map'} },
    init: function(data) {
        let el = data.src;
        if (typeof el === 'string') {
            el = document.querySelector(el) || document.getElementById(el.replace('#', ''));
        }
        const videoTexture = createOptimizedVideoTexture(el || data.src);
        this.material = new THREE.ShaderMaterial({
            uniforms: {
                tex: {value: videoTexture},
                uReady: {value: isVideoFrameReady(el) ? 1.0 : 0.0}
            },
            vertexShader: `
                varying vec2 vUv;
                void main() {
                    vUv = uv;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }
            `,
            fragmentShader: `
                uniform sampler2D tex;
                uniform float uReady;
                varying vec2 vUv;
                void main() {
                    if (uReady < 0.5) {
                        gl_FragColor = vec4(0.0, 0.0, 0.0, 0.0);
                        return;
                    }
                    vec4 color = texture2D(tex, vUv);
                    float maxRB = max(color.r, color.b);
                    float greenDiff = color.g - maxRB;
                    
                    float isGreen = smoothstep(0.05, 0.32, greenDiff) * smoothstep(0.35, 0.65, color.g);
                    
                    float darkProtection = smoothstep(0.02, 0.10, max(color.g, maxRB));
                    isGreen *= darkProtection;
                    
                    float alpha = 1.0 - isGreen;
                    
                    vec3 finalColor = color.rgb;
                    if (alpha < 0.98 && finalColor.g > maxRB) {
                        float despillWeight = 1.0 - smoothstep(0.70, 0.98, alpha);
                        finalColor.g = mix(finalColor.g, maxRB, despillWeight);
                    }
                    
                    gl_FragColor = vec4(finalColor, alpha);
                }
            `,
            transparent: true,
            side: THREE.DoubleSide,
            depthWrite: false
        });
        this.material.map = videoTexture;
        bindVideoReadiness(this.material, videoTexture, el || data.src);
    },
    update: function(data) {
        updateVideoShaderTexture(this, data);
    },
    tick: function() {
        tickVideoShaderTexture(this.material);
    }
});

AFRAME.registerShader('chromakey-bubble', {
    schema: { src: {type: 'map'} },
    init: function(data) {
        let el = data.src;
        if (typeof el === 'string') {
            el = document.querySelector(el) || document.getElementById(el.replace('#', ''));
        }
        const videoTexture = createOptimizedVideoTexture(el || data.src);
        this.material = new THREE.ShaderMaterial({
            uniforms: { 
                tex: {value: videoTexture},
                uReady: {value: isVideoFrameReady(el) ? 1.0 : 0.0},
                brightness: {value: 1.3}
            },
            vertexShader: `
                varying vec2 vUv;
                void main() {
                    vUv = uv;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }
            `,
            fragmentShader: `
                uniform sampler2D tex;
                uniform float uReady;
                uniform float brightness;
                varying vec2 vUv;
                void main() {
                    if (uReady < 0.5) {
                        gl_FragColor = vec4(0.0, 0.0, 0.0, 0.0);
                        return;
                    }
                    vec4 color = texture2D(tex, vUv);
                    float maxRB = max(color.r, color.b);
                    float greenDominance = color.g - maxRB;
                    
                    float isGreen = smoothstep(0.25, 0.45, greenDominance) * smoothstep(0.55, 0.75, color.g);
                    if (color.g > 0.75 && greenDominance > 0.35) isGreen = 1.0;
                    
                    float darkProtection = smoothstep(0.04, 0.16, max(color.g, maxRB));
                    isGreen *= darkProtection;
                    
                    float alpha = 1.0 - isGreen;
                    
                    vec3 finalColor = color.rgb;
                    if (alpha > 0.1) {
                        finalColor *= brightness;
                        finalColor = clamp(finalColor, 0.0, 1.0);
                    }
                    if (alpha > 0.01 && alpha < 0.99 && greenDominance > 0.02) {
                        float despillStrength = (1.0 - alpha) * 0.8;
                        finalColor.g = min(finalColor.g, mix(finalColor.g, maxRB, despillStrength));
                    }
                    
                    gl_FragColor = vec4(finalColor, alpha);
                }
            `,
            transparent: true,
            side: THREE.DoubleSide,
            depthWrite: false,
            blending: THREE.NormalBlending
        });
        this.material.map = videoTexture;
        bindVideoReadiness(this.material, videoTexture, el || data.src);
    },
    update: function(data) {
        updateVideoShaderTexture(this, data);
    },
    tick: function() {
        tickVideoShaderTexture(this.material);
    }
});

// CHROMAKEY Shader - Khusus Blue Screen
AFRAME.registerShader('chromakey-blue', {
    schema: { src: {type: 'map'} },
    init: function(data) {
        let el = data.src;
        if (typeof el === 'string') {
            el = document.querySelector(el) || document.getElementById(el.replace('#', ''));
        }
        const videoTexture = new THREE.VideoTexture(el || data.src);
        videoTexture.minFilter = THREE.LinearFilter;
        videoTexture.magFilter = THREE.LinearFilter;
        videoTexture.format = THREE.RGBAFormat;
        videoTexture.generateMipmaps = false;
        videoTexture.wrapS = THREE.ClampToEdgeWrapping;
        videoTexture.wrapT = THREE.ClampToEdgeWrapping;
        this.material = new THREE.ShaderMaterial({
            uniforms: { tex: {value: videoTexture} },
            vertexShader: `
                varying vec2 vUv;
                void main() {
                    vUv = uv;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }
            `,
            fragmentShader: `
                uniform sampler2D tex;
                varying vec2 vUv;
                void main() {
                    vec4 color = texture2D(tex, vUv);
                    
                    // Dominasi warna biru terhadap merah dan hijau
                    float maxRG = max(color.r, color.g);
                    float blueDiff = color.b - maxRG;
                    
                    // Transisi halus feathered (lembut, tidak bergerigi, anti-aliased):
                    float isBlue = smoothstep(0.03, 0.25, blueDiff) * smoothstep(0.30, 0.60, color.b);
                    
                    // Perlindungan mutlak area gelap / pupil / outline hitam
                    float darkProtection = smoothstep(0.02, 0.10, max(color.b, maxRG));
                    isBlue *= darkProtection;
                    
                    float alpha = 1.0 - isBlue;
                    
                    // Despill lembut menghilangkan sisa border/halo biru di tepian objek
                    vec3 finalColor = color.rgb;
                    if (alpha < 0.98 && finalColor.b > maxRG) {
                        float despillWeight = 1.0 - smoothstep(0.70, 0.98, alpha);
                        finalColor.b = mix(finalColor.b, maxRG, despillWeight);
                    }
                    
                    gl_FragColor = vec4(finalColor, alpha);
                }
            `,
            transparent: true,
            side: THREE.DoubleSide,
            depthWrite: false
        });
        this.material.map = videoTexture;
    },
    update: function(data) {
        if (data.src) {
            let el = data.src;
            if (typeof el === 'string') el = document.querySelector(el);
            if (el) {
                const videoTexture = new THREE.VideoTexture(el);
                videoTexture.minFilter = THREE.LinearFilter;
                videoTexture.magFilter = THREE.LinearFilter;
                videoTexture.format = THREE.RGBAFormat;
                videoTexture.generateMipmaps = false;
                videoTexture.wrapS = THREE.ClampToEdgeWrapping;
                videoTexture.wrapT = THREE.ClampToEdgeWrapping;
                if (this.material && this.material.uniforms && this.material.uniforms.tex) {
                    this.material.uniforms.tex.value = videoTexture;
                    this.material.map = videoTexture;
                    this.material.needsUpdate = true;
                }
            }
        }
    },
    tick: function() {
        if (this.material && this.material.uniforms && this.material.uniforms.tex && this.material.uniforms.tex.value) {
            const t = this.material.uniforms.tex.value;
            if (t.image && t.image.readyState >= 2 && !t.image.paused) {
                t.needsUpdate = true;
            }
        }
    }
});

AFRAME.registerShader('blackkey-advanced', {
    schema: { src: {type: 'map'} },
    init: function(data) {
        let el = data.src;
        if (typeof el === 'string') {
            el = document.querySelector(el) || document.getElementById(el.replace('#', ''));
        }
        const videoTexture = createOptimizedVideoTexture(el || data.src);
        
        this.material = new THREE.ShaderMaterial({
            uniforms: {
                tex: {value: videoTexture},
                uReady: {value: isVideoFrameReady(el) ? 1.0 : 0.0}
            },
            vertexShader: `
                varying vec2 vUv;
                void main() {
                    vUv = uv;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }
            `,
            fragmentShader: `
                uniform sampler2D tex;
                uniform float uReady;
                varying vec2 vUv;
                void main() {
                    if (uReady < 0.5) {
                        gl_FragColor = vec4(0.0, 0.0, 0.0, 0.0);
                        return;
                    }
                    vec4 color = texture2D(tex, vUv);
                    
                    // Cari nilai warna paling terang dari RGB (Mencari tingkat kecerahan/Luminance)
                    float brightness = max(max(color.r, color.g), color.b);
                    
                    // PENGATURAN TOLERANSI HITAM
                    // threshold: Batas di mana warna dianggap "Hitam BG" (0.05 = hampir hitam pekat)
                    // smoothing: Tingkat kehalusan pinggiran objek agar tidak bergerigi
                    float threshold = 0.06;
                    float smoothing = 0.15;
                    
                    // Smoothstep akan membuat alpha 0.0 jika brightness di bawah threshold,
                    // dan perlahan naik ke 1.0 pada area smoothing.
                    float alpha = smoothstep(threshold, threshold + smoothing, brightness);
                    
                    // Opsional: Untuk mencegah pinggiran objek terlihat kotor/gosong,
                    // kita bisa menaikkan sedikit kecerahan di area pinggiran transparan
                    vec3 finalColor = color.rgb;
                    if (alpha > 0.0 && alpha < 1.0) {
                        finalColor = finalColor + vec3(0.05); // Tambah sedikit cahaya di pinggiran
                    }

                    gl_FragColor = vec4(finalColor, alpha);
                }
            `,
            transparent: true,
            side: THREE.DoubleSide,
            depthWrite: false
        });
        this.material.map = videoTexture;
        bindVideoReadiness(this.material, videoTexture, el || data.src);
    },
    update: function(data) {
        updateVideoShaderTexture(this, data);
    },
    tick: function() {
        tickVideoShaderTexture(this.material);
    }
});

AFRAME.registerShader('chromakey-bakteri', {
    schema: { src: {type: 'map'} },
    init: function(data) {
        let el = data.src;
        if (typeof el === 'string') {
            el = document.querySelector(el) || document.getElementById(el.replace('#', ''));
        }
        const videoTexture = new THREE.VideoTexture(el || data.src);
        videoTexture.minFilter = THREE.LinearFilter;
        videoTexture.magFilter = THREE.LinearFilter;
        videoTexture.format = THREE.RGBAFormat;
        videoTexture.generateMipmaps = false;
        videoTexture.wrapS = THREE.ClampToEdgeWrapping;
        videoTexture.wrapT = THREE.ClampToEdgeWrapping;
        
        this.material = new THREE.ShaderMaterial({
            uniforms: { tex: {value: videoTexture} },
            vertexShader: `
                varying vec2 vUv;
                void main() {
                    vUv = uv;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }
            `,
            fragmentShader: `
                uniform sampler2D tex;
                varying vec2 vUv;
                
                void main() {
                    vec4 color = texture2D(tex, vUv);
                    
                    // Hitung seberapa dominan warna hijau dibanding merah dan biru
                    float maxRB = max(color.r, color.b);
                    float greenDominance = color.g - maxRB;
                    
                    // threshold 0.35 - 0.55 memastikan hanya hijau murni yang tembus pandang
                    float isGreen = smoothstep(0.35, 0.55, greenDominance);
                    
                    // Perlindungan area gelap / outline
                    float darkProtection = smoothstep(0.04, 0.16, max(color.g, maxRB));
                    isGreen *= darkProtection;
                    
                    float alpha = 1.0 - isGreen;
                    
                    vec3 finalColor = color.rgb;
                    
                    // Despill: Membersihkan sisa pantulan hijau di pinggiran bakteri
                    if (alpha > 0.01 && alpha < 0.99) {
                        finalColor.g = min(finalColor.g, (finalColor.r + finalColor.b) * 0.6);
                    }
                    
                    gl_FragColor = vec4(finalColor, alpha);
                }
            `,
            transparent: true,
            side: THREE.DoubleSide,
            depthWrite: false
        });
        this.material.map = videoTexture;
    },
    tick: function() {
        if (this.material && this.material.uniforms && this.material.uniforms.tex && this.material.uniforms.tex.value) {
            const t = this.material.uniforms.tex.value;
            if (t.image && t.image.readyState >= 2 && !t.image.paused) {
                t.needsUpdate = true;
            }
        }
    }
});

// CHROMAKEY Shader - Khusus Cyan Screen (Background biru-hijau toska seperti #2DEBE7)
// Latar cyan punya G dan B sama-sama tinggi, R rendah. Kita deteksi cyan dengan
// (min(G,B) - R) -> dominasi cyan, sekaligus memastikan G ≈ B (gbBalance).
AFRAME.registerShader('chromakey-cyan', {
    schema: { src: {type: 'map'} },
    init: function(data) {
        let el = data.src;
        if (typeof el === 'string') {
            el = document.querySelector(el) || document.getElementById(el.replace('#', ''));
        }
        const videoTexture = new THREE.VideoTexture(el || data.src);
        videoTexture.minFilter = THREE.LinearFilter;
        videoTexture.magFilter = THREE.LinearFilter;
        videoTexture.format = THREE.RGBAFormat;
        videoTexture.generateMipmaps = false;
        videoTexture.wrapS = THREE.ClampToEdgeWrapping;
        videoTexture.wrapT = THREE.ClampToEdgeWrapping;

        this.material = new THREE.ShaderMaterial({
            uniforms: { tex: {value: videoTexture} },
            vertexShader: `
                varying vec2 vUv;
                void main() {
                    vUv = uv;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }
            `,
            fragmentShader: `
                uniform sampler2D tex;
                varying vec2 vUv;

                void main() {
                    vec4 color = texture2D(tex, vUv);

                    float gb = min(color.g, color.b);
                    float cyanDominance = gb - color.r;
                    float gbBalance = 1.0 - abs(color.g - color.b);

                    // Transisi halus presisi cyan:
                    float isCyan = smoothstep(0.12, 0.35, cyanDominance) * smoothstep(0.60, 0.85, gbBalance) * smoothstep(0.35, 0.65, gb);

                    // Perlindungan area gelap
                    float darkProtection = smoothstep(0.02, 0.10, max(max(color.r, color.g), color.b));
                    isCyan *= darkProtection;

                    float alpha = 1.0 - isCyan;

                    vec3 finalColor = color.rgb;
                    if (alpha < 0.98 && finalColor.b > max(finalColor.r, finalColor.g)) {
                        float despillWeight = 1.0 - smoothstep(0.70, 0.98, alpha);
                        finalColor.b = mix(finalColor.b, max(finalColor.r, finalColor.g), despillWeight);
                    }

                    gl_FragColor = vec4(finalColor, alpha);
                }
            `,
            transparent: true,
            side: THREE.DoubleSide,
            depthWrite: false
        });
        this.material.map = videoTexture;
    },
    update: function(data) {
        if (data.src) {
            let el = data.src;
            if (typeof el === 'string') el = document.querySelector(el);
            if (el) {
                const videoTexture = new THREE.VideoTexture(el);
                videoTexture.minFilter = THREE.LinearFilter;
                videoTexture.magFilter = THREE.LinearFilter;
                videoTexture.format = THREE.RGBAFormat;
                videoTexture.generateMipmaps = false;
                videoTexture.wrapS = THREE.ClampToEdgeWrapping;
                videoTexture.wrapT = THREE.ClampToEdgeWrapping;
                if (this.material && this.material.uniforms && this.material.uniforms.tex) {
                    this.material.uniforms.tex.value = videoTexture;
                    this.material.map = videoTexture;
                    this.material.needsUpdate = true;
                }
            }
        }
    },
    tick: function() {
        if (this.material && this.material.uniforms && this.material.uniforms.tex && this.material.uniforms.tex.value) {
            const t = this.material.uniforms.tex.value;
            if (t.image && t.image.readyState >= 2 && !t.image.paused) {
                t.needsUpdate = true;
            }
        }
    }
});

// CHROMAKEY Shader - Khusus Magenta/Ungu Screen (#B200B8 & #D201D9)
AFRAME.registerShader('chromakey-magenta', {
    schema: { src: {type: 'map'} },
    init: function(data) {
        let el = data.src;
        if (typeof el === 'string') {
            el = document.querySelector(el) || document.getElementById(el.replace('#', ''));
        }
        const videoTexture = createOptimizedVideoTexture(el || data.src);

        this.material = new THREE.ShaderMaterial({
            uniforms: {
                tex: {value: videoTexture},
                uReady: {value: isVideoFrameReady(el) ? 1.0 : 0.0}
            },
            vertexShader: `
                varying vec2 vUv;
                void main() {
                    vUv = uv;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }
            `,
            fragmentShader: `
                uniform sampler2D tex;
                uniform float uReady;
                varying vec2 vUv;

                void main() {
                    if (uReady < 0.5) {
                        gl_FragColor = vec4(0.0, 0.0, 0.0, 0.0);
                        return;
                    }
                    vec4 color = texture2D(tex, vUv);

                    // Deteksi warna Magenta/Ungu (#B200B8 & #D201D9):
                    // - Latar ungu: R tinggi, B tinggi, G mendekati 0.0, selisih |R - B| sangat kecil
                    // - Karakter / corak baju: G >= 0.22 atau R jauh lebih tinggi dari B (rbBalance rendah)
                    float rb = min(color.r, color.b);
                    float magentaDominance = rb - color.g;
                    float rbBalance = 1.0 - abs(color.r - color.b);

                    // Transisi halus presisi:
                    // 1) domFactor: dominasi magenta terhadap green (0.12 - 0.25)
                    float domFactor = smoothstep(0.12, 0.25, magentaDominance);
                    // 2) balFactor: memastikan R dan B seimbang (khas ungu murni)
                    float balFactor = smoothstep(0.68, 0.80, rbBalance);
                    // 3) rbFactor: intensitas R dan B mencukupi
                    float rbFactor  = smoothstep(0.18, 0.28, rb);

                    float isMagenta = domFactor * balFactor * rbFactor;

                    // Hard-cut pengaman untuk piksel latar belakang ungu murni & border samping gambar
                    if (magentaDominance > 0.22 && rbBalance > 0.72 && rb > 0.24) {
                        isMagenta = 1.0;
                    }
                    if (color.g < 0.08 && rb > 0.28 && rbBalance > 0.75) {
                        isMagenta = 1.0;
                    }

                    // Perlindungan area gelap / pupil / outline hitam
                    float darkProtection = smoothstep(0.04, 0.16, max(max(color.r, color.g), color.b));
                    isMagenta *= darkProtection;

                    float alpha = 1.0 - isMagenta;

                    vec3 finalColor = color.rgb;

                    // Despill lembut di tepian semi-transparan untuk hilangkan sisa halo ungu
                    if (alpha > 0.0 && alpha < 0.99 && rbBalance > 0.60) {
                        float despillStrength = (1.0 - alpha) * 0.95;
                        float maxGB = max(finalColor.g, finalColor.b);
                        finalColor.r = mix(finalColor.r, min(finalColor.r, maxGB), despillStrength);
                        float avgRG = (finalColor.r + finalColor.g) * 0.5;
                        finalColor.b = mix(finalColor.b, min(finalColor.b, avgRG), despillStrength * 0.8);
                    }

                    gl_FragColor = vec4(finalColor, alpha);
                }
            `,
            transparent: true,
            side: THREE.DoubleSide,
            depthWrite: false,
            blending: THREE.NormalBlending
        });
        this.material.map = videoTexture;
        bindVideoReadiness(this.material, videoTexture, el || data.src);
    },
    update: function(data) {
        updateVideoShaderTexture(this, data);
    },
    tick: function() {
        tickVideoShaderTexture(this.material);
    }
});

// CHROMAKEY Shader - Khusus Neon Lime / Yellow-Green Screen (#C6F439 / #CFF35E / RGB: ~198-208, ~240-245, ~57-105)
AFRAME.registerShader('chromakey-neon', {
    schema: { src: {type: 'map'} },
    init: function(data) {
        let el = data.src;
        if (typeof el === 'string') {
            el = document.querySelector(el) || document.getElementById(el.replace('#', ''));
        }
        const videoTexture = createOptimizedVideoTexture(el || data.src);

        this.material = new THREE.ShaderMaterial({
            uniforms: {
                tex: {value: videoTexture},
                uReady: {value: isVideoFrameReady(el) ? 1.0 : 0.0}
            },
            vertexShader: `
                varying vec2 vUv;
                void main() {
                    vUv = uv;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }
            `,
            fragmentShader: `
                uniform sampler2D tex;
                uniform float uReady;
                varying vec2 vUv;

                void main() {
                    if (uReady < 0.5) {
                        gl_FragColor = vec4(0.0, 0.0, 0.0, 0.0);
                        return;
                    }
                    vec4 color = texture2D(tex, vUv);

                    // Deteksi warna Neon Lime/Yellow-Green (#C6F439 / #CFF35E):
                    // - Karakteristik neon: G sangat tinggi (> 0.80), R cukup tinggi (> 0.60), B rendah (< 0.55)
                    // - G selalu lebih tinggi dari R (grDiff: 0.05 - 0.20) dan jauh lebih tinggi dari B (gbDiff: 0.35 - 0.75)
                    float gbDiff = color.g - color.b;
                    float grDiff = color.g - color.r;

                    // Transisi halus presisi & toleran terhadap variasi kompresi H.264
                    float isNeon = smoothstep(0.02, 0.06, grDiff) * smoothstep(0.25, 0.40, gbDiff) * smoothstep(0.65, 0.80, color.g);

                    // Hard-cut pengaman untuk mengeliminasi kedipan bintik sisa macroblock neon
                    if (grDiff > 0.04 && gbDiff > 0.32 && color.g > 0.75 && color.r > 0.50 && color.b < 0.55) {
                        isNeon = 1.0;
                    }

                    // Perlindungan area gelap / outline teks
                    float darkProtection = smoothstep(0.04, 0.16, max(max(color.r, color.g), color.b));
                    isNeon *= darkProtection;

                    float alpha = 1.0 - isNeon;

                    vec3 finalColor = color.rgb;

                    // Despill lembut di tepian objek agar tidak ada pantulan cahaya neon kuning-hijau
                    if (alpha > 0.0 && alpha < 0.95 && isNeon > 0.05) {
                        float despillStrength = (1.0 - alpha) * 0.9;
                        finalColor.g = mix(finalColor.g, (finalColor.r + finalColor.b) * 0.5, despillStrength);
                    }

                    gl_FragColor = vec4(finalColor, alpha);
                }
            `,
            transparent: true,
            side: THREE.DoubleSide,
            depthWrite: false,
            blending: THREE.NormalBlending
        });
        this.material.map = videoTexture;
        bindVideoReadiness(this.material, videoTexture, el || data.src);
    },
    update: function(data) {
        updateVideoShaderTexture(this, data);
    },
    tick: function() {
        tickVideoShaderTexture(this.material);
    }
});

// CHROMAKEY Shader - Khusus Final Score Lavender/Lilac Screen (#B38BDD / RGB: ~179, ~139, ~221)
AFRAME.registerShader('chromakey-score', {
    schema: { src: {type: 'map'} },
    init: function(data) {
        let el = data.src;
        if (typeof el === 'string') {
            el = document.querySelector(el) || document.getElementById(el.replace('#', ''));
        }
        const videoTexture = createOptimizedVideoTexture(el || data.src);

        this.material = new THREE.ShaderMaterial({
            uniforms: {
                tex: {value: videoTexture},
                uReady: {value: isVideoFrameReady(el) ? 1.0 : 0.0}
            },
            vertexShader: `
                varying vec2 vUv;
                void main() {
                    vUv = uv;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }
            `,
            fragmentShader: `
                uniform sampler2D tex;
                uniform float uReady;
                varying vec2 vUv;

                void main() {
                    if (uReady < 0.5) {
                        gl_FragColor = vec4(0.0, 0.0, 0.0, 0.0);
                        return;
                    }
                    vec4 color = texture2D(tex, vUv);

                    // Target background color lavender/lilac: #B38BDD (RGB: 179/255, 139/255, 221/255)
                    vec3 keyColor = vec3(0.70196, 0.54510, 0.86667);
                    float dist = distance(color.rgb, keyColor);

                    // Transisi halus presisi (0.05 - 0.18)
                    float alpha = smoothstep(0.05, 0.18, dist);

                    // Hard-cut pengaman untuk piksel latar belakang murni
                    if (dist < 0.05) {
                        alpha = 0.0;
                    }

                    // Perlindungan area gelap / outline
                    float darkFactor = smoothstep(0.04, 0.16, max(max(color.r, color.g), color.b));
                    alpha = mix(1.0, alpha, darkFactor);

                    vec3 finalColor = color.rgb;

                    // Despill lembut di tepian semi-transparan untuk hilangkan sisa pantulan warna ungu muda
                    if (alpha > 0.0 && alpha < 0.99) {
                        float spillFactor = 1.0 - alpha;
                        float bExcess = max(0.0, finalColor.b - max(finalColor.r * 0.9, finalColor.g * 1.15));
                        float rExcess = max(0.0, finalColor.r - max(finalColor.g * 1.1, finalColor.b * 0.85));
                        finalColor.b -= bExcess * spillFactor * 1.2;
                        finalColor.r -= rExcess * spillFactor * 0.8;
                        finalColor = clamp(finalColor, 0.0, 1.0);
                    }

                    gl_FragColor = vec4(finalColor, alpha);
                }
            `,
            transparent: true,
            side: THREE.DoubleSide,
            depthWrite: false,
            blending: THREE.NormalBlending
        });
        this.material.map = videoTexture;
        bindVideoReadiness(this.material, videoTexture, el || data.src);
    },
    update: function(data) {
        updateVideoShaderTexture(this, data);
    },
    tick: function() {
        tickVideoShaderTexture(this.material);
    }
});

// CHROMAKEY Shader - Khusus Latar Hijau Gelap teks-part6 (RGB: ~36, ~130, ~28 / #24821c)
AFRAME.registerShader('chromakey-teks-part6', {
    schema: { src: {type: 'map'} },
    init: function(data) {
        let el = data.src;
        if (typeof el === 'string') el = document.querySelector(el);
        const videoTexture = new THREE.VideoTexture(el || data.src);
        videoTexture.minFilter = THREE.LinearFilter;
        videoTexture.magFilter = THREE.LinearFilter;
        videoTexture.format = THREE.RGBAFormat;
        videoTexture.generateMipmaps = false;
        videoTexture.wrapS = THREE.ClampToEdgeWrapping;
        videoTexture.wrapT = THREE.ClampToEdgeWrapping;

        this.material = new THREE.ShaderMaterial({
            uniforms: { tex: {value: videoTexture} },
            vertexShader: `
                varying vec2 vUv;
                void main() {
                    vUv = uv;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }
            `,
            fragmentShader: `
                uniform sampler2D tex;
                varying vec2 vUv;

                void main() {
                    vec4 color = texture2D(tex, vUv);

                    // Deteksi warna hijau gelap teks-part6 (RGB: ~36, ~130, ~28):
                    // - R ~ 0.14, G ~ 0.51, B ~ 0.11
                    // - G dominan terhadap max(R, B)
                    float greenDominance = color.g - max(color.r, color.b);

                    // Transisi halus presisi & bersih
                    float isGreen = smoothstep(0.18, 0.28, greenDominance) * smoothstep(0.32, 0.42, color.g);

                    // Hard-cut pengaman untuk piksel latar belakang murni
                    if (color.g > 0.38 && greenDominance > 0.22 && color.r < 0.25 && color.b < 0.22) {
                        isGreen = 1.0;
                    }

                    // Perlindungan area gelap / outline teks
                    float darkProtection = smoothstep(0.04, 0.16, max(max(color.r, color.g), color.b));
                    isGreen *= darkProtection;

                    float alpha = 1.0 - isGreen;

                    vec3 finalColor = color.rgb;

                    // Despill lembut di tepian teks agar tidak ada garis hijau tersisa
                    if (alpha > 0.05 && alpha < 0.95 && greenDominance > 0.05) {
                        float despillStrength = (1.0 - alpha) * 0.85;
                        finalColor.g = mix(finalColor.g, (finalColor.r + finalColor.b) * 0.5, despillStrength);
                    }

                    gl_FragColor = vec4(finalColor, alpha);
                }
            `,
            transparent: true,
            side: THREE.DoubleSide,
            depthWrite: false,
            blending: THREE.NormalBlending
        });
        this.material.map = videoTexture;
    },
    update: function(data) {
        if (data.src) {
            let el = data.src;
            if (typeof el === 'string') el = document.querySelector(el);
            if (el) {
                const videoTexture = new THREE.VideoTexture(el);
                videoTexture.minFilter = THREE.LinearFilter;
                videoTexture.magFilter = THREE.LinearFilter;
                videoTexture.format = THREE.RGBAFormat;
                videoTexture.generateMipmaps = false;
                videoTexture.wrapS = THREE.ClampToEdgeWrapping;
                videoTexture.wrapT = THREE.ClampToEdgeWrapping;
                if (this.material && this.material.uniforms && this.material.uniforms.tex) {
                    this.material.uniforms.tex.value = videoTexture;
                    this.material.map = videoTexture;
                    this.material.needsUpdate = true;
                }
            }
        }
    },
    tick: function() {
        if (this.material && this.material.uniforms && this.material.uniforms.tex && this.material.uniforms.tex.value) {
            const t = this.material.uniforms.tex.value;
            if (t.image && t.image.readyState >= 2 && !t.image.paused) {
                t.needsUpdate = true;
            }
        }
    }
});

// Alias chromakey-lavender
if (AFRAME.shaders && AFRAME.shaders['chromakey-score']) {
    AFRAME.shaders['chromakey-lavender'] = AFRAME.shaders['chromakey-score'];
}

// CHROMAKEY Shader - Khusus Latar Abu-abu/Slate elemen-part2 (RGB: 73, 94, 107 / #495E6B)
AFRAME.registerShader('chromakey-gray', {
    schema: { src: {type: 'map'} },
    init: function(data) {
        let el = data.src;
        if (typeof el === 'string') {
            el = document.querySelector(el) || document.getElementById(el.replace('#', ''));
        }
        const videoTexture = new THREE.VideoTexture(el || data.src);
        videoTexture.minFilter = THREE.LinearFilter;
        videoTexture.magFilter = THREE.LinearFilter;
        videoTexture.format = THREE.RGBAFormat;
        videoTexture.generateMipmaps = false;
        videoTexture.wrapS = THREE.ClampToEdgeWrapping;
        videoTexture.wrapT = THREE.ClampToEdgeWrapping;

        this.material = new THREE.ShaderMaterial({
            uniforms: { tex: {value: videoTexture} },
            vertexShader: `
                varying vec2 vUv;
                void main() {
                    vUv = uv;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }
            `,
            fragmentShader: `
                uniform sampler2D tex;
                varying vec2 vUv;

                void main() {
                    vec4 color = texture2D(tex, vUv);
                    float maxRGB = max(max(color.r, color.g), color.b);

                    // Pengaman mutlak: Jika video texture belum siap / hitam / kosong (readyState < 2), buat 100% transparan
                    if (maxRGB < 0.03) {
                        gl_FragColor = vec4(0.0, 0.0, 0.0, 0.0);
                        return;
                    }

                    // Target background color abu-abu/slate elemen-part2 (RGB: 73, 94, 107 / #495E6B)
                    // Normalisasi: 73.0/255.0 = 0.28627, 94.0/255.0 = 0.36863, 107.0/255.0 = 0.41961
                    vec3 keyColor = vec3(0.28627, 0.36863, 0.41961);
                    float dist = distance(color.rgb, keyColor);

                    // Transisi halus presisi ultra-clean (0.09 - 0.34)
                    // Mencegah piksel abu-abu semi-transparan mengambang sebagai border
                    float alpha = smoothstep(0.09, 0.34, dist);

                    // Hard-cut pengaman untuk piksel latar belakang murni & noise kompresi video
                    if (dist < 0.08) {
                        alpha = 0.0;
                    }

                    // Edge-fade proteksi pada 4 sisi tepi bingkai UV (mencegah garis batas kotak video)
                    float edgeMargin = 0.005;
                    float edgeFade = smoothstep(0.0, edgeMargin, vUv.x) * smoothstep(1.0, 1.0 - edgeMargin, vUv.x)
                                   * smoothstep(0.0, edgeMargin, vUv.y) * smoothstep(1.0, 1.0 - edgeMargin, vUv.y);
                    alpha *= edgeFade;

                    vec3 finalColor = color.rgb;

                    // Unmultiply / De-spill matte recovery:
                    // Menghilangkan 100% sisa tint abu-abu di tepian balon dialog & gelembung
                    if (alpha > 0.01 && alpha < 0.99) {
                        vec3 recovered = (finalColor - (1.0 - alpha) * keyColor) / max(alpha, 0.10);
                        finalColor = clamp(recovered, 0.0, 1.0);
                    }

                    gl_FragColor = vec4(finalColor, alpha);
                }
            `,
            transparent: true,
            side: THREE.DoubleSide,
            depthWrite: false,
            blending: THREE.NormalBlending
        });
        this.material.map = videoTexture;
    },
    update: function(data) {
        if (data.src) {
            let el = data.src;
            if (typeof el === 'string') el = document.querySelector(el);
            if (el) {
                const videoTexture = new THREE.VideoTexture(el);
                videoTexture.minFilter = THREE.LinearFilter;
                videoTexture.magFilter = THREE.LinearFilter;
                videoTexture.format = THREE.RGBAFormat;
                videoTexture.generateMipmaps = false;
                videoTexture.wrapS = THREE.ClampToEdgeWrapping;
                videoTexture.wrapT = THREE.ClampToEdgeWrapping;
                if (this.material && this.material.uniforms && this.material.uniforms.tex) {
                    this.material.uniforms.tex.value = videoTexture;
                    this.material.map = videoTexture;
                    this.material.needsUpdate = true;
                }
            }
        }
    },
    tick: function() {
        if (this.material && this.material.uniforms && this.material.uniforms.tex && this.material.uniforms.tex.value) {
            const t = this.material.uniforms.tex.value;
            if (t.image && t.image.readyState >= 2 && !t.image.paused) {
                t.needsUpdate = true;
            }
        }
    }
});

// Alias chromakey-abu
if (AFRAME.shaders && AFRAME.shaders['chromakey-gray']) {
    AFRAME.shaders['chromakey-abu'] = AFRAME.shaders['chromakey-gray'];
}

// CHROMAKEY Shader - Khusus Pure Yellow Screen (Chapter 3 Part 5 TEKS #FDF600 / RGB: ~253, 246, 0)
AFRAME.registerShader('chromakey-yellow', {
    schema: { src: { type: 'map' } },
    init: function (data) {
        let el = data.src;
        if (typeof el === 'string') {
            el = document.querySelector(el) || document.getElementById(el.replace('#', ''));
        }
        const videoTexture = createOptimizedVideoTexture(el || data.src);

        this.material = new THREE.ShaderMaterial({
            uniforms: {
                tex: { value: videoTexture },
                uReady: { value: isVideoFrameReady(el) ? 1.0 : 0.0 }
            },
            vertexShader: `
                varying vec2 vUv;
                void main() {
                    vUv = uv;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }
            `,
            fragmentShader: `
                uniform sampler2D tex;
                uniform float uReady;
                varying vec2 vUv;

                void main() {
                    if (uReady < 0.5) {
                        gl_FragColor = vec4(0.0, 0.0, 0.0, 0.0);
                        return;
                    }
                    vec4 color = texture2D(tex, vUv);

                    // Deteksi warna Kuning Cerah (#FDF600 / RGB ~253, 246, 0):
                    // - Karakteristik: R & G sangat tinggi (> 0.80), B sangat rendah (< 0.25)
                    float rbDiff = color.r - color.b;
                    float gbDiff = color.g - color.b;

                    float isYellow = smoothstep(0.55, 0.75, rbDiff) * smoothstep(0.55, 0.75, gbDiff) * smoothstep(0.70, 0.85, min(color.r, color.g)) * (1.0 - smoothstep(0.18, 0.32, color.b));

                    if (color.r > 0.82 && color.g > 0.78 && color.b < 0.25) {
                        isYellow = 1.0;
                    }

                    // Perlindungan area gelap / outline teks
                    float darkProtection = smoothstep(0.04, 0.16, max(max(color.r, color.g), color.b));
                    isYellow *= darkProtection;

                    float alpha = 1.0 - isYellow;
                    vec3 finalColor = color.rgb;

                    // Despill lembut di tepian
                    if (alpha > 0.0 && alpha < 0.95 && isYellow > 0.05) {
                        float despillStrength = (1.0 - alpha) * 0.8;
                        float avg = (finalColor.r + finalColor.g) * 0.5;
                        finalColor.rg = mix(finalColor.rg, vec2(avg), despillStrength);
                    }

                    gl_FragColor = vec4(finalColor, alpha);
                }
            `,
            transparent: true,
            side: THREE.DoubleSide,
            depthWrite: false,
            blending: THREE.NormalBlending
        });
        this.material.map = videoTexture;
        bindVideoReadiness(this.material, videoTexture, el || data.src);
    },
    update: function (data) {
        updateVideoShaderTexture(this, data);
    },
    tick: function () {
        tickVideoShaderTexture(this.material);
    }
});

// CHROMAKEY Shader - Khusus Mauve / Muted Violet Screen (Chapter 3 Part 6 & 7 TEKS #AC699D / RGB: ~172, 105, 157)
AFRAME.registerShader('chromakey-mauve', {
    schema: { src: { type: 'map' } },
    init: function (data) {
        let el = data.src;
        if (typeof el === 'string') {
            el = document.querySelector(el) || document.getElementById(el.replace('#', ''));
        }
        const videoTexture = createOptimizedVideoTexture(el || data.src);

        this.material = new THREE.ShaderMaterial({
            uniforms: {
                tex: { value: videoTexture },
                uReady: { value: isVideoFrameReady(el) ? 1.0 : 0.0 }
            },
            vertexShader: `
                varying vec2 vUv;
                void main() {
                    vUv = uv;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }
            `,
            fragmentShader: `
                uniform sampler2D tex;
                uniform float uReady;
                varying vec2 vUv;

                void main() {
                    if (uReady < 0.5) {
                        gl_FragColor = vec4(0.0, 0.0, 0.0, 0.0);
                        return;
                    }
                    vec4 color = texture2D(tex, vUv);

                    // Deteksi warna Mauve / Ungu Mawar (#AC699D / RGB ~172, 105, 157):
                    // - Karakteristik: R & B seimbang dan lebih tinggi dari G (selisih R-G ~ 0.26, B-G ~ 0.20)
                    // - G bernilai sedang (~0.35 - 0.48)
                    float rgDiff = color.r - color.g;
                    float bgDiff = color.b - color.g;
                    float rbBalance = 1.0 - abs(color.r - color.b);

                    float isMauve = smoothstep(0.12, 0.22, rgDiff) * smoothstep(0.08, 0.18, bgDiff) * smoothstep(0.75, 0.90, rbBalance) * smoothstep(0.20, 0.30, color.g) * (1.0 - smoothstep(0.48, 0.58, color.g));

                    if (rgDiff > 0.16 && bgDiff > 0.12 && rbBalance > 0.82 && color.g > 0.28 && color.g < 0.50) {
                        isMauve = 1.0;
                    }

                    // Perlindungan area gelap / outline teks
                    float darkProtection = smoothstep(0.04, 0.16, max(max(color.r, color.g), color.b));
                    isMauve *= darkProtection;

                    float alpha = 1.0 - isMauve;
                    vec3 finalColor = color.rgb;

                    // Despill lembut di tepian
                    if (alpha > 0.0 && alpha < 0.95 && isMauve > 0.05) {
                        float despillStrength = (1.0 - alpha) * 0.8;
                        float avg = (finalColor.r + finalColor.b) * 0.5;
                        finalColor.g = mix(finalColor.g, avg, despillStrength);
                    }

                    gl_FragColor = vec4(finalColor, alpha);
                }
            `,
            transparent: true,
            side: THREE.DoubleSide,
            depthWrite: false,
            blending: THREE.NormalBlending
        });
        this.material.map = videoTexture;
        bindVideoReadiness(this.material, videoTexture, el || data.src);
    },
    update: function (data) {
        updateVideoShaderTexture(this, data);
    },
    tick: function () {
        tickVideoShaderTexture(this.material);
    }
});

// CHROMAKEY Shader - Strict Pure Green (melindungi objek mint / biru muda / aqua seperti Chapter 3 Part 5 MASCOTSELIMUT-2)
AFRAME.registerShader('chromakey-strict-green', {
    schema: { src: { type: 'map' } },
    init: function (data) {
        let el = data.src;
        if (typeof el === 'string') {
            el = document.querySelector(el) || document.getElementById(el.replace('#', ''));
        }
        const videoTexture = createOptimizedVideoTexture(el || data.src);
        this.material = new THREE.ShaderMaterial({
            uniforms: {
                tex: { value: videoTexture },
                uReady: { value: isVideoFrameReady(el) ? 1.0 : 0.0 }
            },
            vertexShader: `
                varying vec2 vUv;
                void main() {
                    vUv = uv;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }
            `,
            fragmentShader: `
                uniform sampler2D tex;
                uniform float uReady;
                varying vec2 vUv;
                void main() {
                    if (uReady < 0.5) {
                        gl_FragColor = vec4(0.0, 0.0, 0.0, 0.0);
                        return;
                    }
                    vec4 color = texture2D(tex, vUv);

                    // Dominasi hijau murni (green screen RGB ~18,254,15) sambil melindungi objek mint/biru muda (R/B tinggi)
                    float maxRB = max(color.r, color.b);
                    float greenDiff = color.g - maxRB;

                    float isGreen = smoothstep(0.32, 0.55, greenDiff)
                        * smoothstep(0.50, 0.72, color.g)
                        * (1.0 - smoothstep(0.30, 0.52, maxRB));

                    // Perlindungan mutlak area gelap / mata / pupil / garis hitam
                    float darkProtection = smoothstep(0.02, 0.10, max(color.g, maxRB));
                    isGreen *= darkProtection;

                    float alpha = 1.0 - isGreen;

                    // Despill hanya pada piksel tepian semi-transparan agar warna mint/biru muda selimut tetap solid
                    vec3 finalColor = color.rgb;
                    if (alpha < 0.95 && finalColor.g > maxRB) {
                        float despillWeight = 1.0 - smoothstep(0.65, 0.95, alpha);
                        finalColor.g = mix(finalColor.g, maxRB, despillWeight);
                    }

                    gl_FragColor = vec4(finalColor, alpha);
                }
            `,
            transparent: true,
            side: THREE.DoubleSide,
            depthWrite: false
        });
        this.material.map = videoTexture;
        bindVideoReadiness(this.material, videoTexture, el || data.src);
    },
    update: function (data) {
        updateVideoShaderTexture(this, data);
    },
    tick: function () {
        tickVideoShaderTexture(this.material);
    }
});

// CHROMAKEY Shader - Khusus Rumput Laut & Batu (Chapter 1 Part 2 BATU SEAWEED-v2)
// Menghapus green screen neon (R sangat rendah) sambil mempertahankan rumput laut hijau zaitun (R hangat) dan tepi batu biru yang halus
AFRAME.registerShader('chromakey-seaweed', {
    schema: { src: { type: 'map' } },
    init: function (data) {
        let el = data.src;
        if (typeof el === 'string') {
            el = document.querySelector(el) || document.getElementById(el.replace('#', ''));
        }
        const videoTexture = createOptimizedVideoTexture(el || data.src);
        this.material = new THREE.ShaderMaterial({
            uniforms: {
                tex: { value: videoTexture },
                uReady: { value: isVideoFrameReady(el) ? 1.0 : 0.0 }
            },
            vertexShader: `
                varying vec2 vUv;
                void main() {
                    vUv = uv;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }
            `,
            fragmentShader: `
                uniform sampler2D tex;
                uniform float uReady;
                varying vec2 vUv;
                void main() {
                    if (uReady < 0.5) {
                        gl_FragColor = vec4(0.0, 0.0, 0.0, 0.0);
                        return;
                    }
                    vec4 color = texture2D(tex, vUv);

                    float maxRB = max(color.r, color.b);
                    float greenDiff = color.g - maxRB;

                    // Deteksi green screen neon murni (R sangat rendah, G & greenDiff tinggi)
                    // Melindungi rumput laut zaitun / hijau kekuningan yang punya kanal R hangat
                    float isGreen = smoothstep(0.24, 0.50, greenDiff)
                        * smoothstep(0.55, 0.78, color.g)
                        * (1.0 - smoothstep(0.22, 0.42, color.r));

                    // Penghalusan tepi anti-aliasing antara batu biru muda dan green screen
                    float rockEdge = smoothstep(0.14, 0.36, greenDiff)
                        * smoothstep(0.78, 0.94, color.g)
                        * smoothstep(0.22, 0.50, color.b)
                        * (1.0 - smoothstep(0.55, 0.75, color.r));
                    isGreen = max(isGreen, rockEdge);

                    // Perlindungan area gelap / bayangan batang rumput laut
                    float darkProtection = smoothstep(0.02, 0.10, max(color.g, maxRB));
                    isGreen *= darkProtection;

                    float alpha = 1.0 - isGreen;

                    // Despill hanya pada piksel tepi semi-transparan agar warna hijau rumput laut tetap solid & cerah
                    vec3 finalColor = color.rgb;
                    if (alpha < 0.96 && finalColor.g > maxRB) {
                        float despillWeight = 1.0 - smoothstep(0.65, 0.96, alpha);
                        finalColor.g = mix(finalColor.g, maxRB, despillWeight);
                    }

                    gl_FragColor = vec4(finalColor, alpha);
                }
            `,
            transparent: true,
            side: THREE.DoubleSide,
            depthWrite: false
        });
        this.material.map = videoTexture;
        bindVideoReadiness(this.material, videoTexture, el || data.src);
    },
    update: function (data) {
        updateVideoShaderTexture(this, data);
    },
    tick: function () {
        tickVideoShaderTexture(this.material);
    }
});




