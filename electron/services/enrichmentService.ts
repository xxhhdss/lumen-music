import type { EnrichmentStatus } from '../../src/types/music';
import type { LibraryService } from './libraryService';
import type { LyricsService } from './lyricsService';
import type { SettingsStore } from './settingsStore';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class EnrichmentService {
  private status: EnrichmentStatus = {
    running: false,
    paused: false,
    phase: 'idle',
    coversDone: 0,
    coversTotal: 0,
    coversMatched: 0,
    lyricsDone: 0,
    lyricsTotal: 0,
    lyricsMatched: 0,
    currentTitle: '',
  };

  private runToken = 0;
  private onProgressCb?: (status: EnrichmentStatus) => void;
  private lastEmitTs = 0;
  private foregroundBusyCount = 0;

  constructor(
    private readonly libraryService: LibraryService,
    private readonly lyricsService: LyricsService,
    private readonly settingsStore: SettingsStore
  ) {}

  setProgressCallback(cb: (status: EnrichmentStatus) => void): void {
    this.onProgressCb = cb;
  }

  getStatus(): EnrichmentStatus {
    return { ...this.status };
  }

  /** Temporarily yields background workers while user actively requests a playing track's lyrics */
  beginForegroundPriority(): () => void {
    this.foregroundBusyCount++;
    let ended = false;
    return () => {
      if (!ended) {
        ended = true;
        this.foregroundBusyCount = Math.max(0, this.foregroundBusyCount - 1);
      }
    };
  }

  private emitProgress(force = false): void {
    const now = Date.now();
    if (!force && now - this.lastEmitTs < 250) return;
    this.lastEmitTs = now;
    this.onProgressCb?.({ ...this.status });
  }

  private async waitIfPausedOrBusy(token: number): Promise<boolean> {
    while (
      token === this.runToken &&
      (this.status.paused || this.foregroundBusyCount > 0)
    ) {
      await sleep(220);
    }
    return token === this.runToken;
  }

  pause(): EnrichmentStatus {
    if (this.status.running) {
      this.status.paused = true;
      this.emitProgress(true);
    }
    return this.getStatus();
  }

  resume(): EnrichmentStatus {
    if (this.status.running && this.status.paused) {
      this.status.paused = false;
      this.emitProgress(true);
    }
    return this.getStatus();
  }

  stop(silent = false): void {
    this.runToken++;
    this.status.running = false;
    this.status.paused = false;
    this.status.phase = 'idle';
    this.status.currentTitle = '';
    if (!silent) {
      this.emitProgress(true);
    }
  }

  start(forceRetry = false): EnrichmentStatus {
    const settings = this.settingsStore.get();
    const tracks = this.libraryService.getLibrary().tracks;
    if (tracks.length === 0) {
      this.status = {
        running: false,
        paused: false,
        phase: 'idle',
        coversDone: 0,
        coversTotal: 0,
        coversMatched: 0,
        lyricsDone: 0,
        lyricsTotal: 0,
        lyricsMatched: 0,
        currentTitle: '',
      };
      this.emitProgress(true);
      return this.getStatus();
    }

    const coverQueue = settings.autoFetchCovers
      ? tracks.filter((t) => this.libraryService.shouldFetchCover(t, forceRetry))
      : [];
    const lyricsQueue = settings.lyrics.autoFetchOnline
      ? tracks.filter((t) => this.lyricsService.shouldEnrichLyrics(t, forceRetry))
      : [];

    if (coverQueue.length === 0 && lyricsQueue.length === 0) {
      this.status = {
        running: false,
        paused: false,
        phase: 'done',
        coversDone: 0,
        coversTotal: 0,
        coversMatched: 0,
        lyricsDone: 0,
        lyricsTotal: 0,
        lyricsMatched: 0,
        currentTitle: '',
      };
      this.emitProgress(true);
      return this.getStatus();
    }

    const token = ++this.runToken;
    this.status = {
      running: true,
      paused: false,
      phase: coverQueue.length > 0 ? 'covers' : 'lyrics',
      coversDone: 0,
      coversTotal: coverQueue.length,
      coversMatched: 0,
      lyricsDone: 0,
      lyricsTotal: lyricsQueue.length,
      lyricsMatched: 0,
      currentTitle: '',
    };
    this.emitProgress(true);

    void this.runPipeline(token, coverQueue, lyricsQueue, forceRetry);
    return this.getStatus();
  }

  private async runPipeline(
    token: number,
    coverQueue: ReturnType<LibraryService['getLibrary']>['tracks'],
    lyricsQueue: ReturnType<LibraryService['getLibrary']>['tracks'],
    forceRetry: boolean
  ): Promise<void> {
    // ---- PHASE 1: High-priority Album Cover Art (4 concurrent workers) ----
    if (coverQueue.length > 0) {
      this.status.phase = 'covers';
      this.emitProgress(true);

      let cursor = 0;
      let dirtyCount = 0;
      let lastUiPush = Date.now();

      const flushUiIfNeeded = (force = false) => {
        const now = Date.now();
        if (dirtyCount > 0 && (force || dirtyCount >= 3 || now - lastUiPush >= 650)) {
          dirtyCount = 0;
          lastUiPush = now;
          this.libraryService.flushCache();
          this.libraryService.emitUpdated();
        }
      };

      const coverWorker = async () => {
        while (token === this.runToken) {
          if (!(await this.waitIfPausedOrBusy(token))) return;
          const idx = cursor++;
          if (idx >= coverQueue.length) return;
          const track = coverQueue[idx];

          this.status.currentTitle = track.title;
          // Skip if sibling album track already filled this track's cover moments ago
          if (!track.coverUrl) {
            const found = await this.libraryService.fetchMissingCover(track.id, {
              silent: true,
              deferCacheSave: true,
            });
            if (found) {
              this.status.coversMatched++;
              dirtyCount++;
            }
          } else {
            this.status.coversMatched++;
          }

          this.status.coversDone++;
          flushUiIfNeeded(false);
          this.emitProgress(false);
          await sleep(75);
        }
      };

      await Promise.all(
        Array.from({ length: Math.min(4, coverQueue.length) }, () => coverWorker())
      );

      if (token !== this.runToken) return;
      this.libraryService.flushCache();
      this.libraryService.emitUpdated();
      this.emitProgress(true);
    }

    // ---- PHASE 2: Lyrics & Bilingual Translation Pre-matching (gentle single worker to avoid API 405 rate limits) ----
    if (lyricsQueue.length > 0) {
      this.status.phase = 'lyrics';
      this.emitProgress(true);

      let cursor = 0;
      const lyricsWorker = async () => {
        while (token === this.runToken) {
          if (!(await this.waitIfPausedOrBusy(token))) return;
          const idx = cursor++;
          if (idx >= lyricsQueue.length) return;
          const track = lyricsQueue[idx];

          // Re-check live settings in case user toggled online fetch off mid-run
          const curSettings = this.settingsStore.get();
          if (!curSettings.lyrics.autoFetchOnline) return;

          this.status.currentTitle = track.title;
          if (this.lyricsService.shouldEnrichLyrics(track, forceRetry)) {
            const res = await this.lyricsService.getLyrics(track, {
              allowOnline: true,
              autoTranslate: curSettings.lyrics.autoTranslate,
              forceOnline: forceRetry,
              backgroundMode: true,
            });
            if (res.lines.length > 0) {
              this.status.lyricsMatched++;
            }
          }

          this.status.lyricsDone++;
          this.emitProgress(false);
          await sleep(320);
        }
      };

      await lyricsWorker();
    }

    if (token !== this.runToken) return;
    this.status.running = false;
    this.status.paused = false;
    this.status.phase = 'done';
    this.status.currentTitle = '';
    this.emitProgress(true);
  }
}
