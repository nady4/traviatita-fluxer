const { sleep } = require("./util");

class ChannelQueue {
  constructor(delayMs) {
    this.delayMs = delayMs;
    this.tail = Promise.resolve();
    this.lastRun = 0;
  }

  enqueue(task) {
    const run = async () => {
      const wait = this.lastRun + this.delayMs - Date.now();
      if (wait > 0) await sleep(wait);
      this.lastRun = Date.now();
      return task();
    };

    const next = this.tail.then(run, run);
    this.tail = next.catch(() => {});
    return next;
  }
}

class QueueManager {
  constructor() {
    this.queues = new Map();
  }

  get(key, delayMs) {
    let queue = this.queues.get(key);
    if (!queue) {
      queue = new ChannelQueue(delayMs);
      this.queues.set(key, queue);
    }
    return queue;
  }

  run(key, delayMs, task) {
    return this.get(key, delayMs).enqueue(task);
  }
}

module.exports = { ChannelQueue, QueueManager };
