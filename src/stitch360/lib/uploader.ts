import { stitchApi } from "./api";
import type { Mat3 } from "./math";

/**
 * Sends photos to the server one at a time while the person keeps shooting, retrying failures,
 * so the stitch can start as soon as they finish. Retakes remove the photo on the server too.
 */
export class Uploader {
  private chain: Promise<void> = Promise.resolve();
  private sent = new Set<number>();
  private queued = 0;
  error: Error | null = null;
  onChange: () => void = () => {};

  constructor(private jobId: string) {}

  get pending() {
    return this.queued;
  }

  get uploaded() {
    return this.sent.size;
  }

  private enqueue(task: () => Promise<void>) {
    this.queued++;
    this.onChange();
    this.chain = this.chain.then(async () => {
      for (let attempt = 0; ; attempt++) {
        try {
          await task();
          this.error = null;
          break;
        } catch (e) {
          // 4xx (other than "busy") won't get better by retrying.
          const status = (e as { status?: number }).status ?? 0;
          if (attempt >= 3 || (status >= 400 && status < 500 && status !== 429)) {
            this.error = e as Error;
            break;
          }
          await new Promise((r) => setTimeout(r, 800 * 2 ** attempt));
        }
      }
      this.queued--;
      this.onChange();
    });
  }

  add(index: number, rotation: Mat3, photo: Blob) {
    this.enqueue(async () => {
      await stitchApi.upload(this.jobId, index, rotation, photo);
      this.sent.add(index);
    });
  }

  remove(index: number) {
    this.enqueue(async () => {
      await stitchApi.removeShot(this.jobId, index);
      this.sent.delete(index);
    });
  }

  /** Resolves once everything queued so far has been sent (or has given up). */
  drain(): Promise<void> {
    return this.chain;
  }
}
