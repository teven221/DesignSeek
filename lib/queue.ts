// In-process task queue: small concurrency, one failure does not affect other tasks
type Task = () => Promise<void>;

const queue: Task[] = [];
let active = 0;
const CONCURRENCY = 2;

export function enqueue(task: Task): void {
  queue.push(task);
  pump();
}

function pump(): void {
  while (active < CONCURRENCY && queue.length > 0) {
    const task = queue.shift()!;
    active += 1;
    // Tasks handle their own errors; this catch is a safety net so the queue never stalls
    task()
      .catch(() => {})
      .finally(() => {
        active -= 1;
        pump();
      });
  }
}
