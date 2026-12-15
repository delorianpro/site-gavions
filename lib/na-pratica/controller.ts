import { duration, equipmentImages, media, mediaTimeAt, sceneAt, timeline, type TimedScene } from "./timeline";

export type NarrativeSnapshot = {
  time: number; mediaTime: number; pendingTime: number | null; scene: TimedScene; playing: boolean;
  lightsOverride: { on: boolean; time: number; instant: boolean } | null;
  loading: boolean; ended: boolean; reduced: boolean; error: string | null; speed: number; muted: boolean; sceneVersion: number;
};
export const initialSnapshot: NarrativeSnapshot = {
  time: 0, mediaTime: 0, pendingTime: null, scene: timeline[0], playing: false, lightsOverride: null, loading: false, ended: false, reduced: false, error: null, speed: 1, muted: true, sceneVersion: 0,
};

/** One media clock. RAF paints smooth typography from video.currentTime;
 * requestVideoFrameCallback latches the frame actually presented for tracking.
 * Holds/images/interfaces use active RAF time. Buffering and hidden tabs cannot
 * advance the story. No per-caption timers or independent animation clocks.
 */
export class NarrativeController {
  private time = 0;
  private shownTime = 0;
  private scene: TimedScene;
  private running = false;
  private preparing = false;
  private prepared = false;
  private visible = false;
  private documentVisible = true;
  private reduced = false;
  private intent: "auto" | "play" | "pause" = "auto";
  private error: string | null = null;
  private raf: number | null = null;
  private videoFrame: number | null = null;
  private previousTick: number | null = null;
  private preparation: AbortController | null = null;
  private disposed = false;
  private readonly end: number;
  private events = new AbortController();
  private speed = 1;
  private muted = true;
  private lightsOverride: NarrativeSnapshot["lightsOverride"] = null;
  private sceneVersion = 0;
  private readonly imageLoads = new Map<string, Promise<void>>();
  private readonly presentedFrames = new WeakMap<HTMLVideoElement, { src: string; time: number }>();
  private presentation: Pick<NarrativeSnapshot, "time" | "mediaTime" | "scene" | "sceneVersion" | "lightsOverride"> | null = null;

  constructor(private video: HTMLVideoElement, private scenes: TimedScene[], private notify: (snapshot: NarrativeSnapshot) => void, private resolveVideo?: (scene: TimedScene) => HTMLVideoElement, private onFrame?: (surface: HTMLVideoElement) => void, private onPrepare?: (surface: HTMLVideoElement) => void) {
    if (!scenes.length) throw new Error("The narrative needs a scene.");
    this.scene = scenes[0];
    this.end = scenes.at(-1)!.end;
    this.watchVideo();
  }

  private watchVideo() {
    this.video.addEventListener("error", () => this.fail("O vídeo da demonstração está indisponível."), { signal: this.events.signal });
    // A pause can submit one final decoded frame after the last frame callback.
    // Mirror that settled frame too, without introducing another animation clock.
    const surface = this.video;
    surface.addEventListener("pause", () => { if (!this.preparing) this.onFrame?.(surface); }, { signal: this.events.signal });
  }
  setSpeed(speed: number) {
    if (![.5, 1, 1.5, 2].includes(speed)) return;
    this.speed = speed;
    if (this.scene.kind === "video") this.video.playbackRate = this.scene.rate * speed;
    this.emit();
  }
  setMuted(muted: boolean) {
    this.muted = muted;
    this.video.muted = muted;
    this.emit();
  }
  setLightsOn(on: boolean) {
    if (this.scene.presentation !== "phone" || this.scene.screen !== "home" || this.scene.equipment === "active") return;
    this.lightsOverride = { on, time: this.time, instant: this.reduced || !this.running };
    this.emit();
  }
  private decodeImage(src: string) {
    if (!this.imageLoads.has(src)) {
      const image = new Image();
      image.src = src;
      const loaded = image.decode().catch(error => { this.imageLoads.delete(src); throw error; });
      this.imageLoads.set(src, loaded);
    }
    return this.imageLoads.get(src)!;
  }
  private emit() {
    if (this.disposed) return;
    // Publish a scene only after its assets and requested frame are ready. During
    // preparation the previous presentation remains a coherent, frozen pose.
    if (!this.preparing || !this.presentation) this.presentation = { time: this.time, mediaTime: this.shownTime, scene: this.scene, sceneVersion: this.sceneVersion, lightsOverride: this.lightsOverride };
    this.notify({ ...this.presentation, pendingTime: this.preparing ? this.time : null, playing: this.running || this.preparing && this.wantsPlayback(),
      loading: this.preparing, ended: this.presentation.time >= this.end, reduced: this.reduced, error: this.error, speed: this.speed, muted: this.muted });
  }
  private wantsPlayback() {
    return this.visible && this.documentVisible && this.intent !== "pause" && (!this.reduced || this.intent === "play") && this.time < this.end && !this.error;
  }
  private unschedule() {
    if (this.raf !== null) cancelAnimationFrame(this.raf);
    if (this.videoFrame !== null) this.video.cancelVideoFrameCallback(this.videoFrame);
    this.raf = this.videoFrame = null;
    this.previousTick = null;
  }
  private stop() {
    this.unschedule();
    this.video.pause();
    if (!this.preparing) this.onFrame?.(this.video);
    this.running = false;
  }
  private fail(message: string) {
    this.stop();
    this.preparing = false;
    this.error = message;
    this.emit();
  }

  setEnvironment(environment: { visible?: boolean; documentVisible?: boolean; reduced?: boolean }) {
    if (environment.visible !== undefined) this.visible = environment.visible;
    if (environment.documentVisible !== undefined) this.documentVisible = environment.documentVisible;
    if (environment.reduced !== undefined && environment.reduced !== this.reduced) {
      this.reduced = environment.reduced;
      if (this.reduced) {
        this.intent = "auto";
        // A readable still on first entry, with manual playback available.
        if (!this.prepared && this.time === 0) {
          this.time = this.scenes.find(s => s.id === "detection")?.start ?? 0;
          this.scene = sceneAt(this.time, this.scenes);
        }
      }
    }
    this.reconcile();
  }
  toggle() {
    if (this.running || (this.preparing && this.wantsPlayback())) this.intent = "pause";
    else {
      this.intent = "play";
      if (this.time >= this.end) { this.seek(0); return; }
    }
    this.reconcile();
  }
  restart() {
    this.speed = 1;
    this.muted = true;
    this.intent = "play";
    this.error = null;
    this.seek(0);
  }
  seek(time: number, preserveLights = false) {
    this.sceneVersion++;
    this.stop();
    this.time = Math.max(0, Math.min(this.end, time));
    this.scene = sceneAt(this.time, this.scenes);
    // Manual exploration survives adjacent home scenes; seeking/replay restores the story.
    if (!preserveLights || this.scene.presentation !== "phone" || this.scene.screen !== "home") this.lightsOverride = null;
    this.prepared = false;
    void this.prepare();
  }
  private reconcile() {
    if (this.disposed) return;
    if (!this.wantsPlayback()) this.stop();
    if (!this.prepared && !this.preparing && this.visible && !this.error) { void this.prepare(); return; }
    if (!this.preparing && this.prepared && this.wantsPlayback() && !this.running) this.start();
    this.emit();
  }

  private async waitFor(event: string, signal: AbortSignal) {
    if (signal.aborted) return;
    const surface = this.video;
    await new Promise<void>(resolve => {
      const done = () => { surface.removeEventListener(event, done); surface.removeEventListener("error", done); signal.removeEventListener("abort", done); resolve(); };
      surface.addEventListener(event, done, { once: true });
      surface.addEventListener("error", done, { once: true });
      signal.addEventListener("abort", done, { once: true });
    });
  }
  private waitForFrame(surface: HTMLVideoElement, target: number, signal: AbortSignal) {
    // Register before load/seek: seeked confirms decoding, while this callback
    // confirms the requested frame was submitted for presentation.
    const frame = Math.floor((target+1e-6)*24)/24;
    return new Promise<number | null>(resolve => {
      let callback: number;
      const finish = (time: number | null) => {
        surface.cancelVideoFrameCallback(callback);
        signal.removeEventListener("abort", abort);
        surface.removeEventListener("error", abort);
        resolve(time);
      };
      const abort = () => finish(null);
      const watch = () => {
        callback = surface.requestVideoFrameCallback((_now,metadata) => {
          if (signal.aborted) { finish(null); return; }
          // A queued frame from the previous scene must not unlock the cue.
          if (Math.abs(metadata.mediaTime-frame) < 1/48) finish(metadata.mediaTime);
          else watch();
        });
      };
      signal.addEventListener("abort", abort, { once: true });
      surface.addEventListener("error", abort, { once: true });
      watch();
    });
  }
  private async prepare() {
    this.preparation?.abort();
    const job = new AbortController();
    this.preparation = job;
    const scene = this.scene;
    const surface = this.resolveVideo?.(scene) ?? this.video;
    this.onPrepare?.(this.video);
    if (surface !== this.video) this.onPrepare?.(surface);
    this.stop();
    this.preparing = true;
    this.emit();
    if (surface !== this.video) {
      this.events.abort();
      this.events = new AbortController();
      this.video = surface;
      this.watchVideo();
    }
    this.video.muted = this.muted;
    const images = [
      ...(scene.kind === "image" ? [scene.src] : []),
      ...(scene.equipment ? [equipmentImages[scene.equipment]] : []),
      ...(scene.transitionFrom ? [equipmentImages[scene.transitionFrom]] : []),
      ...(scene.presentation === "phone" ? [media.photo] : []),
    ];
    if (images.length) {
      try { await Promise.all(images.map(src => this.decodeImage(src))); }
      catch { if (!job.signal.aborted && !this.disposed) this.fail("Não foi possível carregar a imagem da demonstração."); return; }
      if (job.signal.aborted || this.disposed) return;
    }
    if (scene.kind === "video" || scene.kind === "hold") {
      const target = mediaTimeAt(scene, this.time);
      const targetFrame = Math.floor((target+1e-6)*24)/24;
      // Media currentTime is rounded to microseconds by the browser. Seeking
      // exactly to e.g. 83/24 can otherwise decode frame 82. Stay just inside
      // the requested frame without changing its cut or playback rate.
      const seekTarget = Math.max(target,targetFrame+.0001);
      const changedSource = this.video.getAttribute("src") !== scene.src || !!this.video.error;
      // Interface scenes clear the snapshot's mediaTime, but each video keeps
      // its decoded frame. Reuse that confirmed frame when revisiting it:
      // a paused seek to the same frame need not produce another frame callback.
      const cached = this.presentedFrames.get(surface);
      const sameFrame = !changedSource && cached?.src===scene.src && surface.readyState>=2 && !surface.seeking &&
        Math.abs(surface.currentTime-seekTarget)<.001 && Math.abs(cached.time-targetFrame)<1/48;
      const presented = !sameFrame && typeof surface.requestVideoFrameCallback === "function"
        ? this.waitForFrame(surface,target,job.signal) : null;
      if (changedSource) {
        this.video.src = scene.src;
        this.video.load();
      }
      // A pending seek can temporarily lower readyState to HAVE_METADATA.
      // Waiting for loadeddata there deadlocks a newer seek: that event belongs
      // to the initial load. Metadata is sufficient to replace the seek target.
      if (this.video.readyState < 1) await this.waitFor("loadedmetadata", job.signal);
      if (job.signal.aborted || this.disposed || this.error) return;
      if (Math.abs(this.video.currentTime - seekTarget) > .001 || this.video.seeking || !sameFrame && !changedSource) {
        this.video.currentTime = seekTarget;
        await this.waitFor("seeked", job.signal);
      }
      if (job.signal.aborted || this.disposed || this.error) return;
      if (this.video.readyState < 2) await this.waitFor("loadeddata", job.signal);
      if (job.signal.aborted || this.disposed || this.error) return;
      const frame = presented ? await presented : Math.floor((target+1e-6)*24)/24;
      if (frame === null || job.signal.aborted || this.disposed || this.error) return;
      this.shownTime = frame;
      this.presentedFrames.set(surface,{ src: scene.src, time: frame });
      // React's layout commit paints the new frame before exposing this scene.
    } else this.shownTime = 0;
    this.preparing = false;
    this.prepared = true;
    this.reconcile();
  }
  private start() {
    this.running = true;
    this.previousTick = null;
    if (this.scene.kind === "video") {
      this.video.playbackRate = this.scene.rate * this.speed;
      const scene = this.scene, surface = this.video, version = this.sceneVersion;
      void surface.play().then(() => {
        if (surface !== this.video || this.disposed) { surface.pause(); return; }
        if (version !== this.sceneVersion) return;
        if (!this.running || scene !== this.scene || !this.wantsPlayback()) surface.pause();
      }).catch(() => {
        if (version !== this.sceneVersion || scene !== this.scene || surface !== this.video || !this.running) return;
        this.stop();
        this.intent = "pause"; // Autoplay denied: retain a working manual play control.
        this.emit();
      });
    }
    if (this.scene.kind === "video") this.observeVideoFrame();
    this.schedule();
  }
  private observeVideoFrame() {
    if (!this.running || this.scene.kind !== "video" || typeof this.video.requestVideoFrameCallback !== "function") return;
    const scene = this.scene, surface = this.video, version = this.sceneVersion;
    this.videoFrame = surface.requestVideoFrameCallback((_now, metadata) => {
      if (!this.running || scene !== this.scene || surface !== this.video || version !== this.sceneVersion) return;
      this.videoFrame = null;
      if (metadata.mediaTime < scene.in-.0001) { this.observeVideoFrame(); return; }
      const continuous = this.canContinueInto(sceneAt(scene.end, this.scenes));
      this.shownTime = Math.min(continuous ? scene.out : scene.out - 1 / 24, metadata.mediaTime);
      this.presentedFrames.set(surface,{ src: scene.src, time: this.shownTime });
      this.onFrame?.(surface);
      if (metadata.mediaTime >= scene.out - (continuous ? 0 : 1 / 24) - .0001) { this.advance(); return; }
      this.observeVideoFrame();
    });
  }
  private schedule() {
    if (!this.running || this.disposed) return;
    this.raf = requestAnimationFrame(now => {
      this.raf = null;
      this.tick(now, this.video.currentTime);
    });
  }
  private tick(now: number, mediaTime: number) {
    if (!this.running) return;
    if (this.scene.kind === "video") {
      // Same media clock for smooth text; body bounds use only presented frames.
      // The RAF fallback uses currentTime for both. Neither advances during stalls.
      const fallback = typeof this.video.requestVideoFrameCallback !== "function";
      if (fallback) {
        this.shownTime = Math.min(this.scene.out - 1 / 24, Math.floor((mediaTime+1e-6)*24)/24);
        this.presentedFrames.set(this.video,{ src: this.scene.src, time: this.shownTime });
        this.onFrame?.(this.video);
      }
      this.time = this.scene.start + Math.max(0, Math.min(this.scene.out, mediaTime) - this.scene.in) / this.scene.rate;
      const continuous = this.canContinueInto(sceneAt(this.scene.end, this.scenes));
      if (!this.video.seeking && mediaTime >= this.scene.out - (continuous ? 0 : 1 / 24) - .0001 && (fallback || continuous)) { this.advance(); return; }
    } else {
      if (this.previousTick !== null) this.time = Math.min(this.scene.end, this.time + (now - this.previousTick) / 1000);
      this.previousTick = now;
      if (this.time >= this.scene.end) { this.advance(); return; }
    }
    this.emit();
    this.schedule();
  }
  private canContinueInto(next: TimedScene) {
    return this.scene.kind === "video" && next.kind === "video" && this.scene.src === next.src && Math.abs(this.scene.out-next.in)<1e-6 && (this.resolveVideo?.(next) ?? this.video) === this.video;
  }
  private advance() {
    const end = this.scene.end;
    if (end >= this.end) {
      this.stop();
      this.time = this.end;
      this.emit();
    } else {
      const next = sceneAt(end, this.scenes);
      const continuous = this.canContinueInto(next);
      const heldFrame = next.kind === "hold" && this.video.getAttribute("src") === next.src && (this.resolveVideo?.(next) ?? this.video) === this.video && this.video.readyState >= 2 && !this.video.seeking && Math.abs(this.shownTime-next.frame)<1/48;
      if (continuous || heldFrame) {
        // Contiguous excerpts keep the decoder running. An already presented
        // hold frame needs neither a seek nor a loading/remount cycle.
        if (continuous) this.unschedule(); else this.stop();
        this.scene = next;
        this.sceneVersion++;
        this.time = end;
        if (next.kind === "video") this.video.playbackRate = next.rate*this.speed;
        else if (next.kind === "hold") this.shownTime = next.frame;
        this.previousTick = null;
        if (continuous) { this.observeVideoFrame(); this.schedule(); }
        else this.reconcile();
        this.emit();
      } else this.seek(end, true);
    }
  }
  destroy() {
    this.disposed = true;
    this.preparation?.abort();
    this.events.abort();
    this.stop();
  }
}

// Export a stable public duration for consumers; custom scene lists use their own end.
export const narrativeDuration = duration;
