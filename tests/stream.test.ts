import { describe, expect, it } from 'vitest';
import { readEventStream } from '../src/lib/stream';
import type { StreamEvent } from '../src/lib/types';

describe('streaming transport', () => {
  it('survives byte boundaries inside frames and multibyte text', async () => {
    const bytes = new TextEncoder().encode(
      'data: {"type":"delta","text":"नमस्ते 🌱"}\n\ndata: {"type":"done","status":"complete","elapsedMs":2}\n\n',
    );
    const events: StreamEvent[] = [];
    await readEventStream(
      new ReadableStream({
        start(controller) {
          for (const byte of bytes) controller.enqueue(new Uint8Array([byte]));
          controller.close();
        },
      }),
      (event) => events.push(event),
    );
    expect(events[0]).toEqual({ type: 'delta', text: 'नमस्ते 🌱' });
    expect(events[1].type).toBe('done');
  });
  it('does not mistake a dropped connection for a completed answer', async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('data: {"type":"delta","text":"partial"}\n\n'));
        controller.close();
      },
    });
    await expect(readEventStream(stream, () => {})).rejects.toThrow('Connection ended');
  });
});
