/* particles.js — Canvas-based particle burst for win effects */

class ParticleSystem {
  constructor(canvasId) {
    this.canvas = document.getElementById(canvasId);
    this.ctx = this.canvas.getContext('2d');
    this.particles = [];
    this.running = false;
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    this.canvas.width = window.innerWidth;
    this.canvas.height = window.innerHeight;
  }

  /**
   * Burst particles from a DOM element's center
   * @param {HTMLElement} el  - source element
   * @param {string} color    - hex/css color
   * @param {number} count    - number of particles
   */
  burstFromElement(el, color, count = 40) {
    const rect = el.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    this._createBurst(x, y, color, count);
  }

  _createBurst(x, y, color, count) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 2 + Math.random() * 7;
      const size  = 2 + Math.random() * 5;
      this.particles.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - Math.random() * 3,
        alpha: 1,
        size,
        color,
        decay: 0.012 + Math.random() * 0.018,
        gravity: 0.18 + Math.random() * 0.1,
        rotation: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 0.2,
        shape: Math.random() > 0.5 ? 'circle' : 'spark'
      });
    }
    if (!this.running) this._loop();
  }

  /**
   * Full-screen win celebration: burst from all winning cells
   */
  celebrate(cells, color) {
    cells.forEach((el, i) => {
      setTimeout(() => this.burstFromElement(el, color, 35), i * 120);
    });
  }

  _loop() {
    this.running = true;
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    this.particles = this.particles.filter(p => p.alpha > 0.01);

    for (const p of this.particles) {
      p.x  += p.vx;
      p.y  += p.vy;
      p.vy += p.gravity;
      p.vx *= 0.98;
      p.alpha -= p.decay;
      p.rotation += p.spin;

      this.ctx.save();
      this.ctx.globalAlpha = Math.max(0, p.alpha);
      this.ctx.translate(p.x, p.y);
      this.ctx.rotate(p.rotation);

      if (p.shape === 'spark') {
        // elongated spark
        this.ctx.fillStyle = p.color;
        this.ctx.shadowColor = p.color;
        this.ctx.shadowBlur = 6;
        this.ctx.beginPath();
        this.ctx.ellipse(0, 0, p.size * 0.4, p.size * 1.6, 0, 0, Math.PI * 2);
        this.ctx.fill();
      } else {
        // glowing circle
        const grad = this.ctx.createRadialGradient(0, 0, 0, 0, 0, p.size);
        grad.addColorStop(0, p.color);
        grad.addColorStop(1, 'transparent');
        this.ctx.fillStyle = grad;
        this.ctx.shadowColor = p.color;
        this.ctx.shadowBlur = 10;
        this.ctx.beginPath();
        this.ctx.arc(0, 0, p.size, 0, Math.PI * 2);
        this.ctx.fill();
      }
      this.ctx.restore();
    }

    if (this.particles.length > 0) {
      requestAnimationFrame(() => this._loop());
    } else {
      this.running = false;
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }
  }
}

/* ── Starfield ─────────────────────────────────────────────────
   Renders a twinkling star background on the #starfield canvas  */
class Starfield {
  constructor(canvasId, starCount = 180) {
    this.canvas = document.getElementById(canvasId);
    this.ctx = this.canvas.getContext('2d');
    this.stars = [];
    this.count = starCount;
    this.resize();
    this._init();
    window.addEventListener('resize', () => { this.resize(); this._init(); });
    this._loop();
  }

  resize() {
    this.canvas.width  = window.innerWidth;
    this.canvas.height = window.innerHeight;
  }

  _init() {
    this.stars = Array.from({ length: this.count }, () => ({
      x:     Math.random() * this.canvas.width,
      y:     Math.random() * this.canvas.height,
      r:     0.4 + Math.random() * 1.6,
      alpha: 0.3 + Math.random() * 0.7,
      speed: 0.003 + Math.random() * 0.008,
      phase: Math.random() * Math.PI * 2,
      hue:   Math.random() > 0.85 ? (Math.random() > 0.5 ? 190 : 300) : 0
    }));
  }

  _loop() {
    const { ctx, canvas } = this;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const t = Date.now() * 0.001;
    for (const s of this.stars) {
      const a = s.alpha * (0.5 + 0.5 * Math.sin(t * s.speed * 60 + s.phase));
      ctx.save();
      ctx.globalAlpha = a;
      if (s.hue) {
        ctx.fillStyle = `hsl(${s.hue}, 100%, 80%)`;
        ctx.shadowColor = `hsl(${s.hue}, 100%, 80%)`;
        ctx.shadowBlur = 4;
      } else {
        ctx.fillStyle = '#ffffff';
      }
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    requestAnimationFrame(() => this._loop());
  }
}

// Instantiate starfield immediately when DOM is ready
window.__starfield = null;
window.__particles = null;
document.addEventListener('DOMContentLoaded', () => {
  window.__starfield = new Starfield('starfield');
  window.__particles = new ParticleSystem('particles');
});
