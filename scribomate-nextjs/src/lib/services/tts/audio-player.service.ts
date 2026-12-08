// Web Audio Player Service using HTML5 Audio API
// Replaces expo-av for Next.js web compatibility

import { logger } from '@/lib/logging';

export interface AudioPlayerState {
  isLoading: boolean;
  isPlaying: boolean;
  isPaused: boolean;
  duration?: number;
  position?: number;
}

export class AudioPlayerService {
  private audio: HTMLAudioElement | null = null;
  private currentText: string | null = null;
  private onStateChange?: (state: AudioPlayerState) => void;

  constructor(onStateChange?: (state: AudioPlayerState) => void) {
    this.onStateChange = onStateChange;
  }

  /**
   * Loads and plays audio from WAV data
   */
  async playWAV(audioData: ArrayBuffer, text: string): Promise<void> {
    try {
      // Stop any currently playing audio
      await this.stop();

      this.currentText = text;
      this.notifyStateChange({ isLoading: true, isPlaying: false, isPaused: false });

      // Convert ArrayBuffer to Blob and create URL
      const blob = new Blob([audioData], { type: 'audio/wav' });
      const url = URL.createObjectURL(blob);

      // Create and configure audio element
      this.audio = new Audio(url);

      // Set up event listeners
      this.audio.onloadedmetadata = () => {
        this.notifyStateChange({
          isLoading: false,
          isPlaying: false,
          isPaused: false,
          duration: (this.audio?.duration || 0) * 1000,
          position: 0
        });
      };

      this.audio.ontimeupdate = () => {
        if (this.audio) {
          this.notifyStateChange({
            isLoading: false,
            isPlaying: !this.audio.paused,
            isPaused: this.audio.paused && this.audio.currentTime > 0,
            duration: this.audio.duration * 1000,
            position: this.audio.currentTime * 1000
          });
        }
      };

      this.audio.onended = () => {
        this.handlePlaybackComplete();
        // Clean up blob URL
        URL.revokeObjectURL(url);
      };

      this.audio.onerror = (e) => {
        this.handlePlaybackError(String(e));
        URL.revokeObjectURL(url);
      };

      // Start playback
      await this.audio.play();
      this.notifyStateChange({ isLoading: false, isPlaying: true, isPaused: false });

    } catch (error) {
      logger.error('Error playing WAV audio', { context: 'AudioPlayerService', error: String(error) });
      this.notifyStateChange({ isLoading: false, isPlaying: false, isPaused: false });
      throw error;
    }
  }

  /**
   * Pauses the current playback
   */
  async pause(): Promise<void> {
    if (this.audio) {
      this.audio.pause();
      this.notifyStateChange({ isLoading: false, isPlaying: false, isPaused: true });
    }
  }

  /**
   * Resumes the current playback
   */
  async resume(): Promise<void> {
    if (this.audio) {
      await this.audio.play();
      this.notifyStateChange({ isLoading: false, isPlaying: true, isPaused: false });
    }
  }

  /**
   * Stops the current playback and unloads the sound
   */
  async stop(): Promise<void> {
    if (this.audio) {
      this.audio.pause();
      this.audio.currentTime = 0;
      this.audio.src = '';
      this.audio = null;
      this.currentText = null;
      this.notifyStateChange({ isLoading: false, isPlaying: false, isPaused: false });
    }
  }

  /**
   * Gets the current playing text
   */
  getCurrentText(): string | null {
    return this.currentText;
  }

  /**
   * Checks if specific text is currently playing
   */
  isTextPlaying(text: string): boolean {
    return this.currentText === text;
  }

  /**
   * Handles playback completion
   */
  private handlePlaybackComplete(): void {
    this.currentText = null;
    this.notifyStateChange({ isLoading: false, isPlaying: false, isPaused: false });
  }

  /**
   * Handles playback errors
   */
  private handlePlaybackError(error: string): void {
    logger.error('Audio playback error', { context: 'AudioPlayerService', error });
    this.currentText = null;
    this.notifyStateChange({ isLoading: false, isPlaying: false, isPaused: false });
  }

  /**
   * Notifies state change listeners
   */
  private notifyStateChange(state: AudioPlayerState): void {
    if (this.onStateChange) {
      this.onStateChange(state);
    }
  }

  /**
   * Cleanup resources
   */
  async dispose(): Promise<void> {
    await this.stop();
    this.onStateChange = undefined;
  }
}
