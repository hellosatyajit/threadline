import type { StreamEvent } from './types';

export async function readEventStream(
  stream: ReadableStream<Uint8Array>,
  onEvent: (event: StreamEvent) => void,
) {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let doneEvent = false;
  try {
    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      let boundary: number;
      while ((boundary = buffer.indexOf('\n\n')) !== -1) {
        const frame = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        if (!frame.startsWith('data: ')) continue;
        const event = JSON.parse(frame.slice(6)) as StreamEvent;
        if (event.type === 'done') doneEvent = true;
        onEvent(event);
      }
      if (done) break;
    }
    if (!doneEvent)
      throw new Error(
        'Connection ended before the answer finished. Your conversation is saved; reopen it to check its status.',
      );
  } finally {
    reader.releaseLock();
  }
}
