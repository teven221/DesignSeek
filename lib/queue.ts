// 进程内任务队列（design D6）：小并发，单项失败不影响其他任务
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
    // 每个任务自带错误处理；这里兜底保证队列不被打断
    task()
      .catch(() => {})
      .finally(() => {
        active -= 1;
        pump();
      });
  }
}
